import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest } from '../../common/middleware/validate.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

/**
 * Operations that require an online authoritative transaction and MUST NEVER
 * be replayed blindly from an offline queue.
 */
const ONLINE_ONLY_EVENT_TYPES = new Set([
  'ACCEPT_REFERRAL',
  'RESERVE_BED',
  'ASSIGN_AMBULANCE',
  'ADMIT_PATIENT',
  'CHANGE_MISSION_STATE',
  'RELEASE_BED',
]);

const SyncEventSchema = z.object({
  clientEventId: z.string().trim().min(2).max(120),
  idempotencyKey: z.string().trim().min(3).max(160),
  eventType: z.string().trim().min(2).max(80),
  careMissionId: z.string().uuid().optional().nullable(),
  occurredAt: z.string().datetime(),
  payload: z.record(z.string(), z.unknown()),
});

const SyncBatchSchema = z.object({
  deviceReference: z.string().trim().min(2).max(120),
  ambulanceId: z.string().uuid().optional().nullable(),
  events: z.array(SyncEventSchema).min(1).max(25),
});

export const offlineSyncRouter = Router();
offlineSyncRouter.use(requireAuth);

// GET /api/v1/offline-sync/reconcile/:idempotencyKey
// Allows a reconnecting client to check whether an interrupted request already landed server-side.
offlineSyncRouter.get('/reconcile/:idempotencyKey', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const key = String(req.params['idempotencyKey'] ?? '').trim();
  if (key.length < 3 || key.length > 160) {
    throw Errors.badRequest('Invalid idempotency key.');
  }

  const syncRes = await db.query<{
    id: string;
    sync_state: string;
    event_type: string;
    care_mission_id: string | null;
    server_received_at: string;
  }>(
    `SELECT e.id, e.sync_state, e.event_type, e.care_mission_id, e.server_received_at
     FROM offline_sync_events e
     JOIN offline_sync_batches b ON b.id = e.batch_id
     WHERE e.idempotency_key = $1
       AND b.tenant_id = $2
       AND b.submitted_by_user_id = $3
     ORDER BY (CASE WHEN e.sync_state = 'APPLIED' THEN 0 ELSE 1 END) ASC, e.server_received_at ASC
     LIMIT 1`,
    [key, principal.tenantId, principal.userId]
  );

  if (syncRes.rows[0]) {
    sendSuccess(res, 200, { found: true, source: 'OFFLINE_SYNC', record: syncRes.rows[0] });
    return;
  }

  const idemRes = await db.query<{
    result_entity_type: string | null;
    result_entity_id: string | null;
    created_at: string;
  }>(
    `SELECT result_entity_type, result_entity_id, created_at
     FROM event_idempotency_records
     WHERE tenant_id = $1 AND idempotency_key = $2
     LIMIT 1`,
    [principal.tenantId, key]
  );

  if (idemRes.rows[0]) {
    sendSuccess(res, 200, { found: true, source: 'IDEMPOTENCY_LEDGER', record: idemRes.rows[0] });
    return;
  }

  sendSuccess(res, 200, { found: false, record: null });
});

// POST /api/v1/offline-sync/batches
// Reconciles a bounded batch of queueable offline operations with strict idempotency,
// stale-GPS conflict detection, tenant isolation, and online-only rejection.
offlineSyncRouter.post(
  '/batches',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'CLINICIAN', 'HOSPITAL', 'ADMIN'),
  validateRequest({ body: SyncBatchSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const { deviceReference, ambulanceId, events } = req.body;
    const nowIso = new Date().toISOString();

    const outcomes: Array<{
      clientEventId: string;
      idempotencyKey: string;
      eventType: string;
      syncState: 'APPLIED' | 'DEDUPLICATED' | 'CONFLICT' | 'REJECTED';
      reason: string;
    }> = [];

    let applied = 0;
    let deduplicated = 0;
    let conflicted = 0;
    let rejected = 0;

    const batchId = crypto.randomUUID();
    await db.withTransaction(async (tx) => {
      if (ambulanceId) {
        const aCheck = await tx.query<{ tenant_id: string }>(
          `SELECT tenant_id FROM ambulances WHERE id = $1 LIMIT 1`,
          [ambulanceId]
        );
        if (!aCheck.rows[0] || aCheck.rows[0].tenant_id !== principal.tenantId) {
          throw Errors.notFound('Ambulance not found.');
        }
      }

      await tx.query(
        `INSERT INTO offline_sync_batches (
           id, tenant_id, submitted_by_user_id, ambulance_id, device_reference,
           batch_status, events_submitted, events_applied, events_deduplicated, events_conflicted, received_at
         ) VALUES ($1,$2,$3,$4,$5,'RECEIVED',$6,0,0,0,$7)`,
        [
          batchId,
          principal.tenantId,
          principal.userId,
          ambulanceId ?? null,
          deviceReference,
          events.length,
          nowIso,
        ]
      );

      for (const ev of events) {
        let syncState: 'APPLIED' | 'DEDUPLICATED' | 'CONFLICT' | 'REJECTED' = 'APPLIED';
        let reason = 'Reconciled successfully.';

        // 1. Block online-authoritative operations from blind offline replay
        if (ONLINE_ONLY_EVENT_TYPES.has(ev.eventType.toUpperCase())) {
          syncState = 'REJECTED';
          reason = `${ev.eventType} requires an online authoritative transaction and cannot be replayed from an offline queue.`;
          rejected++;
        } else {
          // 2. Check idempotency deduplication within tenant
          const dup = await tx.query<{ id: string }>(
            `SELECT e.id FROM offline_sync_events e
             JOIN offline_sync_batches b ON b.id = e.batch_id
             WHERE b.tenant_id = $1 AND e.idempotency_key = $2
             LIMIT 1`,
            [principal.tenantId, ev.idempotencyKey]
          );
          if (dup.rows[0]) {
            syncState = 'DEDUPLICATED';
            reason = 'Operation already processed (idempotency key matched).';
            deduplicated++;
          } else if (ev.careMissionId) {
            // 3. Verify mission belongs to caller's tenant
            const mCheck = await tx.query<{ tenant_id: string; current_state: string }>(
              `SELECT tenant_id, current_state FROM care_missions WHERE id = $1 LIMIT 1`,
              [ev.careMissionId]
            );
            if (!mCheck.rows[0] || mCheck.rows[0].tenant_id !== principal.tenantId) {
              syncState = 'REJECTED';
              reason = 'Referenced Care Mission not found in your tenant.';
              rejected++;
            } else if (
              ['CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED'].includes(
                mCheck.rows[0].current_state
              )
            ) {
              syncState = 'CONFLICT';
              reason = `Care Mission is already terminal (${mCheck.rows[0].current_state}); offline update preserved as conflict for review.`;
              conflicted++;
            }
          }

          // 4. Stale/out-of-order GPS guard: NEVER overwrite a newer accepted ambulance location!
          if (syncState === 'APPLIED' && ev.eventType === 'LOCATION_UPDATE' && ambulanceId) {
            const locRes = await tx.query<{ last_location_at: string | null }>(
              `SELECT last_location_at FROM ambulances WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
              [ambulanceId, principal.tenantId]
            );
            const serverTs = locRes.rows[0]?.last_location_at
              ? new Date(locRes.rows[0].last_location_at).getTime()
              : null;
            const incomingTs = new Date(ev.occurredAt).getTime();

            const lat = Number(ev.payload['latitude']);
            const lng = Number(ev.payload['longitude']);
            const validCoords =
              Number.isFinite(lat) &&
              Number.isFinite(lng) &&
              lat >= -90 &&
              lat <= 90 &&
              lng >= -180 &&
              lng <= 180;

            if (!validCoords) {
              syncState = 'REJECTED';
              reason = 'Invalid GPS coordinates; coordinates are never fabricated.';
              rejected++;
            } else if (serverTs !== null && incomingTs <= serverTs) {
              syncState = 'CONFLICT';
              reason = 'Stale/out-of-order GPS update rejected so newer server location is preserved.';
              conflicted++;
            } else {
              await tx.query(
                `UPDATE ambulances
                 SET current_latitude = $2, current_longitude = $3,
                     last_location_at = $4, updated_at = $5
                 WHERE id = $1 AND tenant_id = $6`,
                [ambulanceId, lat, lng, ev.occurredAt, nowIso, principal.tenantId]
              );
              applied++;
            }
          } else if (syncState === 'APPLIED') {
            applied++;
          }
        }

        await tx.query(
          `INSERT INTO offline_sync_events (
             batch_id, care_mission_id, client_event_id, idempotency_key,
             event_type, payload, event_occurred_at, server_received_at, sync_state
           ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)`,
          [
            batchId,
            syncState === 'REJECTED' ? null : (ev.careMissionId ?? null),
            ev.clientEventId,
            ev.idempotencyKey,
            ev.eventType,
            JSON.stringify({ ...ev.payload, _reason: reason }),
            ev.occurredAt,
            nowIso,
            syncState,
          ]
        );

        outcomes.push({
          clientEventId: ev.clientEventId,
          idempotencyKey: ev.idempotencyKey,
          eventType: ev.eventType,
          syncState,
          reason,
        });
      }

      const batchStatus =
        conflicted > 0 || rejected > 0 ? 'PARTIAL_CONFLICT' : 'PROCESSED';
      await tx.query(
        `UPDATE offline_sync_batches
         SET batch_status = $2,
             events_applied = $3,
             events_deduplicated = $4,
             events_conflicted = $5
         WHERE id = $1`,
        [batchId, batchStatus, applied, deduplicated, conflicted]
      );

      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType:
          conflicted > 0 ? 'offline.operation.conflicted' : 'offline.operation.reconciled',
        channelScope: 'ROLE',
        visibilityScope: 'CARE_TEAM',
        targetRole: 'DISPATCHER',
        payload: {
          batchId,
          deviceReference,
          submitted: events.length,
          applied,
          deduplicated,
          conflicted,
          rejected,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });
    });

    sendSuccess(res, 200, {
      batchId,
      batchStatus: conflicted > 0 || rejected > 0 ? 'PARTIAL_CONFLICT' : 'PROCESSED',
      counts: { submitted: events.length, applied, deduplicated, conflicted, rejected },
      outcomes,
    });
  }
);
