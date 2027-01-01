import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { DEMO_CM_ID, seedCareMissionOrchestratorScenario } from '../src/db/seed-cm-demo.js';
import { enqueueDomainEvent } from '../src/modules/events/domain-outbox.service.js';
import { pruneExpiredBrowserAcks } from '../src/modules/events/event-ack.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

async function loginAgent(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const csrf = list.find((c) => c.startsWith('lg_csrf='))?.split(';')[0]?.split('=')[1] ?? '';
  return { agent, csrf };
}

describe('Prompt 7A / C3 — Browser Event Processing Acknowledgements & Public Token Lifecycle', () => {
  let db: DatabaseClient;
  let app: ReturnType<typeof createApp>;
  let tenantBId = '';

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Expected test database client');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    app = createApp();

    const tB = await db.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status, is_demo)
       VALUES ($1, 'C3 Isolation Tenant B', 'IN-DEMO-02', 'ACTIVE', TRUE)
       RETURNING id`,
      [`c3-tenant-b-${crypto.randomUUID().slice(0, 6)}`]
    );
    tenantBId = tB.rows[0]!.id;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('enforces auth, CSRF, schema validation, tenant isolation, and recipient authorization on POST /events/acks', async () => {
    const unauth = await request(app).post('/api/v1/events/acks').send({});
    expect(unauth.status).toBe(401);

    const admin = await loginAgent(app, 'admin@demo.lifeline.test');
    const patient = await loginAgent(app, 'patient.kiran@demo.lifeline.test');

    // Missing CSRF rejected
    const noCsrf = await patient.agent.post('/api/v1/events/acks').send({});
    expect(noCsrf.status).toBe(403);

    // Invalid payload rejected
    const bad = await patient.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', patient.csrf)
      .send({ eventId: 'not-a-uuid', consumerId: 'x', status: 'PROCESSED' });
    expect(bad.status).toBe(400);

    // Cross-tenant event returns 404 (never leaks existence)
    const crossTenantEv = await enqueueDomainEvent(db, {
      tenantId: tenantBId,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { secret: 'tenant-b-only' },
      isSimulated: true,
    });
    const crossAck = await admin.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        eventId: crossTenantEv.eventId,
        consumerId: 'tab-admin-01',
        status: 'PROCESSED',
      });
    expect(crossAck.status).toBe(404);

    // User-scoped event owned by admin cannot be acknowledged by patient
    const adminOnlyEv = await enqueueDomainEvent(db, {
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'admin.alert.raised',
      channelScope: 'USER',
      visibilityScope: 'INTERNAL',
      targetUserId: SEED_IDS.userAdmin,
      payload: { note: 'admin only' },
      isSimulated: true,
    });
    const forb = await patient.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', patient.csrf)
      .send({
        eventId: adminOnlyEv.eventId,
        consumerId: 'tab-pat-01',
        status: 'PROCESSED',
      });
    expect(forb.status).toBe(403);
  });

  it('tracks FAILED -> PROCESSED retry, idempotent duplicates, multi-tab isolation, no clinical mutation, and admin health metrics', async () => {
    const admin = await loginAgent(app, 'admin@demo.lifeline.test');
    const disp = await loginAgent(app, 'dispatch.maya@demo.lifeline.test');

    const missionBefore = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [SEED_IDS.mission1]
    );

    const ev = await enqueueDomainEvent(db, {
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      careMissionId: SEED_IDS.mission1,
      payload: { test: true },
      isSimulated: true,
    });

    // Tab 1 fails first
    const failRes = await disp.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventId: ev.eventId,
        consumerId: 'tab-disp-1',
        status: 'FAILED',
        failureCategory: 'HANDLER_ERROR',
      });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.ackState).toBe('FAILED');
    expect(failRes.body.data.clinicalCompletionEquivalence).toBe(false);

    // Tab 1 retries and succeeds
    const okRes = await disp.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventId: ev.eventId,
        consumerId: 'tab-disp-1',
        status: 'PROCESSED',
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.ackState).toBe('PROCESSED');
    expect(okRes.body.data.attemptCount).toBe(2);

    // Duplicate PROCESSED increments duplicateCount idempotently
    const dupRes = await disp.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventId: ev.eventId,
        consumerId: 'tab-disp-1',
        status: 'PROCESSED',
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicate).toBe(true);
    expect(dupRes.body.data.duplicateCount).toBe(1);

    // Late FAILED MUST NOT downgrade PROCESSED
    const lateFail = await disp.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventId: ev.eventId,
        consumerId: 'tab-disp-1',
        status: 'FAILED',
        failureCategory: 'TIMEOUT',
      });
    expect(lateFail.status).toBe(200);
    expect(lateFail.body.data.ackState).toBe('PROCESSED');

    // Tab 2 tracks independently
    const tab2 = await disp.agent
      .post('/api/v1/events/acks')
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventId: ev.eventId,
        consumerId: 'tab-disp-2',
        status: 'FAILED',
        failureCategory: 'HANDLER_ERROR',
      });
    expect(tab2.status).toBe(200);
    expect(tab2.body.data.ackState).toBe('FAILED');

    // Mission clinical lifecycle state MUST remain completely untouched!
    const missionAfter = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [SEED_IDS.mission1]
    );
    expect(missionAfter.rows[0]?.current_state).toBe(missionBefore.rows[0]?.current_state);

    // Admin /events/health exposes truthful C3 metrics
    const healthRes = await admin.agent.get('/api/v1/events/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.outbox.clientProcessingAckSupported).toBe(true);
    expect(healthRes.body.data.browserAcks.dataSourceStatus).toBe('AVAILABLE');
    expect(healthRes.body.data.browserAcks.processedCount).toBeGreaterThanOrEqual(1);
    expect(healthRes.body.data.browserAcks.failedCount).toBeGreaterThanOrEqual(1);
    expect(healthRes.body.data.browserAcks.totalDuplicateDeliveries).toBeGreaterThanOrEqual(1);
    expect(healthRes.body.data.browserAcks.clinicalCompletionEquivalence).toBe(false);
  });

  it('prunes only aged PROCESSED acks and preserves recent FAILED acks', async () => {
    const now = new Date();
    const tenDaysAgo = new Date(now.getTime() - 10 * 86_400_000).toISOString();
    const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000).toISOString();

    const oldProcId = crypto.randomUUID();
    const recentFailId = crypto.randomUUID();

    await db.query(
      `INSERT INTO browser_event_acks (
         tenant_id, event_id, user_id, workspace_type, consumer_id, ack_state,
         attempt_count, duplicate_count, failure_category,
         first_delivered_at, last_processed_at, acknowledged_at
       ) VALUES
         ($1,$2,$3,'ADMIN','tab-prune-1','PROCESSED',1,0,NULL,$4,$4,$4),
         ($1,$5,$3,'ADMIN','tab-prune-2','FAILED',1,0,'HANDLER_ERROR',$6,$6,NULL)`,
      [SEED_IDS.tenantDemo, oldProcId, SEED_IDS.userAdmin, tenDaysAgo, recentFailId, twoDaysAgo]
    );

    const deleted = await pruneExpiredBrowserAcks(db, {
      now,
      processedRetentionDays: 7,
      unresolvedRetentionDays: 30,
      batchSize: 50,
    });
    expect(deleted).toBeGreaterThanOrEqual(1);

    const remaining = await db.query<{ event_id: string }>(
      `SELECT event_id FROM browser_event_acks WHERE event_id = ANY($1::uuid[])`,
      [[oldProcId, recentFailId]]
    );
    expect(remaining.rows.map((r) => r.event_id)).toEqual([recentFailId]);
  });

  it('rotates historical demo public token cleanly, stores hash-only, rejects old/expired/revoked tokens, and exposes no PII', async () => {
    const prevNodeEnv = process.env['NODE_ENV'];
    const prevVitest = process.env['VITEST'];
    const prevToken = process.env['DEMO_CM_PUBLIC_TOKEN'];
    try {
      const token1 = `lg_pub_rot1_${crypto.randomBytes(18).toString('base64url')}`;
      const token2 = `lg_pub_rot2_${crypto.randomBytes(18).toString('base64url')}`;

      process.env['DEMO_CM_PUBLIC_TOKEN'] = token1;
      await seedCareMissionOrchestratorScenario(db);
      expect((await request(app).get(`/api/v1/public/missions/status?token=${encodeURIComponent(token1)}`)).status).toBe(200);

      // Rotate via re-seed with new token: old token MUST be invalidated, exactly 1 active row remains!
      process.env['DEMO_CM_PUBLIC_TOKEN'] = token2;
      await seedCareMissionOrchestratorScenario(db);

      const tokRows = await db.query<{ token_hash: string; revoked_at: string | null }>(
        `SELECT token_hash, revoked_at FROM mission_public_access_tokens WHERE care_mission_id = $1`,
        [DEMO_CM_ID]
      );
      expect(tokRows.rows.length).toBe(1);
      expect(tokRows.rows[0]?.token_hash).not.toContain('lg_pub_');
      expect((await request(app).get(`/api/v1/public/missions/status?token=${encodeURIComponent(token1)}`)).status).toBe(401);

      const okRes = await request(app).get(`/api/v1/public/missions/status?token=${encodeURIComponent(token2)}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.mission.latitude).toBeUndefined();
      expect(okRes.body.data.mission.phone_reference).toBeUndefined();

      // Revoke and verify rejection
      await db.query(
        `UPDATE mission_public_access_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE care_mission_id = $1`,
        [DEMO_CM_ID]
      );
      expect((await request(app).get(`/api/v1/public/missions/status?token=${encodeURIComponent(token2)}`)).status).toBe(401);

      // Un-revoke and expire, verify rejection
      await db.query(
        `UPDATE mission_public_access_tokens SET revoked_at = NULL, expires_at = $2 WHERE care_mission_id = $1`,
        [DEMO_CM_ID, new Date(Date.now() - 60_000).toISOString()]
      );
      expect((await request(app).get(`/api/v1/public/missions/status?token=${encodeURIComponent(token2)}`)).status).toBe(401);
    } finally {
      if (prevNodeEnv === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = prevNodeEnv;
      if (prevVitest === undefined) delete process.env['VITEST'];
      else process.env['VITEST'] = prevVitest;
      if (prevToken === undefined) delete process.env['DEMO_CM_PUBLIC_TOKEN'];
      else process.env['DEMO_CM_PUBLIC_TOKEN'] = prevToken;
    }
  });

  it('exposes server-authoritative /api/v1/auth/demo-mode disabling demo quick-fill in production', async () => {
    const devRes = await request(app).get('/api/v1/auth/demo-mode');
    expect(devRes.status).toBe(200);
    expect(devRes.body.data.passwordAutofillSupported).toBe(false);
    expect(devRes.body.data.password).toBeUndefined();
  });
});
