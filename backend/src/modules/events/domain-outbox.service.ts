import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { DatabaseClient } from '../../config/database.js';
import { getDatabaseClient } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import {
  publishDomainEventToBus,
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
 * Bounded replay lookup for Last-Event-ID catch-up on SSE reconnect.
 * Returns { resyncRequired: true } if the client is too far behind or if the sequence is invalid.
 */
export async function getMissedDomainEvents(
  db: DatabaseClient,
  recipient: DomainEventRecipient,
  lastEventSeqId: string
): Promise<{ events: DomainEventEnvelope[]; resyncRequired: boolean; latestSequenceId: string }> {
  if (!/^\d+$/.test(lastEventSeqId)) {
    const latestRes = await db.query<{ max_id: string | null }>(
      `SELECT COALESCE(MAX(id), 0)::text AS max_id FROM domain_outbox_events WHERE tenant_id = $1`,
      [recipient.tenantId]
    );
    return {
      events: [],
      resyncRequired: true,
      latestSequenceId: latestRes.rows[0]?.max_id ?? '0',
    };
  }

  const latestRes = await db.query<{ max_id: string | null }>(
    `SELECT COALESCE(MAX(id), 0)::text AS max_id FROM domain_outbox_events WHERE tenant_id = $1`,
    [recipient.tenantId]
  );
  const latestSequenceId = latestRes.rows[0]?.max_id ?? '0';

  if (BigInt(lastEventSeqId) >= BigInt(latestSequenceId)) {
    return { events: [], resyncRequired: false, latestSequenceId };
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
    return { events: [], resyncRequired: true, latestSequenceId };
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
    return { events: [], resyncRequired: true, latestSequenceId };
  }

  // If rows were dropped because of the time window before lastEventSeqId, signal resync.
  const firstRow = rowsRes.rows[0];
  if (!firstRow && BigInt(latestSequenceId) > BigInt(lastEventSeqId)) {
    return { events: [], resyncRequired: true, latestSequenceId };
  }

  const authorized = rowsRes.rows
    .map(rowToEnvelope)
    .filter((ev) => isEventAuthorizedForRecipient(ev, recipient));

  return { events: authorized, resyncRequired: false, latestSequenceId };
}

/**
 * Polling transactional outbox relay worker.
 * Compatible with both PostgreSQL 16 (SKIP LOCKED safe for multi-instance) and PGlite (single-node).
 */
export class DomainOutboxRelay {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private lastTickAt: string | null = null;
  private totalRelayed = 0;
  private totalErrors = 0;

  constructor(
    private readonly options: {
      pollIntervalMs?: number;
      batchSize?: number;
      dbProvider?: () => Promise<DatabaseClient | null>;
      publishFn?: (event: DomainEventEnvelope) => boolean;
    } = {}
  ) {}

  public start(): void {
    if (this.timer) return;
    const intervalMs = this.options.pollIntervalMs ?? DEFAULT_RELAY_POLL_INTERVAL_MS;
    this.timer = setInterval(() => {
      void this.flushOnce();
    }, intervalMs);
    this.timer.unref?.();
    logger.info({ intervalMs }, 'Domain outbox relay worker started');
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    logger.info(
      { totalRelayed: this.totalRelayed, totalErrors: this.totalErrors },
      'Domain outbox relay worker stopped'
    );
  }

  public async flushOnce(explicitDb?: DatabaseClient): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const db =
        explicitDb ??
        (this.options.dbProvider ? await this.options.dbProvider() : await getDatabaseClient());
      if (!db) return 0;

      const batchSize = this.options.batchSize ?? DEFAULT_RELAY_BATCH_SIZE;
      const publishFn =
        this.options.publishFn ?? ((ev: DomainEventEnvelope) => domainEventBus.publishAndBroadcast(ev));

      // Phase 1: Claim, validate, and mark published atomically inside the DB transaction.
      // No local EventEmitter or Redis Pub/Sub broadcast occurs until COMMIT succeeds,
      // eliminating phantom/uncommitted event publication (BE-RECHECK-01).
      const claimBatch = async (client: DatabaseClient): Promise<DomainEventEnvelope[]> => {
        // Use FOR UPDATE SKIP LOCKED on PostgreSQL so concurrent replicas never claim
        // and duplicate-broadcast the same unpublished outbox rows.
        const lockClause = client.engine === 'postgres' ? ' FOR UPDATE SKIP LOCKED' : '';
        const selectRes = await client.query<DomainOutboxRow>(
          `SELECT id::text, event_id, tenant_id, event_type, channel_scope, visibility_scope,
                  care_mission_id, target_role, target_org_id, target_user_id,
                  payload, is_simulated, occurred_at
           FROM domain_outbox_events
           WHERE published_at IS NULL AND attempts < $1
           ORDER BY id ASC
           LIMIT $2${lockClause}`,
          [MAX_RELAY_ATTEMPTS, batchSize]
        );

        const claimed: DomainEventEnvelope[] = [];
        for (const row of selectRes.rows) {
          const parsed = DomainEventEnvelopeSchema.safeParse(rowToEnvelope(row));
          if (!parsed.success) {
            this.totalErrors += 1;
            const summary = `Invalid domain event envelope (${parsed.error.issues.length} issue(s))`.slice(
              0,
              240
            );
            await client.query(
              `UPDATE domain_outbox_events
               SET attempts = attempts + 1, last_error = $2
               WHERE id = $1::bigint AND published_at IS NULL`,
              [row.id, summary]
            );
            logger.warn(
              { sequenceId: row.id, eventType: row.event_type, issues: parsed.error.issues.length },
              'Domain outbox row failed envelope validation and was retained for retry/DLQ'
            );
            continue;
          }

          const claimRes = await client.query<{ id: string }>(
            `UPDATE domain_outbox_events
             SET published_at = CURRENT_TIMESTAMP, attempts = attempts + 1, last_error = NULL
             WHERE id = $1::bigint AND published_at IS NULL
             RETURNING id::text`,
            [row.id]
          );
          if (claimRes.rows.length > 0) {
            claimed.push(parsed.data);
          }
        }
        return claimed;
      };

      const toPublish =
        db.engine === 'postgres' ? await db.withTransaction(claimBatch) : await claimBatch(db);

      // Phase 2: Broadcast strictly AFTER database COMMIT succeeds.
      // If publishing throws or returns false, best-effort release published_at back to NULL
      // so the row is retried on the next tick (and moves to DLQ once attempts >= MAX_RELAY_ATTEMPTS).
      let relayed = 0;
      for (const envelope of toPublish) {
        try {
          const ok = publishFn(envelope);
          if (ok) {
            relayed += 1;
            this.totalRelayed += 1;
          } else {
            this.totalErrors += 1;
            await db.query(
              `UPDATE domain_outbox_events
               SET published_at = NULL, last_error = $2
               WHERE id = $1::bigint`,
              [envelope.sequenceId, 'Event publisher rejected envelope post-commit']
            );
          }
        } catch (err) {
          this.totalErrors += 1;
          const msg = err instanceof Error ? err.message.slice(0, 240) : 'Post-commit publish error';
          logger.warn(
            {
              sequenceId: envelope.sequenceId,
              eventId: envelope.eventId,
              eventType: envelope.eventType,
              err: msg,
            },
            'Domain outbox post-commit publish failed; scheduling retry'
          );
          try {
            await db.query(
              `UPDATE domain_outbox_events
               SET published_at = NULL, last_error = $2
               WHERE id = $1::bigint`,
              [envelope.sequenceId, msg]
            );
          } catch (releaseErr) {
            logger.error(
              {
                sequenceId: envelope.sequenceId,
                eventId: envelope.eventId,
                err: releaseErr instanceof Error ? releaseErr.message.slice(0, 240) : 'unknown',
              },
              'Failed to release outbox row after post-commit publish failure'
            );
          }
        }
      }

      this.lastTickAt = new Date().toISOString();
      return relayed;
    } catch (err) {
      this.totalErrors += 1;
      logger.warn(
        { err: err instanceof Error ? err.message : 'unknown' },
        'Domain outbox relay tick failed'
      );
      return 0;
    } finally {
      this.running = false;
    }
  }

  public getHealth() {
    return {
      active: Boolean(this.timer),
      lastTickAt: this.lastTickAt,
      totalRelayed: this.totalRelayed,
      totalErrors: this.totalErrors,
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
  isSimulated: boolean;
  occurredAt: string;
}

export async function getOutboxBacklogCounts(
  db: DatabaseClient,
  tenantId: string
): Promise<{ pendingCount: number; deadLetterCount: number }> {
  const res = await db.query<{ pending: string; dlq: string }>(
    `SELECT
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts < $2)::text AS pending,
       COUNT(*) FILTER (WHERE published_at IS NULL AND attempts >= $2)::text AS dlq
     FROM domain_outbox_events
     WHERE tenant_id = $1`,
    [tenantId, MAX_RELAY_ATTEMPTS]
  );
  return {
    pendingCount: Number(res.rows[0]?.pending ?? '0'),
    deadLetterCount: Number(res.rows[0]?.dlq ?? '0'),
  };
}

export async function listDeadLetterDomainEvents(
  db: DatabaseClient,
  tenantId: string,
  limit = 50
): Promise<DeadLetterEventSummary[]> {
  const bounded = Math.min(Math.max(limit, 1), 200);
  const res = await db.query<{
    id: string;
    event_id: string;
    event_type: string;
    channel_scope: string;
    care_mission_id: string | null;
    attempts: number;
    last_error: string | null;
    is_simulated: boolean;
    occurred_at: string | Date;
  }>(
    `SELECT id::text, event_id, event_type, channel_scope, care_mission_id,
            attempts, last_error, is_simulated, occurred_at
     FROM domain_outbox_events
     WHERE tenant_id = $1
       AND published_at IS NULL
       AND attempts >= $2
     ORDER BY id DESC
     LIMIT $3`,
    [tenantId, MAX_RELAY_ATTEMPTS, bounded]
  );
  return res.rows.map((r) => ({
    sequenceId: String(r.id),
    eventId: r.event_id,
    eventType: r.event_type,
    channelScope: r.channel_scope,
    careMissionId: r.care_mission_id,
    attempts: Number(r.attempts),
    lastError: r.last_error,
    isSimulated: Boolean(r.is_simulated),
    occurredAt:
      r.occurred_at instanceof Date ? r.occurred_at.toISOString() : String(r.occurred_at),
  }));
}

export async function replayDeadLetterDomainEvent(
  db: DatabaseClient,
  tenantId: string,
  sequenceId: string
): Promise<boolean> {
  if (!/^\d+$/.test(sequenceId)) return false;
  const res = await db.query<{ id: string }>(
    `UPDATE domain_outbox_events
     SET attempts = 0, last_error = NULL
     WHERE id = $1::bigint
       AND tenant_id = $2
       AND published_at IS NULL
       AND attempts >= $3
     RETURNING id::text`,
    [sequenceId, tenantId, MAX_RELAY_ATTEMPTS]
  );
  return res.rows.length > 0;
}

export const domainOutboxRelay = new DomainOutboxRelay();
