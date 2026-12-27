import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  createOsrmRoutingProvider,
  detectRouteDeviation,
  rankRouteOptions,
  simulatedFallbackRoutingProvider,
} from '../src/modules/allocation/routing-provider.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] ?? 'LifelineDemo!2026';

async function login(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  const csrf = String(res.body.data?.csrfToken ?? '');
  return { agent, csrf };
}

describe('Prompt 9 — Route Intelligence, Alternatives, Deviation & Traffic Coordination', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    expect(db).toBeTruthy();
    await runMigrations(db!);
    await runSeeds(db!);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('handles provider fallback, invalid coordinates, multi-route ranking, timeout, and deviation guards', async () => {
    // 1. Invalid coordinates -> UNAVAILABLE (never fabricates ETA)
    const bad = await simulatedFallbackRoutingProvider.calculate({
      originLat: 999,
      originLng: 77.6,
      destLat: 12.98,
      destLng: 77.64,
    });
    expect(bad.routeStatus).toBe('UNAVAILABLE');
    expect(bad.etaClassification).toBe('UNAVAILABLE');
    expect(bad.distanceMeters).toBeNull();
    expect(bad.alternatives).toEqual([]);

    // 2. Valid fallback -> explicit FALLBACK + NO_TRAFFIC_DATA + zero fabricated alternatives
    const fb = await simulatedFallbackRoutingProvider.calculate({
      originLat: 12.97,
      originLng: 77.59,
      destLat: 12.99,
      destLng: 77.63,
      transportMode: 'emergency_advisory',
    });
    expect(fb.routeStatus).toBe('FALLBACK');
    expect(fb.trafficStatus).toBe('NO_TRAFFIC_DATA');
    expect(fb.alternatives).toEqual([]);
    expect(fb.isSimulated).toBe(true);
    expect(fb.warnings.some((w) => w.includes('Straight-line'))).toBe(true);

    // 3. Multi-route OSRM response -> preserves alternatives & ranks by feasibility/duration
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          code: 'Ok',
          routes: [
            {
              distance: 5200,
              duration: 780,
              geometry: { type: 'LineString', coordinates: [[77.59, 12.97], [77.63, 12.99]] },
            },
            {
              distance: 6100,
              duration: 600,
              geometry: { type: 'LineString', coordinates: [[77.59, 12.97], [77.61, 12.98], [77.63, 12.99]] },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const osrm = createOsrmRoutingProvider('https://mock-osrm.invalid', mockFetch);
    const roadRes = await osrm.calculate({
      originLat: 12.9711,
      originLng: 77.5911,
      destLat: 12.9911,
      destLng: 77.6311,
      alternatives: true,
    });
    expect(roadRes.routeStatus).toBe('CALCULATED');
    expect(roadRes.distanceBasis).toBe('ROAD_NETWORK_OSRM');
    expect(roadRes.trafficStatus).toBe('NO_TRAFFIC_DATA');
    expect(roadRes.durationSeconds).toBe(600); // faster route chosen even though longer!
    expect(roadRes.alternatives.length).toBe(1);

    // 4. Provider outage / malformed response -> explicit fallback
    const failFetch: typeof fetch = async () => new Response('rate limited', { status: 429 });
    const osrmFail = createOsrmRoutingProvider('https://mock-fail.invalid', failFetch);
    const failRes = await osrmFail.calculate({
      originLat: 12.95,
      originLng: 77.55,
      destLat: 12.96,
      destLng: 77.56,
    });
    expect(failRes.routeStatus).toBe('FALLBACK');
    expect(failRes.warnings.some((w) => w.includes('429'))).toBe(true);

    // 5. Ranking favors feasible + faster route over shorter constrained route
    const ranked = rankRouteOptions([
      {
        routeId: 'r-short-constrained',
        label: 'Short constrained',
        geometry: null,
        distanceMeters: 2000,
        durationSeconds: 300,
        etaMinSeconds: 270,
        etaMaxSeconds: 360,
        providerName: 'MOCK',
        calculatedAt: new Date().toISOString(),
        trafficStatus: 'NO_TRAFFIC_DATA',
        isSimulated: true,
        distanceBasis: 'STRAIGHT_LINE_SIMULATED',
        feasibility: 'CONSTRAINED',
        restrictions: ['Bridge weight limit'],
        warnings: [],
        isRecommended: false,
        selectionReason: '',
      },
      {
        routeId: 'r-feasible',
        label: 'Feasible',
        geometry: null,
        distanceMeters: 3000,
        durationSeconds: 420,
        etaMinSeconds: 380,
        etaMaxSeconds: 500,
        providerName: 'MOCK',
        calculatedAt: new Date().toISOString(),
        trafficStatus: 'NO_TRAFFIC_DATA',
        isSimulated: true,
        distanceBasis: 'STRAIGHT_LINE_SIMULATED',
        feasibility: 'FEASIBLE',
        restrictions: [],
        warnings: [],
        isRecommended: false,
        selectionReason: '',
      },
    ]);
    expect(ranked[0]?.routeId).toBe('r-feasible');
    expect(ranked[0]?.isRecommended).toBe(true);

    // 6. Deviation detection guards stale GPS & noisy GPS
    const line = {
      type: 'LineString' as const,
      coordinates: [
        [77.59, 12.97],
        [77.63, 12.97],
      ] as Array<[number, number]>,
    };
    const nowMs = Date.now();
    expect(
      detectRouteDeviation({
        latitude: 13.05,
        longitude: 77.6,
        recordedAt: new Date(nowMs - 600_000).toISOString(),
        geometry: line,
        nowMs,
      }).status
    ).toBe('GPS_STALE');
    expect(
      detectRouteDeviation({
        latitude: 13.05,
        longitude: 77.6,
        recordedAt: new Date(nowMs - 10_000).toISOString(),
        accuracyMeters: 250,
        geometry: line,
        nowMs,
      }).status
    ).toBe('GPS_LOW_ACCURACY');
    expect(
      detectRouteDeviation({
        latitude: 12.99,
        longitude: 77.61,
        recordedAt: new Date(nowMs - 10_000).toISOString(),
        accuracyMeters: 15,
        geometry: line,
        thresholdMeters: 500,
        nowMs,
      }).status
    ).toBe('DEVIATED');
  });

  it('persists versioned mission routes, patient-safe projection, traffic assistance workflow, and RBAC', async () => {
    const dispatcher = await login(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await login(app, 'patient.kiran@demo.lifeline.test');

    // Calculate route v1 (or next version if already seeded)
    const calc1 = await dispatcher.agent
      .post(`/api/v1/routing/missions/${SEED_IDS.mission2}/route/calculate`)
      .set('x-csrf-token', dispatcher.csrf)
      .send({ changeReason: 'Prompt 9 test route calculation' });
    expect(calc1.status).toBe(200);
    expect(calc1.body.data.leg1.trafficStatus).toBe('NO_TRAFFIC_DATA');
    const vNum = calc1.body.data.versionNumber;

    // Recalculate -> bumps version without overwriting history
    const calc2 = await dispatcher.agent
      .post(`/api/v1/routing/missions/${SEED_IDS.mission2}/route/calculate`)
      .set('x-csrf-token', dispatcher.csrf)
      .send({ changeReason: 'Prompt 9 test reroute check' });
    expect(calc2.status).toBe(200);
    expect(calc2.body.data.versionNumber).toBe(vNum + 1);
    expect(calc2.body.data.isReroute).toBe(true);

    // Fetch full dispatcher view
    const view = await dispatcher.agent.get(`/api/v1/routing/missions/${SEED_IDS.mission2}/route`);
    expect(view.status).toBe(200);
    expect(view.body.data.routePlan.versionCount).toBeGreaterThanOrEqual(2);
    expect(view.body.data.traffic.providerMode).toBeDefined();

    // Patient cannot trigger route calculation or traffic assistance
    const patCalc = await patient.agent
      .post(`/api/v1/routing/missions/${SEED_IDS.mission2}/route/calculate`)
      .set('x-csrf-token', patient.csrf)
      .send({});
    expect(patCalc.status).toBe(403);

    // Controlled manual traffic assistance workflow (no signal control / no fake authority)
    const tReq = await dispatcher.agent
      .post(`/api/v1/routing/missions/${SEED_IDS.mission2}/traffic-assistance`)
      .set('x-csrf-token', dispatcher.csrf)
      .send({
        intendedRecipientAuthority: 'Tricity Demo Traffic Desk',
        corridorSummary: 'East Corridor -> Riverview',
        reason: 'Manual coordination log for critical transport prototype test.',
        communicationMethod: 'PHONE_LOG',
      });
    expect(tReq.status).toBe(201);
    expect(tReq.body.data.externalIntegrationStatus).toBe('MANUAL_COORDINATION_ONLY');
    const reqId = tReq.body.data.id;

    const tResp = await dispatcher.agent
      .post(`/api/v1/routing/traffic-assistance/${reqId}/responses`)
      .set('x-csrf-token', dispatcher.csrf)
      .send({
        respondingAuthority: 'Tricity Demo Traffic Desk',
        responseState: 'ACKNOWLEDGED',
        reason: 'Logged receipt of manual coordination note.',
      });
    expect(tResp.status).toBe(201);
    expect(tResp.body.data.approvalState).toBe('ACKNOWLEDGED');
    expect(tResp.body.data.externalIntegrationStatus).toBe('MANUAL_COORDINATION_ONLY');

    // Patient blocked from creating traffic assistance requests
    const patTraffic = await patient.agent
      .post(`/api/v1/routing/missions/${SEED_IDS.mission2}/traffic-assistance`)
      .set('x-csrf-token', patient.csrf)
      .send({
        intendedRecipientAuthority: 'Desk',
        corridorSummary: 'Corridor',
        reason: 'Unauthorized attempt.',
      });
    expect(patTraffic.status).toBe(403);
  });
});
