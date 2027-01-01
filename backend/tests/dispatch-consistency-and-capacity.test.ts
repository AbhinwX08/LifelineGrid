import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { seedDemoUrbanCapacity } from '../src/db/seed-demo-urban-capacity.js';
import { renewDemoReadiness } from '../src/db/renew-demo-readiness.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';
import { computeDistrictCoverage } from '../src/modules/allocation/coverage-guard.service.js';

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

describe('Dispatch Eligibility Consistency, Snapshot Freshness, Urban Capacity & Audited Renewal', () => {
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

  it('hard-blocks seedDemoUrbanCapacity and renewDemoReadiness in production', async () => {
    const prev = process.env['NODE_ENV'];
    try {
      process.env['NODE_ENV'] = 'production';
      await expect(db.withTransaction((tx) => seedDemoUrbanCapacity(tx))).rejects.toThrow(
        /NODE_ENV=production/
      );
      await expect(db.withTransaction((tx) => renewDemoReadiness(tx))).rejects.toThrow(
        /NODE_ENV=production/
      );
    } finally {
      if (prev === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = prev;
    }
  });

  it('expands Urban Central capacity idempotently with 3 complete demo units while preserving excluded showcase vehicles', async () => {
    const run1 = await db.withTransaction((tx) => seedDemoUrbanCapacity(tx));
    expect(run1.addedVehicles).toEqual(['AMB-U1', 'AMB-U2', 'AMB-U3']);

    // Idempotent second run adds 0 duplicates
    const run2 = await db.withTransaction((tx) => seedDemoUrbanCapacity(tx));
    expect(run2.addedVehicles).toEqual([]);

    // Showcase vehicles remain intentionally non-eligible
    const showcase = await db.query<{ vehicle_code: string; verification_status: string }>(
      `SELECT a.vehicle_code, tp.verification_status
       FROM ambulances a
       JOIN trustnet_passports tp ON tp.resource_id = a.id AND tp.resource_type = 'AMBULANCE'
       WHERE a.vehicle_code IN ('AMB-A1','AMB-B2','AMB-H1','AMB-H2','AMB-H3','AMB-M5')
       ORDER BY a.vehicle_code`
    );
    expect(showcase.rows).toEqual([
      { vehicle_code: 'AMB-A1', verification_status: 'SUSPENDED' },
      { vehicle_code: 'AMB-B2', verification_status: 'STALE' },
      { vehicle_code: 'AMB-H1', verification_status: 'REPORTED' },
      { vehicle_code: 'AMB-H2', verification_status: 'SUSPENDED' },
      { vehicle_code: 'AMB-H3', verification_status: 'UNKNOWN' },
      { vehicle_code: 'AMB-M5', verification_status: 'STALE' },
    ]);

    // Renew baseline-verified units legitimately & verify audit trail
    const ren = await db.withTransaction((tx) => renewDemoReadiness(tx, { validityMinutes: 240 }));
    expect(ren.renewedVehicles).toEqual(['AMB-C3', 'AMB-C4', 'AMB-M4', 'AMB-U1', 'AMB-U2', 'AMB-U3']);

    const auditCount = await db.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM audit_events WHERE action = 'DEMO_READINESS_RENEWED'`
    );
    expect(auditCount.rows[0]!.c).toBe(6);

    // Urban Central must now have >= 3 verified eligible units (reserve = 2 maintained after 1 dispatch)
    const cov = await computeDistrictCoverage(db, SEED_IDS.tenantDemo);
    const urban = cov.find((z) => z.zoneCode === 'ZONE-URBAN-CENTRAL')!;
    expect(urban.verifiedEligibleCount).toBeGreaterThanOrEqual(3);
    expect(urban.coverageStatus).toBe('ADEQUATE');
  });

  it('caps snapshot expires_at at earliest candidate expiry, detects stale snapshots, and blocks override on expired mandatory checks', async () => {
    const maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    // Create a fresh mission
    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'PATIENT_PORTAL',
        location: {
          locationLabel: 'Consistency Test Zone',
          landmarkDescription: 'Near Gate 9',
          locationConfidence: 'LOW',
          locationSource: 'LANDMARK_ONLY',
        },
        idempotencyKey: `consist-${Date.now()}`,
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;

    // Set AMB-U1's TRUSTNET expiry to +3 minutes from now (< 10m default snapshot TTL)
    const shortExp = new Date(Date.now() + 3 * 60_000).toISOString();
    await db.query(
      `UPDATE trustnet_passports SET expiry_timestamp = $1 WHERE resource_type = 'AMBULANCE' AND resource_code = 'AMB-U1'`,
      [shortExp]
    );

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({});
    expect(evalRes.status).toBe(201);
    const rec = evalRes.body.data.recommendation;

    // Snapshot expires_at MUST be capped at <= shortExp (+1s tolerance for rounding)
    expect(new Date(rec.expiresAt).getTime()).toBeLessThanOrEqual(
      new Date(shortExp).getTime() + 1_500
    );

    const u1 = rec.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-U1');
    expect(u1).toBeDefined();
    expect(u1.isEligible).toBe(true);
    expect(u1.liveRevalidationPassed).toBe(true);
    expect(u1.reserveBreached).toBe(false);

    // Expire AMB-U1's TRUSTNET evidence & crew check-in NOW
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await db.query(
      `UPDATE trustnet_passports SET expiry_timestamp = $1 WHERE resource_type = 'AMBULANCE' AND resource_code = 'AMB-U1'`,
      [pastIso]
    );
    await db.query(
      `UPDATE crew_shift_records SET next_checkin_due = $1 WHERE ambulance_id = $2`,
      [pastIso, u1.ambulanceId]
    );

    // Fetching the snapshot MUST immediately flag it stale + mark AMB-U1 liveRevalidationPassed = false
    const getRec = await request(app)
      .get(`/api/v1/missions/${missionId}/recommendations/${rec.recommendationId}`)
      .set('Cookie', maya.cookies);
    expect(getRec.status).toBe(200);
    expect(getRec.body.data.recommendation.isSnapshotStale).toBe(true);
    expect(getRec.body.data.recommendation.isExpired).toBe(true);
    const u1After = getRec.body.data.recommendation.candidates.find(
      (c: { vehicleCode: string }) => c.vehicleCode === 'AMB-U1'
    );
    expect(u1After.liveRevalidationPassed).toBe(false);
    expect(u1After.liveExclusionReasons.join(' ')).toMatch(/expired|re-verification/i);

    // Attempting OVERRIDE_COVERAGE on expired mandatory checks MUST fail with 409!
    const ovRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${rec.recommendationId}/override-coverage`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({
        ambulanceId: u1.ambulanceId,
        overrideReason: 'Attempting forbidden override of expired mandatory checks',
      });
    expect(ovRes.status).toBe(409);
    expect(['RESOURCE_NO_LONGER_ELIGIBLE', 'RECOMMENDATION_EXPIRED']).toContain(
      ovRes.body.error.code
    );

    // Restore AMB-U1 cleanly via legitimate renewal so subsequent tests have full capacity
    await db.withTransaction((tx) => renewDemoReadiness(tx, { validityMinutes: 240 }));

    // Re-evaluate and confirm normal assignment succeeds without reserve breach on AMB-U2
    const eval2 = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({});
    expect(eval2.status).toBe(201);
    const rec2 = eval2.body.data.recommendation;
    expect(rec2.eligibleCount).toBeGreaterThanOrEqual(3);
    const u2 = rec2.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-U2');
    expect(u2.isEligible).toBe(true);
    expect(u2.reserveBreached).toBe(false);

    const accRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${rec2.recommendationId}/accept`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: u2.ambulanceId });
    expect(accRes.status).toBe(201);
    expect(accRes.body.data.assignment.assignment_status).toBe('OFFERED');

    // Concurrent/duplicate assignment attempt on the same mission fails cleanly
    const dupMission = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${rec2.recommendationId}/accept`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: u2.ambulanceId });
    expect(dupMission.status).toBe(409);

    // Verify blocking non-synthetic maintenance aligns Coverage Guard with Eligibility Engine
    const u3Id = deterministicUuid('amb:U3-urban-als');
    const beforeCov = (await computeDistrictCoverage(db, SEED_IDS.tenantDemo)).find(
      (z) => z.zoneCode === 'ZONE-URBAN-CENTRAL'
    )!.verifiedEligibleCount;
    await db.query(
      `INSERT INTO ambulance_maintenance_records (
         tenant_id, ambulance_id, maintenance_type, maintenance_status,
         service_date, notes, is_demo, is_synthetic
       ) VALUES ($1,$2,'CORRECTIVE','IN_PROGRESS',CURRENT_DATE,'Real maintenance hold',FALSE,FALSE)`,
      [SEED_IDS.tenantDemo, u3Id]
    );
    const afterCov = (await computeDistrictCoverage(db, SEED_IDS.tenantDemo)).find(
      (z) => z.zoneCode === 'ZONE-URBAN-CENTRAL'
    )!.verifiedEligibleCount;
    expect(afterCov).toBe(beforeCov - 1);
  });

  it('enforces strict role boundaries across dispatch, referral, clinical, and admin operations', async () => {
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const crew = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const clin = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');

    // Patient cannot evaluate/assign ambulances
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${SEED_IDS.mission1}/recommendations/evaluate`)
          .set('Cookie', kiran.cookies)
          .set('X-CSRF-Token', kiran.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Crew cannot accept hospital referrals
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${deterministicUuid('refreq:m2:ng')}/accept`)
          .set('Cookie', crew.cookies)
          .set('X-CSRF-Token', crew.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Clinician cannot evaluate/assign ambulances
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${SEED_IDS.mission1}/recommendations/evaluate`)
          .set('Cookie', clin.cookies)
          .set('X-CSRF-Token', clin.csrf)
          .send({})
      ).status
    ).toBe(403);
  });
});
