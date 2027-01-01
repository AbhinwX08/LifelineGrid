import type { DatabaseClient } from '../../config/database.js';
import type { WorkspaceType } from '../../common/types/roles.js';
import {
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
  type DomainEventRecipient,
} from './domain-events.types.js';

export type BrowserAckState = 'PROCESSED' | 'FAILED' | 'RETRY_REQUIRED';
export type BrowserAckFailureCategory =
  | 'HANDLER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_PAYLOAD'
  | 'UNKNOWN';

export interface RecordBrowserEventAckInput {
  eventId: string;
  consumerId: string;
  workspaceType: WorkspaceType;
  status: BrowserAckState;
  failureCategory?: BrowserAckFailureCategory | null;
}

export type RecordBrowserAckOutcome =
  | {
      status: 'ACKNOWLEDGED' | 'FAILED_RECORDED' | 'DUPLICATE' | 'ALREADY_PROCESSED';
      eventId: string;
      consumerId: string;
      ackState: BrowserAckState;
      attemptCount: number;
      duplicateCount: number;
      duplicate: boolean;
    }
  | { status: 'NOT_FOUND' }
  | { status: 'FORBIDDEN' };

export interface BrowserAckHealthMetrics {
  processedCount: number | null;
  failedCount: number | null;
  retryRequiredCount: number | null;
  totalDuplicateDeliveries: number | null;
  totalAttempts: number | null;
  oldestUnresolvedAgeSeconds: number | null;
  staleUnresolvedCount: number | null;
  byWorkspace: Array<{
    workspaceType: string;
    processed: number;
    failed: number;
    retryRequired: number;
  }>;
  recentFailureCategories: Array<{
    category: string;
    count: number;
  }>;
  collectedAt: string;
  dataSourceStatus: 'AVAILABLE' | 'UNAVAILABLE';
  clinicalCompletionEquivalence: false;
  deliveryGuarantee: 'AT_LEAST_ONCE_WITH_IDEMPOTENT_PROCESSING';
}

export const STALE_ACK_THRESHOLD_SECONDS = 300;
export const DEFAULT_PROCESSED_ACK_RETENTION_DAYS = 7;
export const DEFAULT_UNRESOLVED_ACK_RETENTION_DAYS = 30;

interface OutboxLookupRow {
  id: string;
  event_id: string;
  tenant_id: string;
  event_type: string;
  channel_scope: 'TENANT' | 'ROLE' | 'ORG' | 'USER' | 'MISSION';
  visibility_scope: 'PUBLIC_STATUS' | 'PATIENT_VISIBLE' | 'CARE_TEAM' | 'INTERNAL';
  care_mission_id: string | null;
  target_role: string | null;
  target_org_id: string | null;
  target_user_id: string | null;
  payload: Record<string, unknown>;
  is_simulated: boolean;
  occurred_at: string | Date;
}

/**
 * Records a durable, authenticated, tenant/user/consumer-scoped browser event
 * processing acknowledgement (C3 / Prompt 7A).
 *
 * Security & semantics:
 * - Verifies event existence STRICTLY inside `recipient.tenantId` (returns NOT_FOUND
 *   for missing or cross-tenant events without leaking existence).
 * - Verifies authorization with `isEventAuthorizedForRecipient` (same rule as SSE).
 * - Never stores clinical payloads, session secrets, or internal DB tx metadata.
 * - Never modifies clinical workflow tables (`care_missions`, referrals, handovers).
 * - Never downgrades an already `PROCESSED` row back to `FAILED`.
 * - Duplicate `PROCESSED` acks increment `duplicate_count` idempotently.
 */
export async function recordBrowserEventAck(
  db: DatabaseClient,
  recipient: DomainEventRecipient,
  input: RecordBrowserEventAckInput
): Promise<RecordBrowserAckOutcome> {
  const evRes = await db.query<OutboxLookupRow>(
    `SELECT id::text, event_id, tenant_id, event_type, channel_scope, visibility_scope,
            care_mission_id, target_role, target_org_id, target_user_id,
            payload, is_simulated, occurred_at
     FROM domain_outbox_events
     WHERE event_id = $1::uuid
       AND tenant_id = $2
     LIMIT 1`,
    [input.eventId, recipient.tenantId]
  );

  const row = evRes.rows[0];
  if (!row) {
    return { status: 'NOT_FOUND' };
  }

  const envelope: DomainEventEnvelope = {
    sequenceId: String(row.id),
    eventId: row.event_id,
    tenantId: row.tenant_id,
    eventType: row.event_type,
    channelScope: row.channel_scope,
    visibilityScope: row.visibility_scope,
    careMissionId: row.care_mission_id,
    targetRole: row.target_role,
    targetOrgId: row.target_org_id,
    targetUserId: row.target_user_id,
    payload: row.payload ?? {},
    isSimulated: Boolean(row.is_simulated),
    occurredAt:
      row.occurred_at instanceof Date ? row.occurred_at.toISOString() : String(row.occurred_at),
  };

  if (!isEventAuthorizedForRecipient(envelope, recipient)) {
    return { status: 'FORBIDDEN' };
  }

  const failureCategory =
    input.status === 'PROCESSED' ? null : (input.failureCategory ?? 'UNKNOWN');

  // Inspect existing row state to distinguish DUPLICATE vs ALREADY_PROCESSED vs fresh transition.
  const priorRes = await db.query<{ ack_state: BrowserAckState }>(
    `SELECT ack_state
     FROM browser_event_acks
     WHERE tenant_id = $1
       AND event_id = $2::uuid
       AND user_id = $3
       AND consumer_id = $4
     LIMIT 1`,
    [recipient.tenantId, input.eventId, recipient.userId, input.consumerId]
  );
  const priorState = priorRes.rows[0]?.ack_state ?? null;

  const updRes = await db.query<{
    ack_state: BrowserAckState;
    attempt_count: number;
    duplicate_count: number;
  }>(
    `INSERT INTO browser_event_acks (
       tenant_id, event_id, user_id, workspace_type, consumer_id,
       ack_state, attempt_count, duplicate_count, failure_category,
       first_delivered_at, last_processed_at, acknowledged_at, created_at, updated_at
     ) VALUES (
       $1, $2::uuid, $3, $4, $5,
       $6, 1, 0, $7,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
       CASE WHEN $6 = 'PROCESSED' THEN CURRENT_TIMESTAMP ELSE NULL END,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     )
     ON CONFLICT (tenant_id, event_id, user_id, consumer_id) DO UPDATE SET
       ack_state = CASE
         WHEN browser_event_acks.ack_state = 'PROCESSED' THEN 'PROCESSED'
         ELSE EXCLUDED.ack_state
       END,
       attempt_count = CASE
         WHEN browser_event_acks.ack_state = 'PROCESSED' THEN browser_event_acks.attempt_count
         ELSE browser_event_acks.attempt_count + 1
       END,
       duplicate_count = CASE
         WHEN browser_event_acks.ack_state = 'PROCESSED' THEN browser_event_acks.duplicate_count + 1
         ELSE browser_event_acks.duplicate_count
       END,
       failure_category = CASE
         WHEN browser_event_acks.ack_state = 'PROCESSED' THEN NULL
         WHEN EXCLUDED.ack_state = 'PROCESSED' THEN NULL
         ELSE EXCLUDED.failure_category
       END,
       last_processed_at = CURRENT_TIMESTAMP,
       acknowledged_at = COALESCE(
         browser_event_acks.acknowledged_at,
         CASE WHEN EXCLUDED.ack_state = 'PROCESSED' THEN CURRENT_TIMESTAMP ELSE NULL END
       ),
       updated_at = CURRENT_TIMESTAMP
     RETURNING ack_state, attempt_count, duplicate_count`,
    [
      recipient.tenantId,
      input.eventId,
      recipient.userId,
      input.workspaceType,
      input.consumerId,
      input.status,
      failureCategory,
    ]
  );

  const saved = updRes.rows[0]!;
  if (priorState === 'PROCESSED') {
    return {
      status: input.status === 'PROCESSED' ? 'DUPLICATE' : 'ALREADY_PROCESSED',
      eventId: input.eventId,
      consumerId: input.consumerId,
      ackState: saved.ack_state,
      attemptCount: Number(saved.attempt_count),
      duplicateCount: Number(saved.duplicate_count),
      duplicate: true,
    };
  }

  return {
    status: saved.ack_state === 'PROCESSED' ? 'ACKNOWLEDGED' : 'FAILED_RECORDED',
    eventId: input.eventId,
    consumerId: input.consumerId,
    ackState: saved.ack_state,
    attemptCount: Number(saved.attempt_count),
    duplicateCount: Number(saved.duplicate_count),
    duplicate: false,
  };
}

export async function getBrowserAckHealthMetrics(
  db: DatabaseClient | null,
  tenantId: string,
  now: Date = new Date()
): Promise<BrowserAckHealthMetrics> {
  const collectedAt = now.toISOString();
  if (!db) {
    return {
      processedCount: null,
      failedCount: null,
      retryRequiredCount: null,
      totalDuplicateDeliveries: null,
      totalAttempts: null,
      oldestUnresolvedAgeSeconds: null,
      staleUnresolvedCount: null,
      byWorkspace: [],
      recentFailureCategories: [],
      collectedAt,
      dataSourceStatus: 'UNAVAILABLE',
      clinicalCompletionEquivalence: false,
      deliveryGuarantee: 'AT_LEAST_ONCE_WITH_IDEMPOTENT_PROCESSING',
    };
  }

  try {
    const staleCutoffIso = new Date(
      now.getTime() - STALE_ACK_THRESHOLD_SECONDS * 1000
    ).toISOString();

    const [totalsRes, wsRes, failRes] = await Promise.all([
      db.query<{
        processed: string;
        failed: string;
        retry_req: string;
        dups: string;
        attempts: string;
        oldest_unresolved: string | Date | null;
        stale_unresolved: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE ack_state = 'PROCESSED')::text AS processed,
           COUNT(*) FILTER (WHERE ack_state = 'FAILED')::text AS failed,
           COUNT(*) FILTER (WHERE ack_state = 'RETRY_REQUIRED')::text AS retry_req,
           COALESCE(SUM(duplicate_count), 0)::text AS dups,
           COALESCE(SUM(attempt_count), 0)::text AS attempts,
           MIN(first_delivered_at) FILTER (WHERE ack_state IN ('FAILED', 'RETRY_REQUIRED')) AS oldest_unresolved,
           COUNT(*) FILTER (
             WHERE ack_state IN ('FAILED', 'RETRY_REQUIRED')
               AND last_processed_at < $2::timestamptz
           )::text AS stale_unresolved
         FROM browser_event_acks
         WHERE tenant_id = $1`,
        [tenantId, staleCutoffIso]
      ),
      db.query<{
        workspace_type: string;
        processed: string;
        failed: string;
        retry_req: string;
      }>(
        `SELECT
           workspace_type,
           COUNT(*) FILTER (WHERE ack_state = 'PROCESSED')::text AS processed,
           COUNT(*) FILTER (WHERE ack_state = 'FAILED')::text AS failed,
           COUNT(*) FILTER (WHERE ack_state = 'RETRY_REQUIRED')::text AS retry_req
         FROM browser_event_acks
         WHERE tenant_id = $1
         GROUP BY workspace_type
         ORDER BY workspace_type ASC`,
        [tenantId]
      ),
      db.query<{ category: string; cnt: string }>(
        `SELECT COALESCE(failure_category, 'UNKNOWN') AS category, COUNT(*)::text AS cnt
         FROM browser_event_acks
         WHERE tenant_id = $1
           AND ack_state IN ('FAILED', 'RETRY_REQUIRED')
         GROUP BY COALESCE(failure_category, 'UNKNOWN')
         ORDER BY COUNT(*) DESC
         LIMIT 5`,
        [tenantId]
      ),
    ]);

    const t = totalsRes.rows[0];
    const oldestMs = t?.oldest_unresolved ? new Date(t.oldest_unresolved).getTime() : null;
    const oldestUnresolvedAgeSeconds =
      oldestMs !== null ? Math.max(0, Math.round((now.getTime() - oldestMs) / 1000)) : null;

    return {
      processedCount: Number(t?.processed ?? '0'),
      failedCount: Number(t?.failed ?? '0'),
      retryRequiredCount: Number(t?.retry_req ?? '0'),
      totalDuplicateDeliveries: Number(t?.dups ?? '0'),
      totalAttempts: Number(t?.attempts ?? '0'),
      oldestUnresolvedAgeSeconds,
      staleUnresolvedCount: Number(t?.stale_unresolved ?? '0'),
      byWorkspace: wsRes.rows.map((r) => ({
        workspaceType: r.workspace_type,
        processed: Number(r.processed),
        failed: Number(r.failed),
        retryRequired: Number(r.retry_req),
      })),
      recentFailureCategories: failRes.rows.map((r) => ({
        category: r.category,
        count: Number(r.cnt),
      })),
      collectedAt,
      dataSourceStatus: 'AVAILABLE',
      clinicalCompletionEquivalence: false,
      deliveryGuarantee: 'AT_LEAST_ONCE_WITH_IDEMPOTENT_PROCESSING',
    };
  } catch {
    return {
      processedCount: null,
      failedCount: null,
      retryRequiredCount: null,
      totalDuplicateDeliveries: null,
      totalAttempts: null,
      oldestUnresolvedAgeSeconds: null,
      staleUnresolvedCount: null,
      byWorkspace: [],
      recentFailureCategories: [],
      collectedAt,
      dataSourceStatus: 'UNAVAILABLE',
      clinicalCompletionEquivalence: false,
      deliveryGuarantee: 'AT_LEAST_ONCE_WITH_IDEMPOTENT_PROCESSING',
    };
  }
}

/**
 * Bounded retention cleanup for `browser_event_acks`:
 * - Deletes ONLY `PROCESSED` rows older than `processedRetentionDays`.
 * - Deletes unresolved `FAILED`/`RETRY_REQUIRED` rows strictly older than `unresolvedRetentionDays`.
 */
export async function pruneExpiredBrowserAcks(
  db: DatabaseClient,
  options: {
    now?: Date;
    processedRetentionDays?: number;
    unresolvedRetentionDays?: number;
    batchSize?: number;
  } = {}
): Promise<number> {
  const now = options.now ?? new Date();
  const procDays = Math.min(365, Math.max(1, Math.floor(options.processedRetentionDays ?? DEFAULT_PROCESSED_ACK_RETENTION_DAYS)));
  const failDays = Math.min(365, Math.max(7, Math.floor(options.unresolvedRetentionDays ?? DEFAULT_UNRESOLVED_ACK_RETENTION_DAYS)));
  const batchSize = Math.min(5000, Math.max(1, Math.floor(options.batchSize ?? 500)));

  const procCutoff = new Date(now.getTime() - procDays * 86_400_000).toISOString();
  const failCutoff = new Date(now.getTime() - failDays * 86_400_000).toISOString();

  const res = await db.query<{ id: string }>(
    `DELETE FROM browser_event_acks
     WHERE id IN (
       SELECT id
       FROM browser_event_acks
       WHERE (ack_state = 'PROCESSED' AND acknowledged_at IS NOT NULL AND acknowledged_at < $1::timestamptz)
          OR (ack_state IN ('FAILED', 'RETRY_REQUIRED') AND last_processed_at < $2::timestamptz)
       ORDER BY id ASC
       LIMIT $3
     )
     RETURNING id::text`,
    [procCutoff, failCutoff, batchSize]
  );
  return res.rowCount ?? res.rows.length;
}
