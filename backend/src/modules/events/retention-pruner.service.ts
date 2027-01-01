import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { pruneExpiredBrowserAcks } from './event-ack.service.js';

const RETENTION_PRUNER_LOCK_KEY = 'lifeline:retention_pruner:v1';
export const DEFAULT_IDEMPOTENCY_GRACE_MINUTES = 60;
export const DEFAULT_MAX_BATCHES_PER_RUN = 1;

export type RetentionFailureCategory =
  | 'LOCK_ERROR'
  | 'CONNECTION_ERROR'
  | 'TIMEOUT'
  | 'QUERY_ERROR'
  | 'UNKNOWN';

export interface RetentionPruneResult {
  ran: boolean;
  skippedDisabled: boolean;
  skippedLockHeld: boolean;
  outboxRowsDeleted: number;
  idempotencyRowsDeleted: number;
  batchesProcessed: number;
  moreEligibleRowsMayExist: boolean;
  durationMs: number;
  outboxRetentionDays: number;
  idempotencyRetentionDays: number;
  idempotencyGraceMinutes: number;
  batchSize: number;
  error?: string;
  failureCategory?: RetentionFailureCategory;
}

export interface RetentionPruneOptions {
  enabled?: boolean;
  now?: Date;
  outboxRetentionDays?: number;
  idempotencyRetentionDays?: number;
  idempotencyGraceMinutes?: number;
  batchSize?: number;
  maxBatchesPerRun?: number;
}

export interface RetentionPrunerHealth {
  enabled: boolean;
  outboxRetentionDays: number;
  idempotencyRetentionDays: number;
  idempotencyGraceMinutes: number;
  batchSize: number;
  lastSuccessfulRunAt: string | null;
  lastFailedRunAt: string | null;
  lastFailureCategory: RetentionFailureCategory | null;
  lastDurationMs: number | null;
  totalRuns: number;
  totalLockSkips: number;
  totalErrors: number;
  totalBatchesProcessed: number;
  totalOutboxDeleted: number;
  totalIdempotencyDeleted: number;
}

const prunerState = {
  lastSuccessfulRunAt: null as string | null,
  lastFailedRunAt: null as string | null,
  lastFailureCategory: null as RetentionFailureCategory | null,
  lastDurationMs: null as number | null,
  totalRuns: 0,
  totalLockSkips: 0,
  totalErrors: 0,
  totalBatchesProcessed: 0,
  totalOutboxDeleted: 0,
  totalIdempotencyDeleted: 0,
};

export function getRetentionPrunerHealth(): RetentionPrunerHealth {
  return {
    enabled: env.RETENTION_PRUNING_ENABLED,
    outboxRetentionDays: env.OUTBOX_RETENTION_DAYS,
    idempotencyRetentionDays: env.IDEMPOTENCY_RETENTION_DAYS,
    idempotencyGraceMinutes: DEFAULT_IDEMPOTENCY_GRACE_MINUTES,
    batchSize: env.RETENTION_PRUNE_BATCH_SIZE,
    ...prunerState,
  };
}

function clampFiniteInt(raw: number | undefined, fallback: number, min: number, max: number): number {
  const val = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : fallback;
  return Math.min(max, Math.max(min, val));
}

function classifyFailure(err: unknown): RetentionFailureCategory {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('cancel')) return 'TIMEOUT';
  if (msg.includes('advisory') || msg.includes('lock') || msg.includes('deadlock')) return 'LOCK_ERROR';
  if (msg.includes('econn') || msg.includes('connection') || msg.includes('terminated')) {
    return 'CONNECTION_ERROR';
  }
  if (msg.includes('syntax') || msg.includes('column') || msg.includes('relation')) return 'QUERY_ERROR';
  return 'UNKNOWN';
}

/**
 * Advisory-locked, bounded-batch retention pruner (DEF-02 / H1).
 *
 * Safety invariants:
 * 1) domain_outbox_events: Deletes STRICTLY already-published rows
 *    (`published_at IS NOT NULL AND published_at < cutoff`).
 *    Unpublished, pending, claimed, retrying, and dead-letter rows (`published_at IS NULL`)
 *    are NEVER deleted under any condition.
 * 2) event_idempotency_records: Deletes rows expired past `idempotencyGraceMinutes`
 *    (`expires_at < now - grace`) and legacy TTL-less rows older than `idempotencyRetentionDays`
 *    based on `first_received_at`. Recently expired or active rows remain protected.
 * 3) Runs inside PostgreSQL transaction-scoped advisory lock (`pg_try_advisory_xact_lock`)
 *    so concurrent replicas coordinate safely with zero stale locks.
 */
export async function pruneExpiredRetentionRecords(
  db: DatabaseClient,
  options: RetentionPruneOptions = {}
): Promise<RetentionPruneResult> {
  const startMs = Date.now();
  const enabled = options.enabled ?? env.RETENTION_PRUNING_ENABLED;
  const outboxRetentionDays = clampFiniteInt(
    options.outboxRetentionDays,
    env.OUTBOX_RETENTION_DAYS,
    1,
    3650
  );
  const idempotencyRetentionDays = clampFiniteInt(
    options.idempotencyRetentionDays,
    env.IDEMPOTENCY_RETENTION_DAYS,
    1,
    365
  );
  const idempotencyGraceMinutes = clampFiniteInt(
    options.idempotencyGraceMinutes,
    DEFAULT_IDEMPOTENCY_GRACE_MINUTES,
    0,
    1440
  );
  const batchSize = clampFiniteInt(options.batchSize, env.RETENTION_PRUNE_BATCH_SIZE, 1, 5000);
  const maxBatches = clampFiniteInt(options.maxBatchesPerRun, DEFAULT_MAX_BATCHES_PER_RUN, 1, 10);

  if (!enabled) {
    return {
      ran: false,
      skippedDisabled: true,
      skippedLockHeld: false,
      outboxRowsDeleted: 0,
      idempotencyRowsDeleted: 0,
      batchesProcessed: 0,
      moreEligibleRowsMayExist: false,
      durationMs: Date.now() - startMs,
      outboxRetentionDays,
      idempotencyRetentionDays,
      idempotencyGraceMinutes,
      batchSize,
    };
  }

  const now = options.now ?? new Date();
  const outboxCutoffIso = new Date(now.getTime() - outboxRetentionDays * 86_400_000).toISOString();
  const idempotencyCutoffIso = new Date(
    now.getTime() - idempotencyRetentionDays * 86_400_000
  ).toISOString();
  const graceCutoffIso = new Date(now.getTime() - idempotencyGraceMinutes * 60_000).toISOString();

  const run = async (client: DatabaseClient): Promise<RetentionPruneResult> => {
    if (client.engine === 'postgres') {
      const lockRes = await client.query<{ locked: boolean }>(
        `SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked`,
        [RETENTION_PRUNER_LOCK_KEY]
      );
      if (!lockRes.rows[0]?.locked) {
        prunerState.totalLockSkips += 1;
        return {
          ran: false,
          skippedDisabled: false,
          skippedLockHeld: true,
          outboxRowsDeleted: 0,
          idempotencyRowsDeleted: 0,
          batchesProcessed: 0,
          moreEligibleRowsMayExist: false,
          durationMs: Date.now() - startMs,
          outboxRetentionDays,
          idempotencyRetentionDays,
          idempotencyGraceMinutes,
          batchSize,
        };
      }
    }

    let outboxRowsDeleted = 0;
    let idempotencyRowsDeleted = 0;
    let batchesProcessed = 0;
    let moreEligibleRowsMayExist = false;

    for (let i = 0; i < maxBatches; i++) {
      const outboxRes = await client.query<{ id: string }>(
        `DELETE FROM domain_outbox_events
         WHERE id IN (
           SELECT id
           FROM domain_outbox_events
           WHERE published_at IS NOT NULL
             AND published_at < $1::timestamptz
           ORDER BY id ASC
           LIMIT $2
         )
         RETURNING id::text`,
        [outboxCutoffIso, batchSize]
      );

      const idemRes = await client.query<{ id: string }>(
        `DELETE FROM event_idempotency_records
         WHERE id IN (
           SELECT id
           FROM event_idempotency_records
           WHERE (expires_at IS NOT NULL AND expires_at < $1::timestamptz)
              OR (expires_at IS NULL AND first_received_at < $2::timestamptz)
           ORDER BY id ASC
           LIMIT $3
         )
         RETURNING id::text`,
        [graceCutoffIso, idempotencyCutoffIso, batchSize]
      );

      batchesProcessed += 1;
      outboxRowsDeleted += outboxRes.rows.length;
      idempotencyRowsDeleted += idemRes.rows.length;

      const batchFull = outboxRes.rows.length === batchSize || idemRes.rows.length === batchSize;
      if (!batchFull) {
        moreEligibleRowsMayExist = false;
        break;
      }
      if (i === maxBatches - 1) {
        moreEligibleRowsMayExist = true;
      }
    }

    // Best-effort bounded cleanup of aged C3 browser processing acknowledgements.
    // Never fails the primary outbox/idempotency prune if migration 0033 is not yet applied.
    try {
      await pruneExpiredBrowserAcks(client, { now, batchSize });
    } catch {
      // Pre-migration 0033 or transient error — logged silently without aborting retention.
    }

    const durationMs = Math.max(0, Date.now() - startMs);
    prunerState.totalRuns += 1;
    prunerState.totalBatchesProcessed += batchesProcessed;
    prunerState.totalOutboxDeleted += outboxRowsDeleted;
    prunerState.totalIdempotencyDeleted += idempotencyRowsDeleted;
    prunerState.lastDurationMs = durationMs;
    prunerState.lastSuccessfulRunAt = new Date().toISOString();

    if (outboxRowsDeleted > 0 || idempotencyRowsDeleted > 0) {
      logger.info(
        {
          outboxRowsDeleted,
          idempotencyRowsDeleted,
          batchesProcessed,
          moreEligibleRowsMayExist,
          durationMs,
          outboxRetentionDays,
          idempotencyRetentionDays,
          idempotencyGraceMinutes,
          batchSize,
        },
        'Retention pruner removed expired published outbox and idempotency rows'
      );
    }

    return {
      ran: true,
      skippedDisabled: false,
      skippedLockHeld: false,
      outboxRowsDeleted,
      idempotencyRowsDeleted,
      batchesProcessed,
      moreEligibleRowsMayExist,
      durationMs,
      outboxRetentionDays,
      idempotencyRetentionDays,
      idempotencyGraceMinutes,
      batchSize,
    };
  };

  try {
    return db.engine === 'postgres' ? await db.withTransaction(run) : await run(db);
  } catch (err) {
    const durationMs = Math.max(0, Date.now() - startMs);
    const failureCategory = classifyFailure(err);
    const msg = (err instanceof Error ? err.message : 'Retention prune failed').slice(0, 200);
    prunerState.totalErrors += 1;
    prunerState.lastDurationMs = durationMs;
    prunerState.lastFailedRunAt = new Date().toISOString();
    prunerState.lastFailureCategory = failureCategory;
    logger.warn({ err: msg, failureCategory, durationMs }, 'Retention pruner cycle failed safely');
    return {
      ran: false,
      skippedDisabled: false,
      skippedLockHeld: false,
      outboxRowsDeleted: 0,
      idempotencyRowsDeleted: 0,
      batchesProcessed: 0,
      moreEligibleRowsMayExist: false,
      durationMs,
      outboxRetentionDays,
      idempotencyRetentionDays,
      idempotencyGraceMinutes,
      batchSize,
      error: msg,
      failureCategory,
    };
  }
}
