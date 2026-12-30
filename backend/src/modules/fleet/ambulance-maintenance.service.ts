import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import type { DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

export const MaintenanceTypeSchema = z.enum([
  'PREVENTIVE',
  'CORRECTIVE',
  'SAFETY_INSPECTION',
  'CALIBRATION',
  'BREAKDOWN_REPAIR',
  'OTHER',
]);

export const MaintenanceStatusSchema = z.enum([
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'OVERDUE',
]);

export const CreateMaintenanceRecordSchema = z
  .object({
    maintenanceType: MaintenanceTypeSchema,
    maintenanceStatus: MaintenanceStatusSchema.default('SCHEDULED'),
    serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    nextServiceDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    responsibleParty: z.string().trim().max(160).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => !d.nextServiceDueDate || d.nextServiceDueDate >= d.serviceDate, {
    message: 'nextServiceDueDate cannot be earlier than serviceDate.',
  });

export const UpdateMaintenanceRecordSchema = z
  .object({
    maintenanceStatus: MaintenanceStatusSchema.optional(),
    nextServiceDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    responsibleParty: z.string().trim().max(160).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

/**
 * Precedence rule (documented & deterministic):
 * - Non-synthetic (`is_demo = FALSE AND is_synthetic = FALSE`) record with
 *   `maintenance_status = 'IN_PROGRESS'` restricts the ambulance from dispatch.
 * - `SCHEDULED`, `COMPLETED`, `CANCELLED`, `OVERDUE`, and ANY synthetic/demo record
 *   surface as advisories only and do NOT silently disable an AVAILABLE vehicle.
 */
export async function getAmbulanceMaintenanceHistory(
  db: DatabaseClient,
  tenantId: string,
  ambulanceId: string,
  options: { status?: string; limit?: number; offset?: number } = {}
) {
  const ambRes = await db.query<{ id: string; vehicle_code: string; operational_status: string }>(
    `SELECT id, vehicle_code, operational_status
     FROM ambulances
     WHERE id = $1 AND tenant_id = $2
     LIMIT 1`,
    [ambulanceId, tenantId]
  );
  const amb = ambRes.rows[0];
  if (!amb) {
    throw new AppError({
      statusCode: 404,
      code: 'AMBULANCE_NOT_FOUND',
      message: 'Ambulance not found in your authorized tenant scope.',
    });
  }

  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);
  const clauses = ['tenant_id = $1', 'ambulance_id = $2'];
  const params: unknown[] = [tenantId, ambulanceId];

  if (options.status) {
    params.push(options.status);
    clauses.push(`maintenance_status = $${params.length}`);
  }
  params.push(limit, offset);

  const res = await db.query<{
    id: string;
    maintenance_type: string;
    maintenance_status: string;
    service_date: string;
    next_service_due_date: string | null;
    responsible_party: string | null;
    source_type: string;
    notes: string | null;
    is_demo: boolean;
    is_synthetic: boolean;
    created_at: string | Date;
    updated_at: string | Date;
  }>(
    `SELECT id, maintenance_type, maintenance_status, service_date,
            next_service_due_date, responsible_party, source_type, notes,
            is_demo, is_synthetic, created_at, updated_at
     FROM ambulance_maintenance_records
     WHERE ${clauses.join(' AND ')}
     ORDER BY service_date DESC, created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const restrictionRes = await db.query<{ has_blocking: boolean; overdue_count: string; scheduled_count: string }>(
    `SELECT
       EXISTS (
         SELECT 1 FROM ambulance_maintenance_records
         WHERE tenant_id = $1
           AND ambulance_id = $2
           AND maintenance_status = 'IN_PROGRESS'
           AND is_demo = FALSE
           AND is_synthetic = FALSE
       ) AS has_blocking,
       COUNT(*) FILTER (WHERE maintenance_status = 'OVERDUE')::text AS overdue_count,
       COUNT(*) FILTER (WHERE maintenance_status = 'SCHEDULED')::text AS scheduled_count
     FROM ambulance_maintenance_records
     WHERE tenant_id = $1 AND ambulance_id = $2`,
    [tenantId, ambulanceId]
  );

  const summary = restrictionRes.rows[0];
  return {
    ambulanceId: amb.id,
    vehicleCode: amb.vehicle_code,
    operationalStatus: amb.operational_status,
    dispatchRestriction: {
      isRestrictedByMaintenance: Boolean(summary?.has_blocking),
      overdueAdvisoryCount: Number(summary?.overdue_count ?? '0'),
      scheduledCount: Number(summary?.scheduled_count ?? '0'),
      precedenceRule:
        'Only non-synthetic IN_PROGRESS maintenance records block dispatch eligibility; OVERDUE/SCHEDULED and synthetic/demo records are advisory only.',
    },
    pagination: { limit, offset, returned: res.rows.length },
    records: res.rows,
  };
}

export async function createAmbulanceMaintenanceRecord(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  ambulanceId: string,
  rawBody: unknown
) {
  const parsed = CreateMaintenanceRecordSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid maintenance record payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  return db.withTransaction(async (tx) => {
    const ambRes = await tx.query<{ id: string }>(
      `SELECT id FROM ambulances WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [ambulanceId, principal.tenantId]
    );
    if (!ambRes.rows[0]) {
      throw new AppError({
        statusCode: 404,
        code: 'AMBULANCE_NOT_FOUND',
        message: 'Ambulance not found in your authorized tenant scope.',
      });
    }

    const inserted = await tx.query<Record<string, unknown>>(
      `INSERT INTO ambulance_maintenance_records (
         tenant_id, ambulance_id, maintenance_type, maintenance_status,
         service_date, next_service_due_date, responsible_party,
         source_type, recorded_by_user_id, notes
       ) VALUES ($1,$2,$3,$4,$5::date,$6::date,$7,'MANUAL_ENTRY',$8,$9)
       RETURNING *`,
      [
        principal.tenantId,
        ambulanceId,
        d.maintenanceType,
        d.maintenanceStatus,
        d.serviceDate,
        d.nextServiceDueDate ?? null,
        d.responsibleParty ?? null,
        principal.userId,
        d.notes ?? null,
      ]
    );
    const row = inserted.rows[0]!;

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'AMBULANCE_MAINTENANCE_CREATED','ambulance_maintenance_records',$5,$6,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        String(row['id']),
        `type=${d.maintenanceType}; status=${d.maintenanceStatus}`,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'ambulance.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'CARE_TEAM',
      payload: {
        ambulanceId,
        maintenanceStatus: d.maintenanceStatus,
        restrictsDispatch: d.maintenanceStatus === 'IN_PROGRESS',
      },
      isSimulated: false,
    });

    return row;
  });
}

export async function updateAmbulanceMaintenanceRecord(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  ambulanceId: string,
  recordId: string,
  rawBody: unknown
) {
  const parsed = UpdateMaintenanceRecordSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid maintenance update payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  const colMap: Record<string, string> = {
    maintenanceStatus: 'maintenance_status',
    nextServiceDueDate: 'next_service_due_date',
    responsibleParty: 'responsible_party',
    notes: 'notes',
  };

  return db.withTransaction(async (tx) => {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      const col = colMap[k];
      if (!col) continue;
      params.push(v);
      sets.push(`${col} = $${params.length}`);
    }

    params.push(recordId, principal.tenantId, ambulanceId);
    const res = await tx.query<Record<string, unknown>>(
      `UPDATE ambulance_maintenance_records
       SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${params.length - 2}
         AND tenant_id = $${params.length - 1}
         AND ambulance_id = $${params.length}
       RETURNING *`,
      params
    );

    const updated = res.rows[0];
    if (!updated) {
      throw new AppError({
        statusCode: 404,
        code: 'MAINTENANCE_RECORD_NOT_FOUND',
        message: 'Maintenance record not found for this ambulance.',
      });
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'AMBULANCE_MAINTENANCE_UPDATED','ambulance_maintenance_records',$5,$6,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        recordId,
        `status=${String(updated['maintenance_status'])}`,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'ambulance.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'CARE_TEAM',
      payload: {
        ambulanceId,
        maintenanceStatus: updated['maintenance_status'],
        restrictsDispatch:
          updated['maintenance_status'] === 'IN_PROGRESS' &&
          !updated['is_demo'] &&
          !updated['is_synthetic'],
      },
      isSimulated: Boolean(updated['is_demo'] || updated['is_synthetic']),
    });

    return updated;
  });
}
