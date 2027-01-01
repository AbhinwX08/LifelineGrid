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

function sanitizeOutboxError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Outbox publish error';
  return raw
    .replace(/redis(s)?:\/\/\S+/gi, 'redis://[redacted]')
    .replace(/postgres(ql)?:\/\/\S+/gi, 'postgres://[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 240);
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

/**
 * Bounded replay lookup for Last-Event-ID catch-up on SSE reconnect.
 * Returns { resyncRequired: true } if the client is too far behind or if the sequence is invalid.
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

  if (BigInt(lastEventSeqId) >= BigInt(latestSequenceId)) {
    return {
      events: [],
      resyncRequired: false,
      latestSequenceId,
      safeCursor:
        BigInt(safeCursor) < BigInt(lastEventSeqId) ? safeCursor : lastEventSeqId,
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
  if (!firstRow && BigInt(latestSequenceId) > BigInt(lastEventSeqId)) {
    resyncRequiredTotal += 1;
    return { events: [], resyncRequired: true, latestSequenceId, safeCursor };
  }

  const authorized = rowsRes.rows
    .map(rowToEnvelope)
    .filter((ev) => isEventAuthorizedForRecipient(ev, recipient));

  // Pin cursor back if an earlier transaction is still open (never skip past safeCursor!).
  const effectiveSafeCursor =
    BigInt(safeCursor) >= BigInt(lastEventSeqId) ? safeCursor : lastEventSeqId;

  return {
    events: authorized,
    resyncRequired: false,
    latestSequenceId,
    safeCursor: effectiveSafeCursor,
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
  eventType: string;
  channelScope: string;
  careMissionId: string | null;
  attempts: number;
  lastError: string | null;
  firstFailedAt: string | null;
  lastFailedAt: string | null;
  claimedBy: string | null;
  claimExpiresAt: string | null;
  isClaimed: boolean;
  replayEligible: boolean;
  isSimulated: boolean;
  occurredAt: string;
}

export interface OutboxHealthMetrics {
  pendingCount: number;
  inFlightClaimedCount: number;
  expiredClaimCount: number;
  deadLetterCount: number;
  oldestUnpublishedAgeSeconds: number | null;
  lastSuccessfulPublishAt: string | null;
  retryDistribution: {
    attempts0: number;
    attempts1to4: number;
    deadLetter5Plus: number;
  };
  replayRequestsTotal: number;
  resyncRequiredTotal: number;
  overallStatus: 'HEALTHY' | 'DELAYED' | 'RETRYING' | 'DEAD_LETTERED' | 'REDIS_UNAVAILABLE';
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
    claimed: string;
    expired_claimed: string;
    dlq: string;
    att0: string;
    att1to4: string;
    oldest_unpub: string | Date | null;
    last_pub: string | Date | null;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2 AND (claim_expires_at IS NULL OR claim_expires_at <= CURRENT_TIMESTAMP))::text AS pending,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2 AND claim_expires_at > CURRENT_TIMESTAMP)::text AS claimed,
       COUNT(*) FILTER (WHERE published_at IS NULL AND claim_expires_at IS NOT NULL AND claim_expires_at <= CURRENT_TIMESTAMP)::text AS expired_claimed,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts >= $2)::text AS dlq,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts = 0)::text AS att0,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts > 0 AND attempts < $2)::text AS att1to4,
       MIN(created_at) FILTER (WHERE published_at IS NULL) AS oldest_unpub,
       MAX(published_at) AS last_pub
     FROM domain_outbox_events
     WHERE tenant_id = $1`,
    [tenantId, MAX_RELAY_ATTEMPTS]
  );

  const row = res.rows[0];
  const pendingCount = Number(row?.pending ?? '0');
  const inFlightClaimedCount = Number(row?.claimed ?? '0');
  const expiredClaimCount = Number(row?.expired_claimed ?? '0');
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
    inFlightClaimedCount,
    expiredClaimCount,
    deadLetterCount,
    oldestUnpublishedAgeSeconds,
    lastSuccessfulPublishAt,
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

export async function listDeadLetterDomainEvents(
  db: DatabaseClient,
  tenantId: string,
  limit = 50
): Promise<DeadLetterEventSummary[]> {
  const bounded = Math.min(Math.max(limit, 1), 200);
  const nowMs = Date.now();
  const res = await db.query<{
    id: string;
    event_id: string;
    event_type: string;
    channel_scope: string;
    care_mission_id: string | null;
    attempts: number;
    last_error: string | null;
    first_failed_at: string | Date | null;
    last_failed_at: string | Date | null;
    claimed_by: string | null;
    claim_expires_at: string | Date | null;
    is_simulated: boolean;
    occurred_at: string | Date;
  }>(
    `SELECT id::text, event_id, event_type, channel_scope, care_mission_id,
            attempts, last_error, first_failed_at, last_failed_at,
            claimed_by, claim_expires_at, is_simulated, occurred_at
     FROM domain_outbox_events
     WHERE tenant_id = $1
       AND published_at IS NULL
       AND attempts >= $2
     ORDER BY id DESC
     LIMIT $3`,
    [tenantId, MAX_RELAY_ATTEMPTS, bounded]
  );
  return res.rows.map((r) => {
    const claimExpIso = r.claim_expires_at
      ? r.claim_expires_at instanceof Date
        ? r.claim_expires_at.toISOString()
        : String(r.claim_expires_at)
      : null;
    const isClaimed = Boolean(claimExpIso && new Date(claimExpIso).getTime() > nowMs);
    return {
      sequenceId: String(r.id),
      eventId: r.event_id,
      eventType: r.event_type,
      channelScope: r.channel_scope,
      careMissionId: r.care_mission_id,
      attempts: Number(r.attempts),
      lastError: r.last_error,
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
      claimedBy: r.claimed_by,
      claimExpiresAt: claimExpIso,
      isClaimed,
      replayEligible: !isClaimed,
      isSimulated: Boolean(r.is_simulated),
      occurredAt:
        r.occurred_at instanceof Date ? r.occurred_at.toISOString() : String(r.occurred_at),
    };
  });
}

export async function replayDeadLetterDomainEvent(
  db: DatabaseClient,
  tenantId: string,
  sequenceId: string,
  actor?: { userId: string; role: string; organizationId?: string | null }
): Promise<boolean> {
  if (!/^\d+$/.test(sequenceId)) return false;

  const work = async (tx: DatabaseClient): Promise<boolean> => {
    const lockClause = tx.engine === 'postgres' ? ' FOR UPDATE' : '';
    const existingRes = await tx.query<{
      id: string;
      event_id: string;
      event_type: string;
      attempts: number;
      last_error: string | null;
      first_failed_at: string | Date | null;
      last_failed_at: string | Date | null;
    }>(
      `SELECT id::text, event_id, event_type, attempts, last_error, first_failed_at, last_failed_at
       FROM domain_outbox_events
       WHERE id = $1::bigint
         AND tenant_id = $2
         AND published_at IS NULL
         AND attempts >= $3
         AND (claim_expires_at IS NULL OR claim_expires_at <= CURRENT_TIMESTAMP)${lockClause}`,
      [sequenceId, tenantId, MAX_RELAY_ATTEMPTS]
    );
    const prior = existingRes.rows[0];
    if (!prior) return false;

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
       RETURNING id::text`,
      [sequenceId, tenantId, MAX_RELAY_ATTEMPTS]
    );
    if (upd.rows.length === 0) return false;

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
        }),
        JSON.stringify({ status: 'REQUEUED', attempts: 0 }),
        'Authorized administrator requested dead-letter event replay.',
      ]
    );

    return true;
  };

  return db.engine === 'postgres' ? db.withTransaction(work) : work(db);
}

export const domainOutboxRelay = new DomainOutboxRelay();
