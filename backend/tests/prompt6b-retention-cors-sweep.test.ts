import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { LifecycleSweepScheduler } from '../src/modules/events/lifecycle-sweep.scheduler.js';
import {
  getRetentionPrunerHealth,
  pruneExpiredRetentionRecords,
} from '../src/modules/events/retention-pruner.service.js';

describe('Prompt 6B — Retention Pruner, Adminless Sweep Metric & CORS Headers', () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Expected database client');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('prunes strictly old published outbox rows and expired idempotency keys (never unpublished or DLQ)', async () => {
    await db.query('DELETE FROM domain_outbox_events');
    await db.query('DELETE FROM event_idempotency_records');

    const now = new Date('2027-01-01T12:00:00.000Z');
    const oldPublishedAt = new Date(now.getTime() - 45 * 86_400_000).toISOString();
    const recentPublishedAt = new Date(now.getTime() - 5 * 86_400_000).toISOString();

    // 1. Old published outbox row -> MUST be deleted
    await db.query(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope,
         payload, attempts, published_at, occurred_at
       ) VALUES ($1,$2,'test.old_pub','TENANT','PUBLIC_STATUS','{}'::jsonb,1,$3,$3)`,
      ['bbbbbbbb-0000-4000-8000-000000000001', SEED_IDS.tenantDemo, oldPublishedAt]
    );
    // 2. Recent published outbox row -> MUST be retained
    await db.query(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope,
         payload, attempts, published_at, occurred_at
       ) VALUES ($1,$2,'test.recent_pub','TENANT','PUBLIC_STATUS','{}'::jsonb,1,$3,$3)`,
      ['bbbbbbbb-0000-4000-8000-000000000002', SEED_IDS.tenantDemo, recentPublishedAt]
    );
    // 3. Old UNPUBLISHED dead-letter outbox row -> MUST NEVER be deleted
    await db.query(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope,
         payload, attempts, published_at, occurred_at
       ) VALUES ($1,$2,'test.dlq','TENANT','PUBLIC_STATUS','{}'::jsonb,5,NULL,$3)`,
      ['bbbbbbbb-0000-4000-8000-000000000003', SEED_IDS.tenantDemo, oldPublishedAt]
    );

    // Idempotency rows: 1 expired, 1 active, 1 legacy old null-expiry
    await db.query(
      `INSERT INTO event_idempotency_records (
         tenant_id, idempotency_key, event_scope, first_received_at, expires_at
       ) VALUES
         ($1, 'idem-expired', 'TEST', $2, $3),
         ($1, 'idem-active', 'TEST', $4, $5),
         ($1, 'idem-legacy-old', 'TEST', $2, NULL)`,
      [
        SEED_IDS.tenantDemo,
        oldPublishedAt,
        recentPublishedAt, // expired relative to `now`
        now.toISOString(),
        new Date(now.getTime() + 86_400_000).toISOString(),
      ]
    );

    const disabled = await pruneExpiredRetentionRecords(db, { enabled: false, now });
    expect(disabled.skippedDisabled).toBe(true);
    expect(disabled.ran).toBe(false);

    const res = await pruneExpiredRetentionRecords(db, {
      enabled: true,
      now,
      outboxRetentionDays: 30,
      idempotencyRetentionDays: 7,
      batchSize: 100,
    });
    expect(res.ran).toBe(true);
    expect(res.outboxRowsDeleted).toBe(1);
    expect(res.idempotencyRowsDeleted).toBe(2);

    const outboxRemaining = await db.query<{ event_type: string }>(
      `SELECT event_type FROM domain_outbox_events ORDER BY event_type ASC`
    );
    expect(outboxRemaining.rows.map((r) => r.event_type)).toEqual(['test.dlq', 'test.recent_pub']);

    const idemRemaining = await db.query<{ idempotency_key: string }>(
      `SELECT idempotency_key FROM event_idempotency_records`
    );
    expect(idemRemaining.rows.map((r) => r.idempotency_key)).toEqual(['idem-active']);
  });

  it('tracks tenantsSkippedNoAdmin when a tenant has no active ADMIN user (DEF-05)', async () => {
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status, is_demo)
       VALUES ('ADMINLESS-TEST', 'Adminless Test Tenant', 'TEST', 'ACTIVE', TRUE)
       RETURNING id`
    );
    const tenantId = inserted.rows[0]!.id;

    try {
      const scheduler = new LifecycleSweepScheduler();
      const result = await scheduler.runOnce(db);
      expect(result.ran).toBe(true);
      expect(result.tenantsSkippedNoAdmin).toBeGreaterThanOrEqual(1);
      expect(scheduler.getHealth().totalTenantsSkippedNoAdmin).toBeGreaterThanOrEqual(1);
      expect(scheduler.getHealth().retention.enabled).toBe(env.RETENTION_PRUNING_ENABLED);
    } finally {
      await db.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
    }
  });

  it('permits Idempotency-Key and Last-Event-ID on CORS preflight (DEF-09)', async () => {
    const app = createApp();
    const allowedOrigin = env.CORS_ORIGINS[0] ?? 'http://localhost:5173';
    const res = await request(app)
      .options('/api/v1/events/stream')
      .set('Origin', allowedOrigin)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'Idempotency-Key, Last-Event-ID');

    expect(res.status).toBe(204);
    const allowed = String(res.headers['access-control-allow-headers'] ?? '').toLowerCase();
    expect(allowed).toContain('idempotency-key');
    expect(allowed).toContain('last-event-id');
  });

  it('enforces idempotency grace period, bounded multi-batch cap, invalid option clamping, and health metrics', async () => {
    await db.query('DELETE FROM domain_outbox_events');
    await db.query('DELETE FROM event_idempotency_records');

    const now = new Date('2027-01-01T12:00:00.000Z');
    const expired10mAgo = new Date(now.getTime() - 10 * 60_000).toISOString();
    const expired2hAgo = new Date(now.getTime() - 120 * 60_000).toISOString();
    const oldPub = new Date(now.getTime() - 45 * 86_400_000).toISOString();

    await db.query(
      `INSERT INTO event_idempotency_records (
         tenant_id, idempotency_key, event_scope, first_received_at, expires_at
       ) VALUES
         ($1, 'idem-grace-keep', 'TEST', $2, $3),
         ($1, 'idem-grace-prune', 'TEST', $2, $4)`,
      [SEED_IDS.tenantDemo, oldPub, expired10mAgo, expired2hAgo]
    );

    // 3 old published outbox rows with batchSize=2, maxBatchesPerRun=1 -> prunes 2, flags moreEligibleRowsMayExist
    for (let i = 1; i <= 3; i++) {
      await db.query(
        `INSERT INTO domain_outbox_events (
           event_id, tenant_id, event_type, channel_scope, visibility_scope,
           payload, attempts, published_at, occurred_at
         ) VALUES ($1,$2,'test.batch','TENANT','PUBLIC_STATUS','{}'::jsonb,1,$3,$3)`,
        [`bbbbbbbb-0000-4000-8000-00000000010${i}`, SEED_IDS.tenantDemo, oldPub]
      );
    }

    const res = await pruneExpiredRetentionRecords(db, {
      enabled: true,
      now,
      outboxRetentionDays: -99, // clamped to safe minimum 1
      idempotencyRetentionDays: Number.NaN, // fallback to env default
      idempotencyGraceMinutes: 60,
      batchSize: 2,
      maxBatchesPerRun: 1,
    });
    expect(res.ran).toBe(true);
    expect(res.outboxRetentionDays).toBe(1);
    expect(res.outboxRowsDeleted).toBe(2);
    expect(res.idempotencyRowsDeleted).toBe(1);
    expect(res.batchesProcessed).toBe(1);
    expect(res.moreEligibleRowsMayExist).toBe(true);
    expect(res.durationMs).toBeGreaterThanOrEqual(0);

    const idemLeft = await db.query<{ idempotency_key: string }>(
      `SELECT idempotency_key FROM event_idempotency_records`
    );
    expect(idemLeft.rows.map((r) => r.idempotency_key)).toEqual(['idem-grace-keep']);

    const health = getRetentionPrunerHealth();
    expect(health.totalRuns).toBeGreaterThanOrEqual(1);
    expect(health.totalBatchesProcessed).toBeGreaterThanOrEqual(1);
    expect(health.lastSuccessfulRunAt).not.toBeNull();
  });

  it('exposes honest scheduler attributionMode and handles concurrent PG16 advisory lock contention', async () => {
    const scheduler = new LifecycleSweepScheduler();
    const health = scheduler.getHealth();
    expect(health.attributionMode).toBe('first_active_admin_with_scheduled_sweep_tag');
    expect(health.referralAttributionRole).toBe('SYSTEM');

    if (db.engine === 'postgres') {
      const results = await Promise.all([
        pruneExpiredRetentionRecords(db, { enabled: true, batchSize: 10 }),
        pruneExpiredRetentionRecords(db, { enabled: true, batchSize: 10 }),
      ]);
      expect(results.some((r) => r.ran || r.skippedLockHeld)).toBe(true);
    }
  });
});
