import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError } from '../errors/app-error.js';

export const DEFAULT_IDEMPOTENCY_TTL_HOURS = 24;

function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`;
}

/**
 * Computes a deterministic SHA-256 hex digest of the logical request payload.
 * Never stores raw patient or clinical content inside idempotency metadata.
 */
export function computeRequestFingerprint(payload: unknown): string {
  return crypto.createHash('sha256').update(stableSerialize(payload)).digest('hex');
}

/**
 * Transaction-scoped advisory lock on PostgreSQL so two concurrent first-time requests
 * sharing (tenantId, idempotencyKey) serialize safely: the second waits for the first
 * to commit, then reads the committed idempotency record instead of hitting a 23505 race.
 */
export async function acquireIdempotencyLock(
  tx: DatabaseClient,
  tenantId: string,
  idempotencyKey: string
): Promise<void> {
  if (tx.engine !== 'postgres') return;
  const lockKey = `${tenantId}:${idempotencyKey}`;
  await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [lockKey]);
}

export interface IdempotencyLookupResult {
  hit: boolean;
  resultEntityType: string | null;
  resultEntityId: string | null;
}

export async function lookupIdempotencyRecord(
  client: DatabaseClient,
  params: {
    tenantId: string;
    key: string;
    expectedScope: string;
    actorUserId: string | null;
    requestHash: string;
  }
): Promise<IdempotencyLookupResult> {
  const res = await client.query<{
    event_scope: string;
    actor_user_id: string | null;
    request_hash: string | null;
    result_entity_type: string | null;
    result_entity_id: string | null;
    expires_at: string | Date | null;
  }>(
    `SELECT event_scope, actor_user_id, request_hash, result_entity_type, result_entity_id, expires_at
     FROM event_idempotency_records
     WHERE tenant_id = $1 AND idempotency_key = $2
     LIMIT 1`,
    [params.tenantId, params.key]
  );

  const row = res.rows[0];
  if (!row) {
    return { hit: false, resultEntityType: null, resultEntityId: null };
  }

  // Cross-scope reuse is always a conflict (never silently return a different entity type).
  if (row.event_scope !== params.expectedScope) {
    throw new AppError({
      statusCode: 409,
      code: 'IDEMPOTENCY_KEY_SCOPE_MISMATCH',
      message: 'This idempotency key was already used for a different operation.',
    });
  }

  // Cross-user replay prevention: one user cannot retrieve another user's cached result.
  if (row.actor_user_id && params.actorUserId && row.actor_user_id !== params.actorUserId) {
    throw new AppError({
      statusCode: 403,
      code: 'IDEMPOTENCY_KEY_FORBIDDEN',
      message: 'This idempotency key belongs to a different authenticated user.',
    });
  }

  // Payload mismatch detection: same key + different logical payload MUST conflict.
  if (row.request_hash && row.request_hash !== params.requestHash) {
    throw new AppError({
      statusCode: 409,
      code: 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT',
      message:
        'This idempotency key was already used with a different request payload. Generate a new key for a new operation.',
    });
  }

  if (!row.result_entity_id) {
    return { hit: false, resultEntityType: null, resultEntityId: null };
  }

  return {
    hit: true,
    resultEntityType: row.result_entity_type,
    resultEntityId: row.result_entity_id,
  };
}

export async function recordIdempotencyKey(
  tx: DatabaseClient,
  params: {
    tenantId: string;
    key: string;
    eventScope: string;
    actorUserId: string | null;
    requestHash: string;
    resultEntityType: string;
    resultEntityId: string;
    ttlHours?: number;
  }
): Promise<void> {
  const ttlHours = params.ttlHours ?? DEFAULT_IDEMPOTENCY_TTL_HOURS;
  const expiresAtIso = new Date(Date.now() + ttlHours * 3_600_000).toISOString();
  await tx.query(
    `INSERT INTO event_idempotency_records (
       tenant_id, idempotency_key, event_scope, actor_user_id, request_hash,
       result_entity_type, result_entity_id, expires_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      params.tenantId,
      params.key,
      params.eventScope,
      params.actorUserId,
      params.requestHash,
      params.resultEntityType,
      params.resultEntityId,
      expiresAtIso,
    ]
  );
}
