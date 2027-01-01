import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { DatabaseClient } from '../../config/database.js';
import { getDatabaseClient } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import {
  publishDomainEventToBus,
  publishDomainEventToBusAsync,
  registerEventPubSubHandlers,
} from '../../config/redis-pubsub.js';
import {
  DomainEventEnvelopeSchema,
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
  type DomainEventRecipient,
  type EnqueueDomainEventInput,
} from './domain-events.types.js';

export const MAX_WORKSPACE_SSE_CONNECTIONS = 250;
export const DEFAULT_RELAY_POLL_INTERVAL_MS = 200;
export const DEFAULT_RELAY_BATCH_SIZE = 50;
export const MAX_REPLAY_EVENTS = 200;
export const MAX_REPLAY_WINDOW_MS = 5 * 60 * 1000;
export const MAX_RELAY_ATTEMPTS = 5;
export const DEFAULT_CLAIM_LEASE_MS = 30_000;
export const DEFAULT_RETRY_BACKOFF_MS = 500;
export const MAX_RETRY_BACKOFF_MS = 15_000;
export const DELAYED_BACKLOG_THRESHOLD_SECONDS = 30;

// In-process replay & resync observability counters (truthfully labeled per-instance).
let replayRequestsTotal = 0;
let resyncRequiredTotal = 0;

export function getOutboxReplayCounters() {
  return {
    replayRequestsTotal,
    resyncRequiredTotal,
  };
}

export function resetOutboxReplayCountersForTest() {
  replayRequestsTotal = 0;
  resyncRequiredTotal = 0;
}

export function sanitizeOutboxError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Outbox publish error';
  // Drop stack trace frames so internal file paths and call frames never leak to DLQ APIs.
  const withoutStack = raw.replace(/\r?\n\s*at\s+.+$/gm, '');
  return withoutStack
    // Connection strings & any URL containing embedded credentials (user:pass@host)
    .replace(/(redis|rediss|postgres|postgresql|mongodb(?:\+srv)?|amqp|amqps|mysql):\/\/\S+/gi, '$1://[redacted]')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@[^\s]+/gi, '$1[redacted]')
    // Authorization headers & schemes (Bearer / Basic / Token)
    .replace(/(authorization\s*[:=]\s*["']?)(?:bearer|basic|token)\s+[^\s,"';}]+/gi, '$1[redacted]')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [redacted]')
    // Cookie headers (raw & JSON-quoted)
    .replace(/((?:set-)?cookie["']?\s*[:=]\s*["']?)[^\r\n;,"'}]+/gi, '$1[redacted]')
    // JSON-quoted, plain, and URL-encoded secret key/value pairs (handles nested JSON)
    .replace(
      /(["']?(?:password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|id[_-]?token|token)["']?\s*(?::|=|%3a|%3d)\s*["']?)[^"',;\s}&]+/gi,
      '$1[redacted]'
    )
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 240);
}

export type DeadLetterErrorCategory =
  | 'REDIS_ERROR'
  | 'TIMEOUT'
  | 'CONNECTION_ERROR'
  | 'PAYLOAD_ERROR'
  | 'UNKNOWN';

export function classifyOutboxErrorCategory(sanitizedMessage: string | null): DeadLetterErrorCategory {
  if (!sanitizedMessage) return 'UNKNOWN';
  const m = sanitizedMessage.toLowerCase();
  if (m.includes('timeout') || m.includes('timed out') || m.includes('abort')) return 'TIMEOUT';
  if (m.includes('redis') || m.includes('pubsub') || m.includes('pub/sub')) return 'REDIS_ERROR';
  if (m.includes('econn') || m.includes('connection') || m.includes('socket') || m.includes('network')) {
    return 'CONNECTION_ERROR';
  }
  if (m.includes('json') || m.includes('payload') || m.includes('serializ') || m.includes('invalid')) {
    return 'PAYLOAD_ERROR';
  }
  return 'UNKNOWN';
}

interface DomainOutboxRow {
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
  payload: Record<string, unknown> | null;
  is_simulated: boolean;
  occurred_at: string | Date;
}

function rowToEnvelope(row: DomainOutboxRow): DomainEventEnvelope {
  const occurredIso =
    row.occurred_at instanceof Date ? row.occurred_at.toISOString() : String(row.occurred_at);
  return {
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
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    isSimulated: Boolean(row.is_simulated),
    occurredAt: occurredIso,
  };
}

/**
 * Transactional outbox enqueue — call INSIDE the same DB transaction as the domain mutation.
 * Guarantees that if the transaction commits, the event WILL be relayed to local & Redis SSE
 * subscribers even if the process crashes immediately after commit.
 */
export async function enqueueDomainEvent(
  tx: DatabaseClient,
  input: EnqueueDomainEventInput
): Promise<DomainEventEnvelope> {
  const eventId = input.eventId ?? crypto.randomUUID();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const payload = input.payload ?? {};

  const res = await tx.query<DomainOutboxRow>(
    `INSERT INTO domain_outbox_events (
       event_id, tenant_id, event_type, channel_scope, visibility_scope,
       care_mission_id, target_role, target_org_id, target_user_id,
       payload, is_simulated, occurred_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)
     ON CONFLICT (event_id) DO UPDATE SET event_id = EXCLUDED.event_id
     RETURNING id::text, event_id, tenant_id, event_type, channel_scope, visibility_scope,
               care_mission_id, target_role, target_org_id, target_user_id,
               payload, is_simulated, occurred_at`,
    [
      eventId,
      input.tenantId,
      input.eventType,
      input.channelScope,
      input.visibilityScope,
      input.careMissionId ?? null,
      input.targetRole ?? null,
      input.targetOrgId ?? null,
      input.targetUserId ?? null,
      JSON.stringify(payload),
      Boolean(input.isSimulated),
      occurredAt,
    ]
  );

  return rowToEnvelope(res.rows[0]!);
}

class DomainEventBus extends EventEmitter {
  private readonly closeHandlers = new Set<() => void>();
  private publishedCount = 0;
  private deliveredRemoteCount = 0;

  public publishLocal(event: DomainEventEnvelope): void {
    this.publishedCount += 1;
    this.emit('domain_event', event);
  }

  public publishAndBroadcast(event: DomainEventEnvelope): boolean {
    const parsed = DomainEventEnvelopeSchema.safeParse(event);
    if (!parsed.success) {
      logger.warn(
        { eventType: event.eventType, issues: parsed.error.issues.length },
        'Skipped publishing invalid domain event envelope'
      );
      return false;
    }
    this.publishLocal(parsed.data);
    publishDomainEventToBus(parsed.data);
    return true;
  }

  /**
   * Awaited local + Redis broadcast used by DomainOutboxRelay.
   * Returns false when Redis IS configured but did not accept the event so the
   * outbox row retains published_at = NULL and is safely retried on recovery.
   * Note: delivery semantics are at-least-once across Redis/SSE; consumers
   * deduplicate by stable eventId.
   */
  public async publishAndBroadcastAsync(
    event: DomainEventEnvelope
  ): Promise<{ ok: boolean; error?: string }> {
    const parsed = DomainEventEnvelopeSchema.safeParse(event);
    if (!parsed.success) {
      logger.warn(
        { eventType: event.eventType, issues: parsed.error.issues.length },
        'Skipped publishing invalid domain event envelope'
      );
      return { ok: false, error: 'INVALID_DOMAIN_EVENT_ENVELOPE' };
    }
    this.publishLocal(parsed.data);
    const redisResult = await publishDomainEventToBusAsync(parsed.data);
    if (redisResult.redisConfigured && !redisResult.delivered) {
      return {
        ok: false,
        error: redisResult.reason ?? 'REDIS_PUBLISH_FAILED',
      };
    }
    return { ok: true };
  }

  /** Deliver a validated remote event from Redis Pub/Sub WITHOUT republishing. */
  public deliverRemote(event: DomainEventEnvelope): void {
    this.deliveredRemoteCount += 1;
    this.emit('domain_event', event);
  }

  public subscribe(listener: (event: DomainEventEnvelope) => void): () => void {
    this.on('domain_event', listener);
    return () => {
      this.off('domain_event', listener);
    };
  }

  public registerStreamCloser(close: () => void): () => void {
    this.closeHandlers.add(close);
    return () => {
      this.closeHandlers.delete(close);
    };
  }

  public getActiveStreamCount(): number {
    return this.closeHandlers.size;
  }

  public getStats() {
    return {
      activeStreams: this.closeHandlers.size,
      publishedCount: this.publishedCount,
      deliveredRemoteCount: this.deliveredRemoteCount,
    };
  }

  public shutdownAllStreams(): void {
    for (const close of Array.from(this.closeHandlers)) {
      try {
        close();
      } catch {
        // Ignore already-closed sockets during shutdown
      }
    }
    this.closeHandlers.clear();
  }
}

export const domainEventBus = new DomainEventBus();
domainEventBus.setMaxListeners(500);

registerEventPubSubHandlers({
  onDomainEvent: (event) => domainEventBus.deliverRemote(event),
});

/**
 * Computes the MVCC commit-visibility safe replay cursor using PostgreSQL 16's
 * pg_snapshot_xmin(pg_current_snapshot()).
 *
 * Guarantees that a client advancing its Last-Event-ID ONLY to `safeCursor` will
 * NEVER permanently skip a lower-sequence row whose transaction started earlier
 * and commits AFTER a higher-sequence transaction.
 */
export async function computeSafeReplayCursor(
  db: DatabaseClient,
  tenantId: string
): Promise<{ latestSequenceId: string; safeCursor: string }> {
  try {
    const res = await db.query<{ latest_id: string | null; safe_id: string | null }>(
      `WITH snap AS (SELECT pg_snapshot_xmin(pg_current_snapshot()) AS xmin)
       SELECT
         COALESCE(MAX(e.id), 0)::text AS latest_id,
         COALESCE(MAX(e.id) FILTER (WHERE e.tx_id IS NULL OR e.tx_id < snap.xmin), 0)::text AS safe_id
       FROM domain_outbox_events e, snap
       WHERE e.tenant_id = $1`,
      [tenantId]
    );
    return {
      latestSequenceId: res.rows[0]?.latest_id ?? '0',
      safeCursor: res.rows[0]?.safe_id ?? '0',
    };
  } catch {
    // Fallback only if tx_id column does not yet exist (pre-migration 0031).
    const fallback = await db.query<{ max_id: string | null }>(
      `SELECT COALESCE(MAX(id), 0)::text AS max_id FROM domain_outbox_events WHERE tenant_id = $1`,
      [tenantId]
    );
    const maxId = fallback.rows[0]?.max_id ?? '0';
    return { latestSequenceId: maxId, safeCursor: maxId };
  }
}

export interface WorkspaceSyncCursor {
  safeCursor: string;
  latestSequenceId: string;
  snapshotCapturedAt: string;
  cursorVersion: 1;
}

/**
 * Executes a workspace snapshot read AND captures the tenant-scoped MVCC safe replay
 * cursor inside the SAME PostgreSQL `REPEATABLE READ READ ONLY` transaction.
 *
 * Guarantees that:
 * - Domain rows and `syncCursor` observe the exact same MVCC snapshot.
 * - Any transaction started before this snapshot that commits later (even with a
 *   lower sequence id than a concurrently committed transaction) remains strictly
 *   behind `safeCursor`, so a client opening SSE with `Last-Event-ID: safeCursor`
 *   never silently misses or permanently skips an event.
 * - Internal database fields (`tx_id`, `xmin`) are never exposed to clients.
 */
export async function captureSnapshotWithCursor<T>(
  db: DatabaseClient,
  tenantId: string,
  readFn: (tx: DatabaseClient) => Promise<T>
): Promise<{ data: T; syncCursor: WorkspaceSyncCursor }> {
  const snapshotCapturedAt = new Date().toISOString();
  const run = async (tx: DatabaseClient) => {
    if (tx.engine === 'postgres') {
      await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    }
    const data = await readFn(tx);
    const cursors = await computeSafeReplayCursor(tx, tenantId);
    return {
      data,
      syncCursor: {
        safeCursor: cursors.safeCursor,
        latestSequenceId: cursors.latestSequenceId,
        snapshotCapturedAt,
        cursorVersion: 1 as const,
      },
    };
  };

  if (db.engine === 'postgres') {
    return db.withTransaction(run);
  }
  return run(db);
}

/**
 * Bounded replay lookup for Last-Event-ID catch-up on SSE reconnect.
 * Returns { resyncRequired: true } if the client is too far behind, if the cursor is
 * invalid, or if the cursor exceeds this tenant's latest sequence (e.g. foreign-tenant,
 * corrupted, or retention-pruned cursor).
 * Returns `safeCursor` so callers NEVER advance past an in-flight earlier transaction.
 */
export async function getMissedDomainEvents(
  db: DatabaseClient,
  recipient: DomainEventRecipient,
  lastEventSeqId: string
): Promise<{
  events: DomainEventEnvelope[];
  resyncRequired: boolean;
  latestSequenceId: string;
  safeCursor: string;
}> {
  replayRequestsTotal += 1;

  if (!/^\d+$/.test(lastEventSeqId)) {
    resyncRequiredTotal += 1;
    const cursors = await computeSafeReplayCursor(db, recipient.tenantId);
    return {
      events: [],
      resyncRequired: true,
      latestSequenceId: cursors.latestSequenceId,
      safeCursor: cursors.safeCursor,
    };
  }

  const cursors = await computeSafeReplayCursor(db, recipient.tenantId);
  const { latestSequenceId, safeCursor } = cursors;
  const requestedBig = BigInt(lastEventSeqId);
  const latestBig = BigInt(latestSequenceId);
  const safeBig = BigInt(safeCursor);

  // Impossible / foreign-tenant / retention-pruned future cursor: NEVER silently
  // suppress events in this tenant — force a clean snapshot resync.
  if (requestedBig > latestBig) {
    resyncRequiredTotal += 1;
    return {
      events: [],
      resyncRequired: true,
      latestSequenceId,
      safeCursor,
    };
  }

  if (requestedBig === latestBig) {
    return {
      events: [],
      resyncRequired: false,
      latestSequenceId,
      safeCursor: safeBig < requestedBig ? safeCursor : lastEventSeqId,
    };
  }

  const sinceIso = new Date(Date.now() - MAX_REPLAY_WINDOW_MS).toISOString();
  const rowsRes = await db.query<DomainOutboxRow>(
    `SELECT id::text, event_id, tenant_id, event_type, channel_scope, visibility_scope,
            care_mission_id, target_role, target_org_id, target_user_id,
            payload, is_simulated, occurred_at
     FROM domain_outbox_events
     WHERE tenant_id = $1
       AND id > $2::bigint
       AND occurred_at >= $3
     ORDER BY id ASC
     LIMIT $4`,
    [recipient.tenantId, lastEventSeqId, sinceIso, MAX_REPLAY_EVENTS + 1]
  );

  if (rowsRes.rows.length > MAX_REPLAY_EVENTS) {
    resyncRequiredTotal += 1;
    return { events: [], resyncRequired: true, latestSequenceId, safeCursor };
  }

  // If any rows newer than lastEventSeqId fell outside the replay time window, signal resync
  // so no missed events are silently skipped on reconnect.
  const gapRes = await db.query<{ has_gap: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM domain_outbox_events
       WHERE tenant_id = $1 AND id > $2::bigint AND occurred_at < $3
     ) AS has_gap`,
    [recipient.tenantId, lastEventSeqId, sinceIso]
  );
  if (gapRes.rows[0]?.has_gap) {
    resyncRequiredTotal += 1;
    return { events: [], resyncRequired: true, latestSequenceId, safeCursor };
  }

  // If rows were dropped because of the time window before lastEventSeqId, signal resync.
  const firstRow = rowsRes.rows[0];
  if (!firstRow && latestBig > requestedBig) {
    resyncRequiredTotal += 1;
    return { events: [], resyncRequired: true, latestSequenceId, safeCursor };
  }

  const authorized = rowsRes.rows
    .map(rowToEnvelope)
    .filter((ev) => isEventAuthorizedForRecipient(ev, recipient));

  // Always return the true MVCC commit-visibility watermark so callers NEVER skip
  // past an open lower-sequence transaction.
  return {
    events: authorized,
    resyncRequired: false,
    latestSequenceId,
    safeCursor,
  };
}

/**
 * Polling transactional outbox relay worker.
 * Compatible with both PostgreSQL 16 (SKIP LOCKED safe for multi-instance) and PGlite (single-node).
 */
export class DomainOutboxRelay {
  private readonly workerId: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private lastTickAt: string | null = null;
  private totalRelayed = 0;
  private totalErrors = 0;
  private totalRecoveredClaims = 0;

  constructor(
    private readonly options: {
      workerId?: string;
      pollIntervalMs?: number;
      batchSize?: number;
      claimLeaseMs?: number;
      retryBackoffMs?: number;
      maxRetryBackoffMs?: number;
      dbProvider?: () => Promise<DatabaseClient | null>;
      publishFn?: (event: DomainEventEnvelope) => boolean | Promise<boolean>;
    } = {}
  ) {
    this.workerId = options.workerId ?? `relay-${crypto.randomUUID().slice(0, 12)}`;
  }

  public start(): void {
    if (this.timer) return;
    const intervalMs = this.options.pollIntervalMs ?? DEFAULT_RELAY_POLL_INTERVAL_MS;
    this.timer = setInterval(() => {
      void this.flushOnce();
    }, intervalMs);
    this.timer.unref?.();
    logger.info({ intervalMs, workerId: this.workerId }, 'Domain outbox relay worker started');
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    logger.info(
      {
        workerId: this.workerId,
        totalRelayed: this.totalRelayed,
        totalErrors: this.totalErrors,
        totalRecoveredClaims: this.totalRecoveredClaims,
      },
      'Domain outbox relay worker stopped'
    );
  }

  private computeNextRetryIso(attempts: number): string | null {
    const base = this.options.retryBackoffMs ?? DEFAULT_RETRY_BACKOFF_MS;
    if (base <= 0) return null;
    const max = this.options.maxRetryBackoffMs ?? MAX_RETRY_BACKOFF_MS;
    const delayMs = Math.min(base * 2 ** Math.max(attempts - 1, 0), max);
    return new Date(Date.now() + delayMs).toISOString();
  }

  /**
   * Claims eligible outbox rows into a recoverable lease WITHOUT marking published_at.
   * Separated so tests can deterministically simulate a worker crash after claim commit.
   */
  public async claimBatchForPublish(
    db: DatabaseClient
  ): Promise<Array<{ envelope: DomainEventEnvelope; attempts: number; recovered: boolean }>> {
    const batchSize = this.options.batchSize ?? DEFAULT_RELAY_BATCH_SIZE;
    const leaseMs = this.options.claimLeaseMs ?? DEFAULT_CLAIM_LEASE_MS;
    const now = new Date();
    const nowIso = now.toISOString();
    const leaseExpiresIso = new Date(now.getTime() + leaseMs).toISOString();

    const claimWork = async (
      client: DatabaseClient
    ): Promise<Array<{ envelope: DomainEventEnvelope; attempts: number; recovered: boolean }>> => {
      // Use FOR UPDATE SKIP LOCKED on PostgreSQL so competing replicas do not block or double-claim
      // active leases, while expired leases (crashed workers) are automatically reclaimed.
      const lockClause = client.engine === 'postgres' ? ' FOR UPDATE SKIP LOCKED' : '';
      const selectRes = await client.query<
        DomainOutboxRow & { attempts: number; claimed_by: string | null; claim_expires_at: string | Date | null }
      >(
        `SELECT id::text, event_id, tenant_id, event_type, channel_scope, visibility_scope,
                care_mission_id, target_role, target_org_id, target_user_id,
                payload, is_simulated, occurred_at, attempts, claimed_by, claim_expires_at
         FROM domain_outbox_events
         WHERE published_at IS NULL
           AND attempts < $1
           AND (next_retry_at IS NULL OR next_retry_at <= $3::timestamptz)
           AND (claim_expires_at IS NULL OR claim_expires_at <= $3::timestamptz)
         ORDER BY id ASC
         LIMIT $2${lockClause}`,
        [MAX_RELAY_ATTEMPTS, batchSize, nowIso]
      );

      const claimed: Array<{ envelope: DomainEventEnvelope; attempts: number; recovered: boolean }> = [];
      for (const row of selectRes.rows) {
        const nextAttempts = Number(row.attempts) + 1;
        const parsed = DomainEventEnvelopeSchema.safeParse(rowToEnvelope(row));
        if (!parsed.success) {
          this.totalErrors += 1;
          const summary = `Invalid domain event envelope (${parsed.error.issues.length} issue(s))`.slice(
            0,
            240
          );
          await client.query(
            `UPDATE domain_outbox_events
             SET attempts = $2,
                 claimed_by = NULL,
                 claim_expires_at = NULL,
                 last_attempt_at = $3::timestamptz,
                 first_failed_at = COALESCE(first_failed_at, $3::timestamptz),
                 last_failed_at = $3::timestamptz,
                 next_retry_at = $4::timestamptz,
                 last_error = $5
             WHERE id = $1::bigint AND published_at IS NULL`,
            [row.id, nextAttempts, nowIso, this.computeNextRetryIso(nextAttempts), summary]
          );
          logger.warn(
            { sequenceId: row.id, eventType: row.event_type, issues: parsed.error.issues.length },
            'Domain outbox row failed envelope validation and was retained for retry/DLQ'
          );
          continue;
        }

        const wasExpiredClaim = Boolean(row.claimed_by);
        const claimRes = await client.query<{ id: string }>(
          `UPDATE domain_outbox_events
           SET claimed_by = $2,
               claim_expires_at = $3::timestamptz,
               last_attempt_at = $4::timestamptz,
               attempts = attempts + 1
           WHERE id = $1::bigint
             AND published_at IS NULL
             AND (claim_expires_at IS NULL OR claim_expires_at <= $4::timestamptz)
           RETURNING id::text`,
          [row.id, this.workerId, leaseExpiresIso, nowIso]
        );
        if (claimRes.rows.length > 0) {
          if (wasExpiredClaim) {
            this.totalRecoveredClaims += 1;
          }
          claimed.push({
            envelope: parsed.data,
            attempts: nextAttempts,
            recovered: wasExpiredClaim,
          });
        }
      }
      return claimed;
    };

    return db.engine === 'postgres' ? db.withTransaction(claimWork) : claimWork(db);
  }

  public async flushOnce(explicitDb?: DatabaseClient): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const db =
        explicitDb ??
        (this.options.dbProvider ? await this.options.dbProvider() : await getDatabaseClient());
      if (!db) return 0;

      // Phase 1: Atomically claim rows into a recoverable lease (published_at stays NULL!).
      // If the worker crashes after claim commit, claim_expires_at expires and another worker
      // automatically reclaims and publishes the event — zero permanent event loss.
      const toPublish = await this.claimBatchForPublish(db);

      // Phase 2: Publish strictly AFTER claim commit; ONLY set published_at once the
      // publisher (including Redis when configured) confirms acceptance.
      // Crash after Redis acceptance before DB ack results in safe at-least-once retry
      // deduplicated by stable eventId across Redis bridge, SSE stream, and workspace UI.
      let relayed = 0;
      for (const item of toPublish) {
        const { envelope, attempts } = item;
        let lastErrMsg: string | null = null;
        let ok = false;

        try {
          if (this.options.publishFn) {
            ok = await this.options.publishFn(envelope);
            if (!ok) {
              lastErrMsg = 'Event publisher rejected envelope post-commit';
            }
          } else {
            const res = await domainEventBus.publishAndBroadcastAsync(envelope);
            ok = res.ok;
            if (!res.ok) {
              lastErrMsg = sanitizeOutboxError(res.error ?? 'Redis Pub/Sub publish failed');
            }
          }
        } catch (err) {
          ok = false;
          lastErrMsg = sanitizeOutboxError(err);
        }

        if (ok) {
          try {
            await db.query(
              `UPDATE domain_outbox_events
               SET published_at = CURRENT_TIMESTAMP,
                   claimed_by = NULL,
                   claim_expires_at = NULL,
                   next_retry_at = NULL,
                   last_error = NULL
               WHERE id = $1::bigint AND published_at IS NULL`,
              [envelope.sequenceId]
            );
            relayed += 1;
            this.totalRelayed += 1;
          } catch (ackErr) {
            // Event may already have been accepted by Redis; leave published_at NULL so a
            // subsequent worker safely retries (at-least-once, idempotent by eventId).
            this.totalErrors += 1;
            logger.error(
              {
                sequenceId: envelope.sequenceId,
                eventId: envelope.eventId,
                err: sanitizeOutboxError(ackErr),
              },
              'Outbox published_at acknowledgement failed after publish; lease will expire for safe retry'
            );
          }
        } else {
          this.totalErrors += 1;
          const nextRetryIso = this.computeNextRetryIso(attempts);
          logger.warn(
            {
              sequenceId: envelope.sequenceId,
              eventId: envelope.eventId,
              eventType: envelope.eventType,
              attempts,
              nextRetryIso,
              err: lastErrMsg,
            },
            'Domain outbox publish failed; releasing lease for retry'
          );
          try {
            const failNowIso = new Date().toISOString();
            await db.query(
              `UPDATE domain_outbox_events
               SET claimed_by = NULL,
                   claim_expires_at = NULL,
                   first_failed_at = COALESCE(first_failed_at, $5::timestamptz),
                   last_failed_at = $5::timestamptz,
                   next_retry_at = $3::timestamptz,
                   last_error = $2
               WHERE id = $1::bigint
                 AND published_at IS NULL
                 AND claimed_by = $4`,
              [envelope.sequenceId, lastErrMsg ?? 'Publish failed', nextRetryIso, this.workerId, failNowIso]
            );
          } catch (releaseErr) {
            logger.error(
              {
                sequenceId: envelope.sequenceId,
                eventId: envelope.eventId,
                err: sanitizeOutboxError(releaseErr),
              },
              'Failed to release outbox lease after publish failure; lease will expire automatically'
            );
          }
        }
      }

      this.lastTickAt = new Date().toISOString();
      return relayed;
    } catch (err) {
      this.totalErrors += 1;
      logger.warn(
        { err: sanitizeOutboxError(err) },
        'Domain outbox relay tick failed'
      );
      return 0;
    } finally {
      this.running = false;
    }
  }

  public getHealth() {
    return {
      workerId: this.workerId,
      active: Boolean(this.timer),
      lastTickAt: this.lastTickAt,
      totalRelayed: this.totalRelayed,
      totalErrors: this.totalErrors,
      totalRecoveredClaims: this.totalRecoveredClaims,
    };
  }
}

export interface DeadLetterEventSummary {
  sequenceId: string;
  eventId: string;
  tenantId?: string;
  eventType: string;
  channelScope: string;
  careMissionId: string | null;
  attempts: number;
  errorCategory?: DeadLetterErrorCategory;
  lastError: string | null;
  firstFailedAt: string | null;
  lastFailedAt: string | null;
  lastAttemptAt?: string | null;
  claimedBy: string | null;
  claimExpiresAt: string | null;
  isClaimed: boolean;
  replayEligible: boolean;
  isSimulated: boolean;
  occurredAt: string;
}

export interface OutboxHealthMetrics {
  pendingCount: number | null;
  publishedCount: number | null;
  inFlightClaimedCount: number | null;
  expiredClaimCount: number | null;
  failedAttemptsCount: number | null;
  deadLetterCount: number | null;
  oldestUnpublishedAgeSeconds: number | null;
  lastSuccessfulPublishAt: string | null;
  lastFailedPublishAt: string | null;
  collectedAt: string;
  dataSourceStatus: 'AVAILABLE' | 'UNAVAILABLE';
  retryDistribution: {
    attempts0: number | null;
    attempts1to4: number | null;
    deadLetter5Plus: number | null;
  };
  replayRequestsTotal: number;
  resyncRequiredTotal: number;
  overallStatus:
    | 'HEALTHY'
    | 'DELAYED'
    | 'RETRYING'
    | 'DEAD_LETTERED'
    | 'REDIS_UNAVAILABLE'
    | 'DB_UNAVAILABLE';
  clientProcessingAckSupported: false;
  externalAlertingSupported: false;
}

export async function getOutboxBacklogCounts(
  db: DatabaseClient,
  tenantId: string
): Promise<{ pendingCount: number; inFlightClaimedCount: number; deadLetterCount: number }> {
  const res = await db.query<{ pending: string; claimed: string; dlq: string }>(
    `SELECT
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2 AND (claim_expires_at IS NULL OR claim_expires_at <= CURRENT_TIMESTAMP))::text AS pending,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2 AND claim_expires_at > CURRENT_TIMESTAMP)::text AS claimed,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts >= $2)::text AS dlq
     FROM domain_outbox_events
     WHERE tenant_id = $1`,
    [tenantId, MAX_RELAY_ATTEMPTS]
  );
  return {
    pendingCount: Number(res.rows[0]?.pending ?? '0'),
    inFlightClaimedCount: Number(res.rows[0]?.claimed ?? '0'),
    deadLetterCount: Number(res.rows[0]?.dlq ?? '0'),
  };
}

export async function getOutboxHealthMetrics(
  db: DatabaseClient,
  tenantId: string,
  redisHealth: { redisConfigured: boolean; publisherConnected: boolean; subscriberConnected: boolean }
): Promise<OutboxHealthMetrics> {
  const res = await db.query<{
    pending: string;
    published: string;
    claimed: string;
    expired_claimed: string;
    failed_attempts: string;
    dlq: string;
    att0: string;
    att1to4: string;
    oldest_unpub: string | Date | null;
    last_pub: string | Date | null;
    last_failed: string | Date | null;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2 AND (claim_expires_at IS NULL OR claim_expires_at <= CURRENT_TIMESTAMP))::text AS pending,
       COUNT(*) FILTER (WHERE published_at IS NOT NULL)::text AS published,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2 AND claim_expires_at > CURRENT_TIMESTAMP)::text AS claimed,
       COUNT(*) FILTER (WHERE published_at IS NULL AND claim_expires_at IS NOT NULL AND claim_expires_at <= CURRENT_TIMESTAMP)::text AS expired_claimed,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts > 0)::text AS failed_attempts,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts >= $2)::text AS dlq,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts = 0)::text AS att0,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts > 0 AND attempts < $2)::text AS att1to4,
       MIN(created_at) FILTER (WHERE published_at IS NULL) AS oldest_unpub,
       MAX(published_at) AS last_pub,
       MAX(last_failed_at) AS last_failed
     FROM domain_outbox_events
     WHERE tenant_id = $1`,
    [tenantId, MAX_RELAY_ATTEMPTS]
  );

  const row = res.rows[0];
  const pendingCount = Number(row?.pending ?? '0');
  const publishedCount = Number(row?.published ?? '0');
  const inFlightClaimedCount = Number(row?.claimed ?? '0');
  const expiredClaimCount = Number(row?.expired_claimed ?? '0');
  const failedAttemptsCount = Number(row?.failed_attempts ?? '0');
  const deadLetterCount = Number(row?.dlq ?? '0');
  const attempts0 = Number(row?.att0 ?? '0');
  const attempts1to4 = Number(row?.att1to4 ?? '0');

  const oldestUnpubMs = row?.oldest_unpub ? new Date(row.oldest_unpub).getTime() : null;
  const oldestUnpublishedAgeSeconds =
    oldestUnpubMs !== null ? Math.max(0, Math.round((Date.now() - oldestUnpubMs) / 1000)) : null;
  const lastSuccessfulPublishAt = row?.last_pub
    ? row.last_pub instanceof Date
      ? row.last_pub.toISOString()
      : String(row.last_pub)
    : null;
  const lastFailedPublishAt = row?.last_failed
    ? row.last_failed instanceof Date
      ? row.last_failed.toISOString()
      : String(row.last_failed)
    : null;

  let overallStatus: OutboxHealthMetrics['overallStatus'] = 'HEALTHY';
  if (deadLetterCount > 0) {
    overallStatus = 'DEAD_LETTERED';
  } else if (redisHealth.redisConfigured && (!redisHealth.publisherConnected || !redisHealth.subscriberConnected)) {
    overallStatus = 'REDIS_UNAVAILABLE';
  } else if (attempts1to4 > 0 || expiredClaimCount > 0) {
    overallStatus = 'RETRYING';
  } else if (
    oldestUnpublishedAgeSeconds !== null &&
    oldestUnpublishedAgeSeconds >= DELAYED_BACKLOG_THRESHOLD_SECONDS
  ) {
    overallStatus = 'DELAYED';
  }

  return {
    pendingCount,
    publishedCount,
    inFlightClaimedCount,
    expiredClaimCount,
    failedAttemptsCount,
    deadLetterCount,
    oldestUnpublishedAgeSeconds,
    lastSuccessfulPublishAt,
    lastFailedPublishAt,
    collectedAt: new Date().toISOString(),
    dataSourceStatus: 'AVAILABLE',
    retryDistribution: {
      attempts0,
      attempts1to4,
      deadLetter5Plus: deadLetterCount,
    },
    replayRequestsTotal,
    resyncRequiredTotal,
    overallStatus,
    clientProcessingAckSupported: false,
    externalAlertingSupported: false,
  };
}

export interface ListDeadLetterOptions {
  limit?: number;
  offset?: number;
  eventType?: string;
  channelScope?: 'TENANT' | 'ROLE' | 'ORG' | 'USER' | 'MISSION';
  errorCategory?: DeadLetterErrorCategory;
  dateFrom?: string;
  dateTo?: string;
}

export interface DeadLetterPageResult {
  events: DeadLetterEventSummary[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export async function listDeadLetterDomainEventsPage(
  db: DatabaseClient,
  tenantId: string,
  options: ListDeadLetterOptions = {}
): Promise<DeadLetterPageResult> {
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 50), 1), 200);
  const offset = Math.min(Math.max(Math.floor(options.offset ?? 0), 0), 10_000);
  const params: unknown[] = [tenantId, MAX_RELAY_ATTEMPTS];
  const conditions: string[] = [
    'tenant_id = $1',
    'published_at IS NULL',
    'attempts >= $2',
  ];

  if (options.eventType) {
    params.push(options.eventType.trim());
    conditions.push(`LOWER(event_type) = LOWER($${params.length})`);
  }
  if (options.channelScope) {
    params.push(options.channelScope);
    conditions.push(`channel_scope = $${params.length}`);
  }
  if (options.dateFrom) {
    params.push(options.dateFrom);
    conditions.push(`occurred_at >= $${params.length}::timestamptz`);
  }
  if (options.dateTo) {
    params.push(options.dateTo);
    conditions.push(`occurred_at <= $${params.length}::timestamptz`);
  }

  const whereSql = conditions.join(' AND ');
  const nowMs = Date.now();

  const countRes = await db.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events WHERE ${whereSql}`,
    params
  );
  const totalCount = Number(countRes.rows[0]?.cnt ?? '0');

  const queryParams = [...params, limit, offset];
  const res = await db.query<{
    id: string;
    event_id: string;
    tenant_id: string;
    event_type: string;
    channel_scope: string;
    care_mission_id: string | null;
    attempts: number;
    last_error: string | null;
    first_failed_at: string | Date | null;
    last_failed_at: string | Date | null;
    last_attempt_at: string | Date | null;
    claimed_by: string | null;
    claim_expires_at: string | Date | null;
    is_simulated: boolean;
    occurred_at: string | Date;
  }>(
    `SELECT id::text, event_id, tenant_id, event_type, channel_scope, care_mission_id,
            attempts, last_error, first_failed_at, last_failed_at, last_attempt_at,
            claimed_by, claim_expires_at, is_simulated, occurred_at
     FROM domain_outbox_events
     WHERE ${whereSql}
     ORDER BY id DESC
     LIMIT $${queryParams.length - 1}
     OFFSET $${queryParams.length}`,
    queryParams
  );

  const mapped = res.rows.map((r): DeadLetterEventSummary => {
    const claimExpIso = r.claim_expires_at
      ? r.claim_expires_at instanceof Date
        ? r.claim_expires_at.toISOString()
        : String(r.claim_expires_at)
      : null;
    const isClaimed = Boolean(claimExpIso && new Date(claimExpIso).getTime() > nowMs);
    const sanitizedError = r.last_error ? sanitizeOutboxError(r.last_error) : null;
    return {
      sequenceId: String(r.id),
      eventId: r.event_id,
      tenantId: r.tenant_id,
      eventType: r.event_type,
      channelScope: r.channel_scope,
      careMissionId: r.care_mission_id,
      attempts: Number(r.attempts),
      errorCategory: classifyOutboxErrorCategory(sanitizedError),
      lastError: sanitizedError,
      firstFailedAt: r.first_failed_at
        ? r.first_failed_at instanceof Date
          ? r.first_failed_at.toISOString()
          : String(r.first_failed_at)
        : null,
      lastFailedAt: r.last_failed_at
        ? r.last_failed_at instanceof Date
          ? r.last_failed_at.toISOString()
          : String(r.last_failed_at)
        : null,
      lastAttemptAt: r.last_attempt_at
        ? r.last_attempt_at instanceof Date
          ? r.last_attempt_at.toISOString()
          : String(r.last_attempt_at)
        : null,
      claimedBy: r.claimed_by,
      claimExpiresAt: claimExpIso,
      isClaimed,
      replayEligible: !isClaimed,
      isSimulated: Boolean(r.is_simulated),
      occurredAt:
        r.occurred_at instanceof Date ? r.occurred_at.toISOString() : String(r.occurred_at),
    };
  });

  const filtered = options.errorCategory
    ? mapped.filter((e) => e.errorCategory === options.errorCategory)
    : mapped;

  return {
    events: filtered,
    totalCount: options.errorCategory ? filtered.length : totalCount,
    limit,
    offset,
    hasMore: options.errorCategory ? false : offset + mapped.length < totalCount,
  };
}

export async function listDeadLetterDomainEvents(
  db: DatabaseClient,
  tenantId: string,
  limit = 50
): Promise<DeadLetterEventSummary[]> {
  const page = await listDeadLetterDomainEventsPage(db, tenantId, { limit, offset: 0 });
  return page.events;
}

export type ReplayDeadLetterOutcome =
  | 'REQUEUED'
  | 'NOT_FOUND'
  | 'ALREADY_PUBLISHED'
  | 'ALREADY_CLAIMED'
  | 'NOT_ELIGIBLE';

export async function replayDeadLetterDomainEventDetailed(
  db: DatabaseClient,
  tenantId: string,
  sequenceId: string,
  actor?: { userId: string; role: string; organizationId?: string | null; requestId?: string | null }
): Promise<ReplayDeadLetterOutcome> {
  if (!/^\d+$/.test(sequenceId)) return 'NOT_FOUND';

  const work = async (tx: DatabaseClient): Promise<ReplayDeadLetterOutcome> => {
    const lockClause = tx.engine === 'postgres' ? ' FOR UPDATE' : '';
    const existingRes = await tx.query<{
      id: string;
      event_id: string;
      event_type: string;
      attempts: number;
      published_at: string | Date | null;
      claim_expires_at: string | Date | null;
      last_error: string | null;
      first_failed_at: string | Date | null;
      last_failed_at: string | Date | null;
    }>(
      `SELECT id::text, event_id, event_type, attempts, published_at, claim_expires_at,
              last_error, first_failed_at, last_failed_at
       FROM domain_outbox_events
       WHERE id = $1::bigint
         AND tenant_id = $2${lockClause}`,
      [sequenceId, tenantId]
    );
    const prior = existingRes.rows[0];
    if (!prior) return 'NOT_FOUND';
    if (prior.published_at !== null) return 'ALREADY_PUBLISHED';
    if (
      prior.claim_expires_at &&
      new Date(prior.claim_expires_at).getTime() > Date.now()
    ) {
      return 'ALREADY_CLAIMED';
    }
    if (Number(prior.attempts) < MAX_RELAY_ATTEMPTS) return 'NOT_ELIGIBLE';

    const upd = await tx.query<{ id: string }>(
      `UPDATE domain_outbox_events
       SET attempts = 0,
           claimed_by = NULL,
           claim_expires_at = NULL,
           next_retry_at = NULL,
           last_error = NULL
       WHERE id = $1::bigint
         AND tenant_id = $2
         AND published_at IS NULL
         AND attempts >= $3
         AND (claim_expires_at IS NULL OR claim_expires_at <= CURRENT_TIMESTAMP)
       RETURNING id::text`,
      [sequenceId, tenantId, MAX_RELAY_ATTEMPTS]
    );
    if (upd.rows.length === 0) return 'NOT_ELIGIBLE';

    // Preserve prior failure metadata in immutable audit_events without exposing PII/secrets.
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, previous_state_ref, new_state_ref,
         reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'OUTBOX_DLQ_REPLAY_REQUESTED','domain_outbox_events',$5,$6::jsonb,$7::jsonb,$8,'EVENTS_ADMIN_API',CURRENT_TIMESTAMP)`,
      [
        tenantId,
        actor?.userId ?? null,
        actor?.role ?? 'ADMIN',
        actor?.organizationId ?? null,
        prior.event_id,
        JSON.stringify({
          sequenceId: prior.id,
          eventType: prior.event_type,
          priorAttempts: Number(prior.attempts),
          priorError: sanitizeOutboxError(prior.last_error ?? 'none'),
          firstFailedAt: prior.first_failed_at,
          lastFailedAt: prior.last_failed_at,
          requestId: actor?.requestId ?? null,
        }),
        JSON.stringify({
          status: 'REQUEUED',
          attempts: 0,
          note: 'Replay requested; publication and downstream processing are separate asynchronous steps.',
        }),
        'Authorized administrator requested dead-letter event replay.',
      ]
    );

    return 'REQUEUED';
  };

  return db.engine === 'postgres' ? db.withTransaction(work) : work(db);
}

export async function replayDeadLetterDomainEvent(
  db: DatabaseClient,
  tenantId: string,
  sequenceId: string,
  actor?: { userId: string; role: string; organizationId?: string | null; requestId?: string | null }
): Promise<boolean> {
  const outcome = await replayDeadLetterDomainEventDetailed(db, tenantId, sequenceId, actor);
  return outcome === 'REQUEUED';
}

export const domainOutboxRelay = new DomainOutboxRelay();
