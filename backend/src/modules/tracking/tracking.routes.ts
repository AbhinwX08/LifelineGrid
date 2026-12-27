import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
const UuidSchema = z.string().uuid();
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

async function requireDb(): Promise<DatabaseClient> {
  const db = await getDatabaseClient();
  if (!db) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is not configured.',
    });
  }
  return db;
}

const UpdateLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  headingDeg: z.number().min(0).max(360).optional(),
  speedKph: z.number().min(0).max(200).optional(),
  careMissionId: UuidSchema.optional(),
  recordedAt: z.string().datetime().optional(),
});

export const trackingRouter = Router();
trackingRouter.use(requireAuth, requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'));

// GET /api/v1/tracking/ambulances — Current synthetic/stored positions in tenant scope
trackingRouter.get('/ambulances', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const rows = await db.query(
    `SELECT id, vehicle_code, registration_reference, operational_status,
            current_latitude, current_longitude, last_location_at
     FROM ambulances
     WHERE tenant_id = $1
     ORDER BY vehicle_code ASC`,
    [principal.tenantId]
  );
  sendSuccess(res, 200, {
    locationProvenance: 'SIMULATION',
    ambulances: rows.rows,
  });
});

// GET /api/v1/tracking/ambulances/:id/history — Breadcrumb history
trackingRouter.get('/ambulances/:id/history', async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['id']);
  if (!parsedId.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid ambulance ID.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const ambCheck = await db.query<{ id: string }>(
    `SELECT id FROM ambulances WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [parsedId.data, principal.tenantId]
  );
  if (ambCheck.rows.length === 0) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Ambulance not found.' });
  }
  const hist = await db.query(
    `SELECT id::text, latitude, longitude, heading_deg, speed_kph, accuracy_meters,
            location_source, is_simulated, recorded_at
     FROM ambulance_location_history
     WHERE ambulance_id = $1
     ORDER BY recorded_at DESC
     LIMIT 100`,
    [parsedId.data]
  );
  sendSuccess(res, 200, { ambulanceId: parsedId.data, history: hist.rows });
});

// POST /api/v1/tracking/ambulances/:id/location — Record simulated position update + broadcast SSE
trackingRouter.post('/ambulances/:id/location', requireCsrf, async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['id']);
  const parsedBody = UpdateLocationSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid ambulance ID or location payload.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const effectiveRecordedAt = parsedBody.data.recordedAt ?? new Date().toISOString();

  const updated = await db.withTransaction(async (tx) => {
    const existingRes = await tx.query<{
      id: string;
      vehicle_code: string;
      last_location_at: string | Date | null;
    }>(
      `SELECT id, vehicle_code, last_location_at
       FROM ambulances
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [parsedId.data, principal.tenantId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Ambulance not found.' });
    }

    // Crew members may only update location for their own assigned ambulance unit.
    if (principal.role === 'AMBULANCE_CREW') {
      const crewCheck = await tx.query<{ ambulance_id: string }>(
        `SELECT ac.ambulance_id
         FROM crew_members cm
         JOIN ambulance_operators ao ON ao.id = cm.operator_id
         JOIN ambulance_crews ac ON ac.id = cm.crew_id
         WHERE cm.user_id = $1 AND ao.tenant_id = $2 AND ac.ambulance_id = $3
         LIMIT 1`,
        [principal.userId, principal.tenantId, parsedId.data]
      );
      if (!crewCheck.rows[0]) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Crew members can only submit location updates for their assigned ambulance.',
        });
      }
    }

    // Stale/out-of-order GPS guard: never overwrite a newer accepted position.
    if (parsedBody.data.recordedAt && existing.last_location_at) {
      const serverTs = new Date(existing.last_location_at).getTime();
      const incomingTs = new Date(parsedBody.data.recordedAt).getTime();
      if (Number.isFinite(serverTs) && Number.isFinite(incomingTs) && incomingTs <= serverTs) {
        throw new AppError({
          statusCode: 409,
          code: 'STALE_LOCATION_UPDATE',
          message: 'Out-of-order or stale GPS update rejected; newer server position preserved.',
        });
      }
    }

    const amb = await tx.query<{ id: string; vehicle_code: string }>(
      `UPDATE ambulances
       SET current_latitude = $1, current_longitude = $2, last_location_at = $5
       WHERE id = $3 AND tenant_id = $4
       RETURNING id, vehicle_code`,
      [parsedBody.data.latitude, parsedBody.data.longitude, parsedId.data, principal.tenantId, effectiveRecordedAt]
    );
    await tx.query(
      `INSERT INTO ambulance_location_history (
         ambulance_id, latitude, longitude, heading_deg, speed_kph, accuracy_meters,
         location_source, is_simulated, recorded_at, received_at
       ) VALUES ($1,$2,$3,$4,$5,10,'SIMULATION',TRUE,$6,CURRENT_TIMESTAMP)`,
      [
        parsedId.data,
        parsedBody.data.latitude,
        parsedBody.data.longitude,
        parsedBody.data.headingDeg ?? null,
        parsedBody.data.speedKph ?? null,
        effectiveRecordedAt,
      ]
    );
    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'ambulance.location.updated',
      channelScope: parsedBody.data.careMissionId ? 'MISSION' : 'TENANT',
      visibilityScope: 'CARE_TEAM',
      careMissionId: parsedBody.data.careMissionId ?? null,
      payload: {
        ambulanceId: parsedId.data,
        vehicleCode: amb.rows[0]!.vehicle_code,
        latitude: parsedBody.data.latitude,
        longitude: parsedBody.data.longitude,
        headingDeg: parsedBody.data.headingDeg ?? null,
        speedKph: parsedBody.data.speedKph ?? null,
        locationProvenance: 'SIMULATION',
        recordedAt: effectiveRecordedAt,
      },
      isSimulated: true,
    });
    return amb.rows[0]!;
  });

  sendSuccess(res, 200, { updated, isSimulated: true });
});
