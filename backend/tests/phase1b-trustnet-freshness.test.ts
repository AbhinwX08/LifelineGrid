import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { deterministicUuid, HISTORICAL_SIM_CLOCK_ISO, SEED_IDS } from '../src/db/seed-ids.js';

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
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

async function createSmokeMission(
  app: ReturnType<typeof createApp>,
  disp: { cookies: string[]; csrf: string },
  key: string
): Promise<string> {
  const intake = await request(app)
    .post('/api/v1/public/intake')
    .send({
      categoryCode: 'MEDICAL_EMERGENCY',
      location: {
        locationLabel: 'Sector 17 Plaza',
        landmarkDescription: 'Near Central Library',
        locationConfidence: 'LOW',
        locationSource: 'LANDMARK_ONLY',
        isRuralArea: false,
      },
      idempotencyKey: key,
    });
  expect(intake.status).toBe(201);
  const list = await request(app).get('/api/v1/missions/').set('Cookie', disp.cookies);
  const mission = list.body.data.missions.find(
    (m: { mission_code: string }) => m.mission_code === intake.body.data.missionCode
  );
  expect(mission?.id).toBeTruthy();
  return mission.id as string;
}

describe('Phase 1B: TRUSTNET freshness, expiry, availability & coverage guard (Scenarios A–E)', () => {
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

  it('Scenario B: rejects expired historical readiness evidence strictly and keeps ineligible units excluded', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const missionId = await createSmokeMission(app, disp, 'p1b-scen-b-expired');

    // Under Vitest default historical clock (2026-12-24T10:00:00Z), seeded passports are expired relative to now
    expect(HISTORICAL_SIM_CLOCK_ISO).toBe('2026-12-24T10:00:00.000Z');
    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(evalRes.status).toBe(201);
    const rec = evalRes.body.data.recommendation;
    expect(rec.eligibleCount).toBe(0);
    expect(rec.excludedCount).toBeGreaterThan(0);

    // Every excluded unit records explicit failure gate codes
    const expiredUnit = rec.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-C4');
    expect(expiredUnit?.isEligible).toBe(false);
    expect(expiredUnit?.failedGateCodes.length).toBeGreaterThan(0);

    // Freshness sweep marks expired passports honestly as STALE without weakening policy
    const sweep = await request(app)
      .post('/api/v1/trustnet/freshness/sweep')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf);
    expect(sweep.status).toBe(200);
  });

  it('Scenario A: fresh readiness timestamps yield expected eligible reserve unit (AMB-C4) while suspended/unverified stay excluded', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const nowIso = new Date().toISOString();
    const validUntilIso = new Date(Date.now() + 100 * 60_000).toISOString();

    // Refresh AMB-C4 within policy (simulating fresh DEMO_CLOCK_MODE=now seed)
    await db.query(
      `UPDATE ambulances SET operational_status = 'AVAILABLE', readiness_state = 'VERIFIED_CURRENT', updated_at = $2 WHERE id = $1`,
      [SEED_IDS.ambC4, nowIso]
    );
    await db.query(
      `UPDATE trustnet_passports
       SET verification_status = 'VERIFIED_CURRENT',
           verification_timestamp = $2,
           expiry_timestamp = $3,
           next_check_timestamp = $3,
           updated_at = $2
       WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
      [SEED_IDS.ambC4, nowIso, validUntilIso]
    );
    await db.query(
      `UPDATE crew_shift_records
       SET shift_status = 'ACTIVE', duty_status = 'ON_DUTY', checkin_status = 'ACKNOWLEDGED',
           last_checkin_at = $2, next_checkin_due = $3
       WHERE id = $1`,
      [deterministicUuid('shift:CREW-C4'), nowIso, validUntilIso]
    );

    const missionId = await createSmokeMission(app, disp, 'p1b-scen-a-fresh');
    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(evalRes.status).toBe(201);
    const rec = evalRes.body.data.recommendation;
    expect(rec.eligibleCount).toBeGreaterThanOrEqual(1);

    const c4 = rec.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-C4');
    const a1 = rec.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-A1');
    const h3 = rec.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-H3');
    expect(c4?.isEligible).toBe(true);
    expect(a1?.isEligible).toBe(false); // suspended safety issue stays excluded
    expect(h3?.isEligible).toBe(false); // unknown/unverified stays excluded
  });

  it('Scenario D: Coverage Guard reports district reserve status independently of eligibility', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const covRes = await request(app).get('/api/v1/coverage/districts').set('Cookie', disp.cookies);
    expect(covRes.status).toBe(200);
    const districts = covRes.body.data.districts as Array<{
      zoneCode: string;
      minReserveUnits: number;
      verifiedEligibleCount: number;
      coverageStatus: string;
    }>;
    expect(districts.length).toBeGreaterThan(0);
    const urban = districts.find((d) => d.zoneCode === 'ZONE-URBAN-CENTRAL');
    expect(urban).toBeTruthy();
    expect(urban!.minReserveUnits).toBeGreaterThan(0);
    expect(typeof urban!.verifiedEligibleCount).toBe('number');
    expect(['ADEQUATE', 'AT_MINIMUM', 'BELOW_RESERVE', 'NO_ELIGIBLE_UNITS']).toContain(
      urban!.coverageStatus
    );
  });

  it('Scenario C: marking an eligible ambulance unavailable excludes it from recommendations', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    await db.query(
      `UPDATE ambulances SET operational_status = 'OUT_OF_SERVICE' WHERE id = $1`,
      [SEED_IDS.ambC4]
    );

    const missionId = await createSmokeMission(app, disp, 'p1b-scen-c-unavail');
    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(evalRes.status).toBe(201);
    const c4 = evalRes.body.data.recommendation.candidates.find(
      (c: { vehicleCode: string }) => c.vehicleCode === 'AMB-C4'
    );
    expect(c4?.isEligible).toBe(false);
    expect(c4?.failedGateCodes).toContain('OPERATIONAL_STATE_AVAILABLE');

    // Restore operational availability for Scenario E
    await db.query(
      `UPDATE ambulances SET operational_status = 'AVAILABLE' WHERE id = $1`,
      [SEED_IDS.ambC4]
    );
  });

  it('Scenario E: advancing clock past expiry detects stale evidence; suspended unit cannot be self-refreshed via shift check-in', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const crewA1 = await loginAs(app, 'crew.a1@demo.lifeline.test');
    const pastIso = new Date(Date.now() - 180 * 60_000).toISOString();
    const expiredIso = new Date(Date.now() - 30 * 60_000).toISOString();

    // Advance clock past AMB-C4 validity window without any sleeps
    await db.query(
      `UPDATE trustnet_passports
       SET verification_timestamp = $2, expiry_timestamp = $3, next_check_timestamp = $3
       WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
      [SEED_IDS.ambC4, pastIso, expiredIso]
    );
    await db.query(
      `UPDATE crew_shift_records
       SET last_checkin_at = $2, next_checkin_due = $3
       WHERE id = $1`,
      [deterministicUuid('shift:CREW-C4'), pastIso, expiredIso]
    );

    const sweep = await request(app)
      .post('/api/v1/trustnet/freshness/sweep')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf);
    expect(sweep.status).toBe(200);

    const missionId = await createSmokeMission(app, disp, 'p1b-scen-e-advance');
    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(evalRes.status).toBe(201);
    const c4 = evalRes.body.data.recommendation.candidates.find(
      (c: { vehicleCode: string }) => c.vehicleCode === 'AMB-C4'
    );
    expect(c4?.isEligible).toBe(false);
    expect(c4?.exclusionReason).toBeTruthy();

    // Suspended ambulance (AMB-A1) CANNOT be self-refreshed by shift check-in
    const blockedCheckIn = await request(app)
      .post(`/api/v1/trustnet/shifts/${deterministicUuid('shift:CREW-A1')}/check-in`)
      .set('Cookie', crewA1.cookies)
      .set('X-CSRF-Token', crewA1.csrf)
      .send({ idempotencyKey: 'p1b-blocked-a1-checkin' });
    expect(blockedCheckIn.status).toBe(409);
    expect(blockedCheckIn.body.error.code).toBe('RESOURCE_SUSPENDED');
  });
});
