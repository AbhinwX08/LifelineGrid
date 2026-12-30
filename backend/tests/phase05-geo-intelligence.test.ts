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
import {
  classifyLocationFreshness,
  computeStraightLineDistanceMeters,
  DEFAULT_LOCATION_STALE_SECONDS,
  isValidCoordinatePair,
} from '../src/modules/allocation/geo-utils.js';
import {
  estimateTravelFeasibility,
  haversineDistanceMeters,
} from '../src/modules/allocation/travel-estimation.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { cookies: getCookies(res), csrf: String(res.body.data?.csrfToken ?? '') };
}

describe('Phase 05 — Geographic Intelligence, Freshness, Quality Summary & Fallback Safety', () => {
  const app = createApp();
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('validates coordinate pairs strictly and rejects NaN, Infinity, out-of-range, missing, and (0,0)', () => {
    expect(isValidCoordinatePair(30.7333, 76.7794)).toBe(true);
    expect(isValidCoordinatePair(null, 76.7794)).toBe(false);
    expect(isValidCoordinatePair(30.7333, undefined)).toBe(false);
    expect(isValidCoordinatePair(Number.NaN, 76.7794)).toBe(false);
    expect(isValidCoordinatePair(30.7333, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidCoordinatePair(91, 76.7794)).toBe(false);
    expect(isValidCoordinatePair(30.7333, -181)).toBe(false);
    expect(isValidCoordinatePair(0, 0)).toBe(false);
  });

  it('computes accurate Haversine distances, handles antipodal clamping, and falls back safely on invalid coords', async () => {
    // Chandigarh Sector 17 -> Panchkula Sector 5 (~7-9 km straight line)
    const dist = haversineDistanceMeters(30.7415, 76.7827, 30.6942, 76.8606);
    expect(dist).toBeGreaterThan(8_000);
    expect(dist).toBeLessThan(10_500);

    // Antipodal points never return NaN
    const anti = haversineDistanceMeters(0, 0, 0, 180);
    expect(Number.isFinite(anti)).toBe(true);
    expect(anti).toBeGreaterThan(20_000_000);

    // Invalid coordinates yield honest UNAVAILABLE estimate (never NaN or fake ETA)
    const badEst = estimateTravelFeasibility(999, 76.78, 30.74, 76.78);
    expect(badEst.distanceMeters).toBeNull();
    expect(badEst.etaSource).toBe('UNAVAILABLE');
    expect(badEst.distanceBasis).toBe('LOCATION_UNAVAILABLE');

    const nullIsland = estimateTravelFeasibility(0, 0, 30.74, 76.78);
    expect(nullIsland.etaSource).toBe('UNAVAILABLE');

    // PGlite uses HAVERSINE_FALLBACK cleanly
    const pgliteDist = await computeStraightLineDistanceMeters(db, 30.7415, 76.7827, 30.6942, 76.8606);
    expect(pgliteDist.method).toBe('HAVERSINE_FALLBACK');
    expect(pgliteDist.distanceMeters).toBe(dist);
  });

  it('classifies location freshness accurately (CURRENT, STALE, MISSING, INVALID)', () => {
    const nowMs = Date.now();
    expect(
      classifyLocationFreshness(30.74, 76.78, new Date(nowMs - 60_000).toISOString(), { nowMs }).freshness
    ).toBe('CURRENT');
    expect(
      classifyLocationFreshness(
        30.74,
        76.78,
        new Date(nowMs - (DEFAULT_LOCATION_STALE_SECONDS + 10) * 1000).toISOString(),
        { nowMs }
      ).freshness
    ).toBe('STALE');
    expect(classifyLocationFreshness(30.74, 76.78, null, { nowMs }).freshness).toBe('STALE');
    expect(classifyLocationFreshness(null, null, new Date(nowMs).toISOString(), { nowMs }).freshness).toBe(
      'MISSING'
    );
    expect(classifyLocationFreshness(0, 0, new Date(nowMs).toISOString(), { nowMs }).freshness).toBe(
      'INVALID'
    );
  });

  it('enriches /api/v1/tracking/ambulances with freshness metadata and enforces RBAC on /quality-summary', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    // Patient denied tracking routes (403)
    expect(
      (await request(app).get('/api/v1/tracking/quality-summary').set('Cookie', patient.cookies)).status
    ).toBe(403);

    const ambRes = await request(app)
      .get('/api/v1/tracking/ambulances')
      .set('Cookie', disp.cookies);
    expect(ambRes.status).toBe(200);
    expect(ambRes.body.data.locationProvenance).toBe('SIMULATION');
    expect(ambRes.body.data.ambulances.length).toBeGreaterThan(0);
    expect(['CURRENT', 'STALE', 'MISSING', 'INVALID']).toContain(
      ambRes.body.data.ambulances[0].locationFreshness
    );

    const qualRes = await request(app)
      .get('/api/v1/tracking/quality-summary')
      .set('Cookie', disp.cookies);
    expect(qualRes.status).toBe(200);
    expect(qualRes.body.data.legacyCapacityActive).toBe(true);
    expect(qualRes.body.data.ambulances.total).toBe(ambRes.body.data.ambulances.length);
    expect(qualRes.body.data.hospitals.total).toBeGreaterThan(0);
  });

  it('keeps legacy hospital recommendations working when hospital_bed_ledger is empty', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const ledgerCount = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM hospital_bed_ledger WHERE tenant_id = $1`,
      [SEED_IDS.tenantDemo]
    );
    expect(Number(ledgerCount.rows[0]?.cnt ?? '0')).toBe(0);

    const recRes = await request(app)
      .get(`/api/v1/missions/${SEED_IDS.mission1}/hospitals/recommendations`)
      .set('Cookie', disp.cookies);
    expect(recRes.status).toBe(200);
    // Empty bed ledger must NEVER block or empty legacy hospital recommendations!
    const hospitals =
      recRes.body.data.recommendations ??
      recRes.body.data.hospitals ??
      recRes.body.data.candidates ??
      [];
    expect(Array.isArray(hospitals)).toBe(true);
    expect(hospitals.length).toBeGreaterThan(0);
  });
});
