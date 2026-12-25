import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';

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

async function refreshUnitToVerified(
  db: DatabaseClient,
  ambId: string,
  crewCode: string,
  validityHours = 2
) {
  const futureIso = new Date(Date.now() + validityHours * 3_600_000).toISOString();
  const nowIso = new Date().toISOString();
  await db.query(
    `UPDATE ambulances SET operational_status = 'AVAILABLE', readiness_state = 'VERIFIED_CURRENT', updated_at = $2
     WHERE id = $1`,
    [ambId, nowIso]
  );
  await db.query(
    `UPDATE trustnet_passports
     SET verification_status = 'VERIFIED_CURRENT',
         verification_timestamp = $2,
         expiry_timestamp = $3,
         next_check_timestamp = $3,
         updated_at = $2
     WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
    [ambId, nowIso, futureIso]
  );
  await db.query(
    `UPDATE crew_shift_records
     SET shift_status = 'ACTIVE',
         duty_status = 'ON_DUTY',
         checkin_status = 'ACKNOWLEDGED',
         last_checkin_at = $2,
         next_checkin_due = $3
     WHERE id = $1`,
    [deterministicUuid(`shift:${crewCode}`), nowIso, futureIso]
  );
}

describe('Prompt 06: Eligibility-First Ambulance Recommendation Engine & Coverage Guard', () => {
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

  it('enforces RBAC: blocks unauthenticated (401) and non-dispatcher/non-admin roles (403)', async () => {
    const unauth = await request(app).get('/api/v1/coverage/districts');
    expect(unauth.status).toBe(401);

    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/coverage/districts').set('Cookie', patient.cookies)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${SEED_IDS.mission1}/recommendations/evaluate`)
          .set('Cookie', patient.cookies)
          .set('X-CSRF-Token', patient.csrf)
          .send({})
      ).status
    ).toBe(403);

    const crew = await loginAs(app, 'crew.c3@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/coverage/districts').set('Cookie', crew.cookies)).status
    ).toBe(403);
  });

  it('escalates honestly when zero verified eligible resources pass mandatory gates', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Create a fresh mission with standard requirements while all SIM_CLOCK passports are expired
    const missionRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: {
          locationLabel: 'Rural Outpost North [TEST]',
          landmarkDescription: 'Near Panchayat Hall (GPS missing)',
          isRuralArea: true,
        },
      });
    expect(missionRes.status).toBe(201);
    const missionId = missionRes.body.data.mission.id as string;

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(evalRes.status).toBe(201);

    const rec = evalRes.body.data.recommendation;
    expect(rec.eligibleCount).toBe(0);
    expect(rec.hasNoEligibleResource).toBe(true);
    expect(rec.escalationRequired).toBe(true);
    expect(rec.decisionStatus).toBe('ESCALATED');
    expect(rec.explanationSummary).toContain('NO VERIFIED ELIGIBLE RESOURCE FOUND');

    // Verify all candidates are unranked and missing GPS is transparently UNAVAILABLE
    for (const cand of rec.candidates) {
      expect(cand.isEligible).toBe(false);
      expect(cand.rankPosition).toBeNull();
      expect(cand.compositeScore).toBeNull();
      expect(cand.etaSource).toBe('UNAVAILABLE');
      expect(cand.isSimulatedEta).toBe(true);
      expect(cand.exclusionCodes.length).toBeGreaterThan(0);
    }

    // Confirm NO_ELIGIBLE_AMBULANCE exception was recorded in DB
    const excRes = await db.query(
      `SELECT exception_type FROM mission_exceptions WHERE care_mission_id = $1 AND exception_type = 'NO_ELIGIBLE_AMBULANCE'`,
      [missionId]
    );
    expect(excRes.rows.length).toBeGreaterThanOrEqual(1);
  });

  it('excludes closest suspended/stale/reported/unknown units and ranks only verified eligible candidates deterministically', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Make AMB-M4 (Urban Central, NEONATAL tier 4) and AMB-C4 (East Corridor, ICU tier 4) genuinely eligible
    await refreshUnitToVerified(db, SEED_IDS.ambM4, 'CREW-M4', 2);
    await refreshUnitToVerified(db, SEED_IDS.ambC4, 'CREW-C4', 2);

    // Move AMB-A1 (SUSPENDED) right on top of the incident so it is by far the closest
    await db.query(
      `UPDATE ambulances SET current_latitude = 12.9720, current_longitude = 77.5950 WHERE id = $1`,
      [SEED_IDS.ambA1]
    );

    const missionRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: {
          locationLabel: 'Central Square [TEST]',
          landmarkDescription: 'Near Civic Gate',
          latitude: 12.972,
          longitude: 77.595,
          locationConfidence: 'HIGH',
          locationSource: 'DEVICE_GPS',
          isRuralArea: false,
        },
      });
    expect(missionRes.status).toBe(201);
    const missionId = missionRes.body.data.mission.id as string;

    const eval1 = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    expect(eval1.status).toBe(201);
    const rec = eval1.body.data.recommendation;

    expect(rec.eligibleCount).toBe(2);
    const byCode = new Map<string, any>(rec.candidates.map((c: any) => [c.vehicleCode, c]));

    // Nearest unit AMB-A1 MUST be excluded and unranked!
    const a1 = byCode.get('AMB-A1');
    expect(a1.isEligible).toBe(false);
    expect(a1.rankPosition).toBeNull();
    expect(a1.compositeScore).toBeNull();
    expect(a1.exclusionCodes).toContain('RESOURCE_SUSPENDED');
    expect(a1.exclusionCodes).toContain('EQUIPMENT_NOT_READY');

    // Verify canonical exclusion codes across STALE, REPORTED, UNKNOWN, SUSPENDED, ASSIGNED
    expect(byCode.get('AMB-B2').exclusionCodes).toContain('TRUSTNET_STALE');
    expect(byCode.get('AMB-H1').exclusionCodes).toContain('TRUSTNET_REPORTED');
    expect(byCode.get('AMB-H2').exclusionCodes).toContain('RESOURCE_SUSPENDED');
    expect(byCode.get('AMB-H3').exclusionCodes).toContain('TRUSTNET_UNKNOWN');
    expect(byCode.get('AMB-C3').exclusionCodes).toContain('RESOURCE_ALREADY_ASSIGNED');

    // Both eligible units have honest simulated ETA metadata
    const m4 = byCode.get('AMB-M4');
    const c4 = byCode.get('AMB-C4');
    expect(m4.isEligible).toBe(true);
    expect(c4.isEligible).toBe(true);
    expect(m4.etaSource).toBe('SIMULATED_HAVERSINE_FALLBACK');
    expect(m4.isSimulatedEta).toBe(true);
    expect(c4.isCrossDistrict).toBe(true);
    expect(m4.reserveBreached).toBe(true); // Urban Central min reserve = 2; 1 -> 0 breaches!
    expect(c4.reserveBreached).toBe(true); // East Corridor min reserve = 1; 1 -> 0 breaches!

    // Determinism check: re-evaluating returns the exact same ranked order & scores
    const eval2 = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${rec.recommendationId}/reassess`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    expect(eval2.status).toBe(201);
    const eligible1 = rec.candidates.filter((c: any) => c.isEligible).map((c: any) => [c.vehicleCode, c.compositeScore]);
    const eligible2 = eval2.body.data.recommendation.candidates
      .filter((c: any) => c.isEligible)
      .map((c: any) => [c.vehicleCode, c.compositeScore]);
    expect(eligible2).toEqual(eligible1);

    // Check previous recommendation was marked SUPERSEDED
    const oldRec = await db.query(
      `SELECT decision_status FROM ambulance_recommendations WHERE id = $1`,
      [rec.recommendationId]
    );
    expect(oldRec.rows[0]?.decision_status).toBe('SUPERSEDED');
  });

  it('enforces Coverage Guard reserve breach, blocks override of SUSPENDED, logs overrides & revalidates live', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Verify district coverage distinguishes registered vs verified eligible
    const covRes = await request(app)
      .get('/api/v1/coverage/districts')
      .set('Cookie', disp.cookies);
    expect(covRes.status).toBe(200);
    const urban = covRes.body.data.districts.find((d: any) => d.zoneCode === 'ZONE-URBAN-CENTRAL');
    expect(urban.registeredCount).toBeGreaterThan(urban.verifiedEligibleCount);
    expect(urban.verifiedEligibleCount).toBe(1); // Only AMB-M4

    // Create two competing missions
    const m1Res = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: { locationLabel: 'Zone A [TEST]', landmarkDescription: 'Gate 1', latitude: 12.97, longitude: 77.59 },
      });
    const m2Res = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: { locationLabel: 'Zone B [TEST]', landmarkDescription: 'Gate 2', latitude: 12.98, longitude: 77.60 },
      });
    const mission1Id = m1Res.body.data.mission.id as string;
    const mission2Id = m2Res.body.data.mission.id as string;

    const r1 = (
      await request(app)
        .post(`/api/v1/missions/${mission1Id}/recommendations/evaluate`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] })
    ).body.data.recommendation;

    const r2 = (
      await request(app)
        .post(`/api/v1/missions/${mission2Id}/recommendations/evaluate`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] })
    ).body.data.recommendation;

    // 1. Override MUST NEVER bypass a SUSPENDED vehicle (AMB-A1)
    const suspOverride = await request(app)
      .post(`/api/v1/missions/${mission1Id}/recommendations/${r1.recommendationId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        ambulanceId: SEED_IDS.ambA1,
        overrideReason: 'Attempting unauthorized override on suspended unit.',
      });
    expect(suspOverride.status).toBe(409);
    expect(suspOverride.body.error.code).toBe('RESOURCE_SUSPENDED');

    // 2. Normal accept on reserve-breaching AMB-M4 MUST require explicit coverage override
    const blockedAccept = await request(app)
      .post(`/api/v1/missions/${mission1Id}/recommendations/${r1.recommendationId}/accept`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ ambulanceId: SEED_IDS.ambM4 });
    expect(blockedAccept.status).toBe(409);
    expect(blockedAccept.body.error.code).toBe('COVERAGE_RESERVE_BREACH_REQUIRES_OVERRIDE');

    // 3. Explicit override-coverage with reason succeeds & is idempotent
    const idemKey = 'idem-alloc-m4-test-001';
    const overrideOk = await request(app)
      .post(`/api/v1/missions/${mission1Id}/recommendations/${r1.recommendationId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        ambulanceId: SEED_IDS.ambM4,
        overrideReason: 'Critical case; cross-district backup notified by control room.',
        idempotencyKey: idemKey,
      });
    expect(overrideOk.status).toBe(201);
    expect(overrideOk.body.data.deduplicated).toBe(false);

    // Retry with same idempotencyKey -> deduplicated 200
    const overrideRetry = await request(app)
      .post(`/api/v1/missions/${mission1Id}/recommendations/${r1.recommendationId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        ambulanceId: SEED_IDS.ambM4,
        overrideReason: 'Critical case; cross-district backup notified by control room.',
        idempotencyKey: idemKey,
      });
    expect(overrideRetry.status).toBe(200);
    expect(overrideRetry.body.data.deduplicated).toBe(true);

    // Verify coverage_overrides + assignment_override_records + mission_events persisted
    const covOv = await db.query(
      `SELECT * FROM coverage_overrides WHERE care_mission_id = $1 AND ambulance_id = $2`,
      [mission1Id, SEED_IDS.ambM4]
    );
    expect(covOv.rows.length).toBe(1);

    const aOv = await db.query(
      `SELECT * FROM assignment_override_records WHERE selected_ambulance_id = $1`,
      [SEED_IDS.ambM4]
    );
    expect(aOv.rows.length).toBe(1);

    const evCheck = await db.query(
      `SELECT event_type FROM mission_events WHERE care_mission_id = $1 AND event_type = 'coverage_override_authorized'`,
      [mission1Id]
    );
    expect(evCheck.rows.length).toBe(1);

    // 4. Competing mission attempting to allocate ALREADY-ASSIGNED AMB-M4 MUST fail live revalidation!
    const doubleAlloc = await request(app)
      .post(`/api/v1/missions/${mission2Id}/recommendations/${r2.recommendationId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        ambulanceId: SEED_IDS.ambM4,
        overrideReason: 'Competing mission attempt for same ambulance.',
      });
    expect(doubleAlloc.status).toBe(409);
    expect(['RESOURCE_ALREADY_ASSIGNED', 'CONCURRENT_ASSIGNMENT_CONFLICT']).toContain(
      doubleAlloc.body.error.code
    );

    // 5. Coverage count updated immediately after assignment (Urban Central verifiedEligible: 1 -> 0)
    const covAfter = await request(app)
      .get('/api/v1/coverage/districts')
      .set('Cookie', disp.cookies);
    const urbanAfter = covAfter.body.data.districts.find(
      (d: any) => d.zoneCode === 'ZONE-URBAN-CENTRAL'
    );
    expect(urbanAfter.verifiedEligibleCount).toBe(0);
    expect(urbanAfter.coverageStatus).toBe('NO_ELIGIBLE_UNITS');

    // 6. Expired recommendation snapshot MUST be rejected with 409 RECOMMENDATION_EXPIRED
    await db.query(
      `UPDATE ambulance_recommendations SET expires_at = $2 WHERE id = $1`,
      [r2.recommendationId, new Date(Date.now() - 60_000).toISOString()]
    );
    const expiredAccept = await request(app)
      .post(`/api/v1/missions/${mission2Id}/recommendations/${r2.recommendationId}/accept`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ ambulanceId: SEED_IDS.ambC4 });
    expect(expiredAccept.status).toBe(409);
    expect(expiredAccept.body.error.code).toBe('RECOMMENDATION_EXPIRED');
  });

  it('rejects acceptance when a unit becomes SUSPENDED between evaluation and accept', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: { locationLabel: 'East Corridor Check [TEST]', landmarkDescription: 'Pillar 10', latitude: 12.985, longitude: 77.63 },
      });
    const missionId = mRes.body.data.mission.id as string;

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    const recId = evalRes.body.data.recommendation.recommendationId as string;

    // Suspend AMB-C4 AFTER evaluation but BEFORE dispatcher clicks accept
    await db.query(
      `UPDATE trustnet_passports SET verification_status = 'SUSPENDED', suspension_reason = 'Safety inspection hold' WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
      [SEED_IDS.ambC4]
    );

    const lateAccept = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        ambulanceId: SEED_IDS.ambC4,
        overrideReason: 'Dispatcher tried to assign unit after safety hold.',
      });
    expect(lateAccept.status).toBe(409);
    expect(lateAccept.body.error.code).toBe('RESOURCE_SUSPENDED');
  });
});
