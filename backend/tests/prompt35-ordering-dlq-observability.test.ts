import crypto from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  computeSafeReplayCursor,
  DomainOutboxRelay,
  enqueueDomainEvent,
  getMissedDomainEvents,
  getOutboxHealthMetrics,
  listDeadLetterDomainEvents,
  MAX_RELAY_ATTEMPTS,
  replayDeadLetterDomainEvent,
  resetOutboxReplayCountersForTest,
} from '../src/modules/events/domain-outbox.service.js';

const RUN_PG = process.env['RUN_PG_CONCURRENCY_TESTS'] === '1';
const DATABASE_URL = process.env['DATABASE_URL'] || '';
const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return {
    cookies: getCookies(res),
    csrf: res.body.data.csrfToken as string,
    userId: res.body.data.user.id as string,
  };
}

describe.skipIf(!RUN_PG || !DATABASE_URL)(
  'Prompt 3.5: Native PostgreSQL 16 MVCC Watermark, Replay Exhaustion, DLQ Audit & Observability',
  () => {
    const app = createApp();
    let db: DatabaseClient;
    let adminAuth: Awaited<ReturnType<typeof loginAs>>;
    let dispAuth: Awaited<ReturnType<typeof loginAs>>;

    const adminRecipient = {
      tenantId: SEED_IDS.tenantDemo,
      userId: SEED_IDS.userAdmin,
      role: 'ADMIN' as const,
      organizationIds: [],
      authorizedMissionIds: new Set<string>(),
    };

    beforeAll(async () => {
      const client = await getDatabaseClient();
      if (!client || client.engine !== 'postgres') {
        throw new Error('Expected live PostgreSQL 16 test database.');
      }
      db = client;
      resetOutboxReplayCountersForTest();
      adminAuth = await loginAs(app, 'admin@demo.lifeline.test');
      dispAuth = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    }, 30_000);

    afterAll(async () => {
      await closeDatabasePool();
    });

    it('1. closes PostgreSQL sequence commit-order skew via MVCC safeCursor (lower ID commits after higher ID)', async () => {
      const cA = new pg.Client({ connectionString: DATABASE_URL });
      const cB = new pg.Client({ connectionString: DATABASE_URL });
      const cOtherInstance = new pg.Client({ connectionString: DATABASE_URL });
      await Promise.all([cA.connect(), cB.connect(), cOtherInstance.connect()]);

      try {
        const before = await computeSafeReplayCursor(db, SEED_IDS.tenantDemo);
        const cur0 = before.safeCursor;

        const evA = crypto.randomUUID();
        const evB = crypto.randomUUID();

        // Transaction A allocates LOWER sequence id, stays OPEN.
        await cA.query('BEGIN');
        const idA = (
          await cA.query<{ id: string }>(
            `INSERT INTO domain_outbox_events (
               event_id, tenant_id, event_type, channel_scope, visibility_scope, payload, is_simulated
             ) VALUES ($1,$2,'mission.event.recorded','TENANT','INTERNAL','{"tag":"A"}'::jsonb,TRUE)
             RETURNING id::text`,
            [evA, SEED_IDS.tenantDemo]
          )
        ).rows[0]!.id;

        // Transaction B allocates HIGHER sequence id, COMMITS FIRST.
        await cB.query('BEGIN');
        const idB = (
          await cB.query<{ id: string }>(
            `INSERT INTO domain_outbox_events (
               event_id, tenant_id, event_type, channel_scope, visibility_scope, payload, is_simulated
             ) VALUES ($1,$2,'mission.event.recorded','TENANT','INTERNAL','{"tag":"B"}'::jsonb,TRUE)
             RETURNING id::text`,
            [evB, SEED_IDS.tenantDemo]
          )
        ).rows[0]!.id;
        await cB.query('COMMIT');

        expect(BigInt(idA) < BigInt(idB)).toBe(true);

        // First replay runs while A is still open -> B returned immediately, safeCursor PINNED at cur0!
        const replay1 = await getMissedDomainEvents(db, adminRecipient, cur0);
        expect(replay1.resyncRequired).toBe(false);
        expect(replay1.events.map((e) => e.eventId)).toContain(evB);
        expect(replay1.events.map((e) => e.eventId)).not.toContain(evA);
        expect(replay1.safeCursor).toBe(cur0); // CRITICAL: does NOT jump to idB!

        // Independent second instance sees the exact same pinned MVCC safeCursor!
        const crossInstanceSnap = await cOtherInstance.query<{ safe_id: string }>(
          `WITH snap AS (SELECT pg_snapshot_xmin(pg_current_snapshot()) AS xmin)
           SELECT COALESCE(MAX(e.id) FILTER (WHERE e.tx_id IS NULL OR e.tx_id < snap.xmin), 0)::text AS safe_id
           FROM domain_outbox_events e, snap
           WHERE e.tenant_id = $1`,
          [SEED_IDS.tenantDemo]
        );
        expect(BigInt(crossInstanceSnap.rows[0]!.safe_id) <= BigInt(cur0)).toBe(true);

        // Now Transaction A commits!
        await cA.query('COMMIT');

        // Reconnect using the pinned safeCursor -> BOTH Event A and Event B returned!
        const replay2 = await getMissedDomainEvents(db, adminRecipient, replay1.safeCursor);
        expect(replay2.resyncRequired).toBe(false);
        const ids2 = replay2.events.map((e) => e.eventId);
        expect(ids2).toContain(evA);
        expect(ids2).toContain(evB);
        expect(BigInt(replay2.safeCursor) >= BigInt(idB)).toBe(true);

        // Simulated client deduplication yields each event exactly ONCE.
        const seen = new Set<string>();
        const applied: string[] = [];
        for (const ev of [...replay1.events, ...replay2.events]) {
          if (seen.has(ev.eventId)) continue;
          seen.add(ev.eventId);
          applied.push(ev.eventId);
        }
        expect(applied.filter((id) => id === evA)).toHaveLength(1);
        expect(applied.filter((id) => id === evB)).toHaveLength(1);

        // eslint-disable-next-line no-console
        console.log(
          JSON.stringify({
            test: 'sequence_commit_order_skew',
            cur0,
            idA,
            idB,
            replay1SafeCursor: replay1.safeCursor,
            replay2SafeCursor: replay2.safeCursor,
            eventARecovered: ids2.includes(evA),
          })
        );
      } finally {
        await Promise.all([cA.end(), cB.end(), cOtherInstance.end()]);
      }
    });

    it('2. detects replay window exhaustion (>200 events, >5 min age, invalid cursor) and exposes resyncRequiredTotal', async () => {
      // Invalid cursor
      const inv = await getMissedDomainEvents(db, adminRecipient, 'bad-cursor');
      expect(inv.resyncRequired).toBe(true);

      // Aged event (> 5 minutes)
      const beforeOld = (await computeSafeReplayCursor(db, SEED_IDS.tenantDemo)).latestSequenceId;
      const agedId = crypto.randomUUID();
      await db.query(
        `INSERT INTO domain_outbox_events (
           event_id, tenant_id, event_type, channel_scope, visibility_scope,
           payload, is_simulated, occurred_at
         ) VALUES ($1,$2,'mission.event.recorded','TENANT','INTERNAL','{"aged":true}'::jsonb,TRUE, CURRENT_TIMESTAMP - INTERVAL '10 minutes')`,
        [agedId, SEED_IDS.tenantDemo]
      );
      const agedReplay = await getMissedDomainEvents(db, adminRecipient, beforeOld);
      expect(agedReplay.resyncRequired).toBe(true);

      // > 200 event burst
      const beforeBurst = (await computeSafeReplayCursor(db, SEED_IDS.tenantDemo)).latestSequenceId;
      await db.withTransaction(async (tx) => {
        for (let i = 0; i < 205; i += 1) {
          await enqueueDomainEvent(tx, {
            eventId: crypto.randomUUID(),
            tenantId: SEED_IDS.tenantDemo,
            eventType: 'mission.event.recorded',
            channelScope: 'TENANT',
            visibilityScope: 'INTERNAL',
            payload: { burstIdx: i },
            isSimulated: true,
          });
        }
      });
      const burstReplay = await getMissedDomainEvents(db, adminRecipient, beforeBurst);
      expect(burstReplay.resyncRequired).toBe(true);

      const metrics = await getOutboxHealthMetrics(db, SEED_IDS.tenantDemo, {
        redisConfigured: true,
        publisherConnected: true,
        subscriberConnected: true,
      });
      expect(metrics.resyncRequiredTotal).toBeGreaterThanOrEqual(3);
      expect(metrics.replayRequestsTotal).toBeGreaterThanOrEqual(3);
    });

    it('3. records DLQ failure metadata, enforces RBAC/tenant scope, audits replay, prevents double replay, and reports truthful overallStatus', async () => {
      // Drain earlier test rows so metrics reflect our controlled DLQ row cleanly
      const drain = new DomainOutboxRelay({ batchSize: 500, publishFn: () => true });
      while ((await drain.flushOnce(db)) > 0) {
        // draining
      }

      const dlqEventId = crypto.randomUUID();
      const enq = await enqueueDomainEvent(db, {
        eventId: dlqEventId,
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'mission.event.recorded',
        channelScope: 'TENANT',
        visibilityScope: 'INTERNAL',
        payload: { dlq: true },
        isSimulated: true,
      });

      const failRelay = new DomainOutboxRelay({
        workerId: 'dlq-test-worker',
        retryBackoffMs: 0,
        publishFn: async () => {
          throw new Error('REDIS_DOWN redis://pw@127.0.0.1:6379');
        },
      });
      for (let i = 0; i < MAX_RELAY_ATTEMPTS; i += 1) {
        await failRelay.flushOnce(db);
      }

      // Non-admin rejected from DLQ inspection (403)
      const dispList = await request(app)
        .get('/api/v1/events/dead-letter')
        .set('Cookie', dispAuth.cookies);
      expect(dispList.status).toBe(403);

      // Authorized admin sees rich sanitized DLQ metadata
      const adminList = await request(app)
        .get('/api/v1/events/dead-letter')
        .set('Cookie', adminAuth.cookies);
      expect(adminList.status).toBe(200);
      const found = (adminList.body.data.events as Array<Record<string, unknown>>).find(
        (e) => e['eventId'] === dlqEventId
      );
      expect(found).toBeDefined();
      expect(found!['attempts']).toBe(MAX_RELAY_ATTEMPTS);
      expect(String(found!['lastError'])).toContain('redis://[redacted]');
      expect(String(found!['lastError'])).not.toContain('pw@');
      expect(found!['firstFailedAt']).not.toBeNull();
      expect(found!['lastFailedAt']).not.toBeNull();
      expect(found!['isClaimed']).toBe(false);
      expect(found!['replayEligible']).toBe(true);

      // Wrong-tenant replay denied
      const wrongTenant = await replayDeadLetterDomainEvent(
        db,
        crypto.randomUUID(),
        enq.sequenceId
      );
      expect(wrongTenant).toBe(false);

      // Truthful health status: DEAD_LETTERED even while Postgres and Redis are connected!
      const healthDlq = await getOutboxHealthMetrics(db, SEED_IDS.tenantDemo, {
        redisConfigured: true,
        publisherConnected: true,
        subscriberConnected: true,
      });
      expect(healthDlq.overallStatus).toBe('DEAD_LETTERED');
      expect(healthDlq.deadLetterCount).toBeGreaterThanOrEqual(1);
      expect(healthDlq.clientProcessingAckSupported).toBe(false);
      expect(healthDlq.externalAlertingSupported).toBe(false);

      // Authorized admin replays via HTTP route -> 200 REQUEUED + audit_events record preserved
      const replayRes = await request(app)
        .post(`/api/v1/events/dead-letter/${enq.sequenceId}/replay`)
        .set('Cookie', adminAuth.cookies)
        .set('X-CSRF-Token', adminAuth.csrf);
      expect(replayRes.status).toBe(200);
      expect(replayRes.body.data.status).toBe('REQUEUED');

      // Duplicate replay click within caller tenant -> 409 EVENT_NOT_ELIGIBLE (Prompt 6A contract; 404 reserved for missing/cross-tenant)
      const replayDup = await request(app)
        .post(`/api/v1/events/dead-letter/${enq.sequenceId}/replay`)
        .set('Cookie', adminAuth.cookies)
        .set('X-CSRF-Token', adminAuth.csrf);
      expect(replayDup.status).toBe(409);
      expect(replayDup.body.error?.code).toBe('EVENT_NOT_ELIGIBLE');

      const auditRes = await db.query<{
        action: string;
        previous_state_ref: { priorAttempts: number; priorError: string };
      }>(
        `SELECT action, previous_state_ref FROM audit_events
         WHERE entity_type = 'domain_outbox_events' AND entity_id = $1 AND action = 'OUTBOX_DLQ_REPLAY_REQUESTED'`,
        [dlqEventId]
      );
      expect(auditRes.rows).toHaveLength(1);
      expect(auditRes.rows[0]!.previous_state_ref.priorAttempts).toBe(MAX_RELAY_ATTEMPTS);
      expect(auditRes.rows[0]!.previous_state_ref.priorError).toContain('redis://[redacted]');

      // Preserves original event_id and first_failed_at / last_failed_at after requeue!
      const dlqRow = await db.query<{ first_failed_at: string | null; last_failed_at: string | null }>(
        `SELECT first_failed_at::text, last_failed_at::text FROM domain_outbox_events WHERE event_id = $1`,
        [dlqEventId]
      );
      expect(dlqRow.rows[0]!.first_failed_at).not.toBeNull();
      expect(dlqRow.rows[0]!.last_failed_at).not.toBeNull();

      // Recovery publish succeeds -> DLQ clears -> overallStatus becomes HEALTHY (or REDIS_UNAVAILABLE if Redis down)
      const okRelay = new DomainOutboxRelay({ batchSize: 50, publishFn: () => true });
      while ((await okRelay.flushOnce(db)) > 0) {
        // drain our DLQ event plus any concurrent test-worker events
      }
      const pubCheck = await db.query<{ published_at: string | null }>(
        `SELECT published_at::text FROM domain_outbox_events WHERE event_id = $1`,
        [dlqEventId]
      );
      expect(pubCheck.rows[0]!.published_at).not.toBeNull();

      const healthDown = await getOutboxHealthMetrics(db, SEED_IDS.tenantDemo, {
        redisConfigured: true,
        publisherConnected: false,
        subscriberConnected: true,
      });
      expect(healthDown.overallStatus).toBe('REDIS_UNAVAILABLE');

      const healthOk = await getOutboxHealthMetrics(db, SEED_IDS.tenantDemo, {
        redisConfigured: true,
        publisherConnected: true,
        subscriberConnected: true,
      });
      expect(healthOk.overallStatus).toBe('HEALTHY');
      expect(healthOk.lastSuccessfulPublishAt).not.toBeNull();

      // Verify /api/v1/events/health returns new observability fields
      const httpHealth = await request(app)
        .get('/api/v1/events/health')
        .set('Cookie', adminAuth.cookies);
      expect(httpHealth.status).toBe(200);
      expect(httpHealth.body.data.outbox.clientProcessingAckSupported).toBe(true);
      expect(httpHealth.body.data.outbox.retryDistribution).toBeDefined();

      // Unused import sanity check
      expect(await listDeadLetterDomainEvents(db, SEED_IDS.tenantDemo)).toHaveLength(0);
    });
  }
);
