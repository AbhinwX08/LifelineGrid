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
import { seedTricityDataset } from '../src/db/seed-tricity-dataset.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { MAX_SSE_CONNECTIONS, missionOutboxBus } from '../src/modules/missions/mission.outbox.js';
import { getExternalNotificationProvider } from '../src/modules/notifications/notification-provider.js';
import { getRoutingProvider } from '../src/modules/allocation/routing-provider.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { agent, csrf: res.body.data.csrfToken as string };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

describe('Prompt 12: Operational Resilience, Concurrency, Failure Recovery & Local Load Baseline', () => {
  const app = createApp();
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    await db.withTransaction((tx) => seedTricityDataset(tx));
  });

  afterAll(async () => {
    missionOutboxBus.shutdownAllStreams();
    await closeDatabasePool();
  });

  it('Scenario E: prevents duplicate emergency intake records under identical idempotencyKey', async () => {
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const idemKey = `p12-intake-idem-${Date.now()}`;
    const payload = {
      categoryCode: 'MEDICAL_EMERGENCY',
      source: 'CALL_CENTER',
      idempotencyKey: idemKey,
      location: {
        locationLabel: 'Sector 17 Plaza [DEMO]',
        landmarkDescription: 'Near synthetic fountain landmark',
        latitude: 30.741,
        longitude: 76.782,
        locationConfidence: 'HIGH',
        locationSource: 'SIMULATION',
      },
    };

    const [r1, r2] = await Promise.all([
      dispatcher.agent.post('/api/v1/missions').set('X-CSRF-Token', dispatcher.csrf).send(payload),
      dispatcher.agent.post('/api/v1/missions').set('X-CSRF-Token', dispatcher.csrf).send(payload),
    ]);

    expect([200, 201]).toContain(r1.status);
    expect([200, 201]).toContain(r2.status);
    const id1 = r1.body.data.mission.id;
    const id2 = r2.body.data.mission.id;
    expect(id1).toBe(id2);
  });

  it('Scenario B: rejects concurrent or stale-version hospital referral acceptance atomically', async () => {
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const hosp = await loginAs(app, 'ed.northgate@demo.lifeline.test');

    // Create a fresh synthetic mission to isolate this referral lifecycle test
    const createMission = await dispatcher.agent
      .post('/api/v1/missions')
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'CALL_CENTER',
        location: {
          locationLabel: 'Sector 22 Market [DEMO]',
          landmarkDescription: 'Near synthetic clock tower',
          latitude: 30.733,
          longitude: 76.774,
          locationConfidence: 'HIGH',
          locationSource: 'SIMULATION',
        },
      });
    expect(createMission.status).toBe(201);
    const missionId = createMission.body.data.mission.id as string;

    const createRef = await dispatcher.agent
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospNorthgate,
        requiredCapabilityCode: 'EMERGENCY_ED',
        operationalSummary: 'Prompt 12 concurrent acceptance verification',
        capacityConfirmationState: 'UNCONFIRMED',
      });
    expect(createRef.status).toBe(201);
    const referralId = createRef.body.data.referral.id as string;

    // Two concurrent acceptance attempts targeting the same referral
    const [a1, a2] = await Promise.all([
      hosp.agent
        .post(`/api/v1/referrals/${referralId}/accept`)
        .set('X-CSRF-Token', hosp.csrf)
        .send({ expectedVersion: 1, capacityConfirmationState: 'CONFIRMED_AVAILABLE' }),
      hosp.agent
        .post(`/api/v1/referrals/${referralId}/accept`)
        .set('X-CSRF-Token', hosp.csrf)
        .send({ expectedVersion: 1, capacityConfirmationState: 'CONFIRMED_AVAILABLE' }),
    ]);

    const statuses = [a1.status, a2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Confirm another hospital cannot accept or inspect this referral
    const otherHosp = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const unauthorized = await otherHosp.agent
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('X-CSRF-Token', otherHosp.csrf)
      .send({ expectedVersion: 2 });
    expect([403, 404]).toContain(unauthorized.status);
  });

  it('Scenario A: rejects double-allocation when two dispatchers race on the same ambulance', async () => {
    const d1 = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const d2 = await loginAs(app, 'admin@demo.lifeline.test');

    // Create two fresh missions
    const mk = async (label: string) => {
      const r = await d1.agent
        .post('/api/v1/missions')
        .set('X-CSRF-Token', d1.csrf)
        .send({
          categoryCode: 'MEDICAL_EMERGENCY',
          source: 'CALL_CENTER',
          location: {
            locationLabel: label,
            landmarkDescription: 'Synthetic race test point',
            latitude: 28.6139,
            longitude: 77.209,
            locationConfidence: 'HIGH',
            locationSource: 'SIMULATION',
          },
        });
      expect(r.status).toBe(201);
      return r.body.data.mission.id as string;
    };

    const [m1, m2] = await Promise.all([mk('Race Alpha [DEMO]'), mk('Race Beta [DEMO]')]);

    const [rec1, rec2] = await Promise.all([
      d1.agent.post(`/api/v1/missions/${m1}/recommendations/evaluate`).set('X-CSRF-Token', d1.csrf).send({}),
      d2.agent.post(`/api/v1/missions/${m2}/recommendations/evaluate`).set('X-CSRF-Token', d2.csrf).send({}),
    ]);
    expect(rec1.status).toBe(201);
    expect(rec2.status).toBe(201);

    const elig1 = rec1.body.data.recommendation.candidates.filter((c: { isEligible: boolean }) => c.isEligible);
    const elig2 = rec2.body.data.recommendation.candidates.filter((c: { isEligible: boolean }) => c.isEligible);
    const shared = elig1.find((c1: { ambulanceId: string }) =>
      elig2.some((c2: { ambulanceId: string }) => c2.ambulanceId === c1.ambulanceId)
    );

    // If a shared eligible unit exists, race both accept requests concurrently!
    if (shared) {
      const [acc1, acc2] = await Promise.all([
        d1.agent
          .post(`/api/v1/missions/${m1}/recommendations/${rec1.body.data.recommendation.recommendationId}/accept`)
          .set('X-CSRF-Token', d1.csrf)
          .send({ ambulanceId: shared.ambulanceId, overrideReason: 'Race test A' }),
        d2.agent
          .post(`/api/v1/missions/${m2}/recommendations/${rec2.body.data.recommendation.recommendationId}/accept`)
          .set('X-CSRF-Token', d2.csrf)
          .send({ ambulanceId: shared.ambulanceId, overrideReason: 'Race test B' }),
      ]);

      const codes = [acc1.status, acc2.status].sort();
      expect(codes[0]).toBe(201);
      expect(codes[1]).toBe(409);

      const activeCount = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM ambulance_assignments
         WHERE ambulance_id = $1 AND assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')`,
        [shared.ambulanceId]
      );
      expect(Number(activeCount.rows[0]?.cnt)).toBe(1);
    } else {
      // Honest assertion: when no unit is eligible, engine still returned excluded reasons cleanly
      expect(rec1.body.data.recommendation.hasNoEligibleResource).toBe(true);
    }
  });

  it('guarantees atomic mid-transaction rollback, SSE stream cleanup, and truthful unavailable external providers', async () => {
    const markerCode = `ROLLBACK-TEST-${Date.now()}`;
    await expect(
      db.withTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO ambulance_service_zones (id, tenant_id, zone_code, name, jurisdiction_code, zone_type, min_recommended_active_units)
           VALUES (gen_random_uuid(), $1, $2, 'Should Roll Back', 'IN-DEMO-01', 'URBAN', 1)`,
          [SEED_IDS.tenantDemo, markerCode]
        );
        throw new Error('Simulated mid-transaction database failure');
      })
    ).rejects.toThrow('Simulated mid-transaction database failure');

    const check = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ambulance_service_zones WHERE zone_code = $1`,
      [markerCode]
    );
    expect(Number(check.rows[0]?.cnt)).toBe(0);

    // SSE stream tracking & clean shutdown
    let closedCount = 0;
    const unreg1 = missionOutboxBus.registerStreamCloser(() => { closedCount += 1; });
    missionOutboxBus.registerStreamCloser(() => { closedCount += 1; });
    expect(MAX_SSE_CONNECTIONS).toBe(100);
    expect(missionOutboxBus.getActiveStreamCount()).toBe(2);
    missionOutboxBus.shutdownAllStreams();
    unreg1();
    expect(closedCount).toBe(2);
    expect(missionOutboxBus.getActiveStreamCount()).toBe(0);

    // External provider truthfulness
    const notif = getExternalNotificationProvider();
    expect(notif.isConfigured).toBe(false);
    const notifResult = await notif.send({
      recipientRef: 'demo-ref',
      channel: 'SMS',
      title: 'Test',
      body: 'Test',
      idempotencyKey: `p12-notif-${Date.now()}`,
    });
    expect(notifResult.status).toBe('UNAVAILABLE');
    const routing = getRoutingProvider();
    expect(routing.isVerifiedExternal).toBe(false);
    expect(routing.name).toBe('SIMULATED_HAVERSINE_FALLBACK');
  });

  it('measures local concurrent read baseline (PGlite WASM — NOT production PostgreSQL)', async () => {
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    const targets = [
      () => dispatcher.agent.get('/api/v1/command-centre/overview'),
      () => dispatcher.agent.get('/api/v1/command-centre/map'),
      () => dispatcher.agent.get('/api/v1/coverage/districts'),
      () => admin.agent.get('/api/v1/admin/overview'),
      () => admin.agent.get('/api/v1/admin/analytics/overview'),
    ];

    const durations: number[] = [];
    let failures = 0;

    // 6 rounds × 5 endpoints = 30 concurrent read requests
    const jobs: Promise<void>[] = [];
    for (let i = 0; i < 6; i++) {
      for (const fn of targets) {
        jobs.push(
          (async () => {
            const t0 = performance.now();
            const res = await fn();
            durations.push(Math.round(performance.now() - t0));
            if (res.status !== 200) failures += 1;
          })()
        );
      }
    }
    await Promise.all(jobs);
    durations.sort((a, b) => a - b);

    console.log(
      JSON.stringify({
        p12LocalPgliteLoadBaseline: {
          engine: 'pglite-wasm-in-memory',
          requests: jobs.length,
          failures,
          p50Ms: percentile(durations, 50),
          p95Ms: percentile(durations, 95),
          p99Ms: percentile(durations, 99),
        },
      })
    );

    expect(failures).toBe(0);
    expect(jobs.length).toBe(30);
  });
});
