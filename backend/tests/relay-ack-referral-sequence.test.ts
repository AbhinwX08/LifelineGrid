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
  return {
    cookies: getCookies(res),
    csrf: res.body.data.csrfToken as string,
    userId: res.body.data.user.id as string,
  };
}

async function makeUnitEligible(db: DatabaseClient, ambId: string, crewCode: string) {
  const nowIso = new Date().toISOString();
  const futureIso = new Date(Date.now() + 2 * 3_600_000).toISOString();
  await db.query(
    `UPDATE ambulances SET operational_status = 'AVAILABLE', readiness_state = 'VERIFIED_CURRENT', updated_at = $2 WHERE id = $1`,
    [ambId, nowIso]
  );
  await db.query(
    `UPDATE trustnet_passports SET verification_status = 'VERIFIED_CURRENT', verification_timestamp = $2, expiry_timestamp = $3, next_check_timestamp = $3 WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
    [ambId, nowIso, futureIso]
  );
  await db.query(
    `UPDATE crew_shift_records SET shift_status = 'ACTIVE', duty_status = 'ON_DUTY', checkin_status = 'ACKNOWLEDGED', last_checkin_at = $2, next_checkin_due = $3 WHERE id = $1`,
    [deterministicUuid(`shift:${crewCode}`), nowIso, futureIso]
  );
}

describe('RELAY workflow repair regression (Scenarios B & C)', () => {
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

  it('Scenario B: allows assigned crew acknowledgement during FACILITY_COORDINATION_PENDING without corrupting referral state', async () => {
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
    const crewC3 = await loginAs(app, 'crew.c3@demo.lifeline.test');

    await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');

    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'PATIENT_PORTAL',
        location: {
          locationLabel: 'Scenario B Test Gate [SYNTHETIC]',
          landmarkDescription: 'Demo Clock Tower',
          latitude: 30.741,
          longitude: 76.768,
          locationConfidence: 'HIGH',
          locationSource: 'DEVICE_GPS',
        },
        idempotencyKey: 'relay-scen-b-001',
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    expect(evalRes.status).toBe(201);
    const recId = evalRes.body.data.recommendation.recommendationId as string;

    const assignRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'Scenario B synthetic test.' });
    expect(assignRes.status).toBe(201);

    // Send hospital referral BEFORE crew acknowledges!
    const refRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
    expect(refRes.status).toBe(201);
    const referralId = refRes.body.data.referral.id as string;

    // Cross-crew still strictly forbidden!
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/acknowledge`)
          .set('Cookie', crewC3.cookies)
          .set('X-CSRF-Token', crewC3.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Assigned crew acknowledges during FACILITY_COORDINATION_PENDING
    const ackRes = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'relay-scen-b-ack' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.assignmentStatus).toBe('ACCEPTED');
    expect(ackRes.body.data.preservedReferralState).toBe(true);
    expect(ackRes.body.data.currentState).toBe('FACILITY_COORDINATION_PENDING');

    // Verify DB preserves referral & marks assignment ACCEPTED + grants mission_participants
    const checkMission = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [missionId]
    );
    expect(checkMission.rows[0]?.current_state).toBe('FACILITY_COORDINATION_PENDING');

    const checkRef = await db.query<{ status: string }>(
      `SELECT status FROM referral_requests WHERE id = $1`,
      [referralId]
    );
    expect(checkRef.rows[0]?.status).toBe('PENDING');

    const checkAssign = await db.query<{ assignment_status: string }>(
      `SELECT assignment_status FROM ambulance_assignments WHERE care_mission_id = $1`,
      [missionId]
    );
    expect(checkAssign.rows[0]?.assignment_status).toBe('ACCEPTED');
  });

  it('Scenario C: rejects ON_SCENE -> EN_ROUTE_TO_HOSPITAL (400) and allows ON_SCENE -> PATIENT_CONTACT_CONFIRMED -> EN_ROUTE_TO_HOSPITAL', async () => {
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');

    // Free AMB-M4 in isolated in-memory test DB
    await db.query(
      `UPDATE ambulance_assignments SET assignment_status = 'COMPLETED' WHERE ambulance_id = $1`,
      [SEED_IDS.ambM4]
    );
    await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');

    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'PATIENT_PORTAL',
        location: {
          locationLabel: 'Scenario C Test Gate [SYNTHETIC]',
          landmarkDescription: 'Demo Clock Tower',
          latitude: 30.742,
          longitude: 76.769,
          locationConfidence: 'HIGH',
          locationSource: 'DEVICE_GPS',
        },
        idempotencyKey: 'relay-scen-c-001',
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    expect(evalRes.status).toBe(201);
    const recId = evalRes.body.data.recommendation.recommendationId as string;

    const assignRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'Scenario C synthetic test.' });
    expect(assignRes.status).toBe(201);

    const ack = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({});
    expect(ack.status).toBe(200);
    let ver = ack.body.data.versionNumber as number;

    for (const st of ['EN_ROUTE_TO_PATIENT', 'ON_SCENE']) {
      const tr = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ nextState: st, expectedVersion: ver });
      expect(tr.status).toBe(200);
      ver = tr.body.data.versionNumber as number;
    }

    // Illegal skip ON_SCENE -> EN_ROUTE_TO_HOSPITAL MUST be rejected (400/409)!
    const illegalSkip = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: ver });
    expect([400, 409]).toContain(illegalSkip.status);

    // Legal path: ON_SCENE -> PATIENT_CONTACT_CONFIRMED -> EN_ROUTE_TO_HOSPITAL
    const pc = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'PATIENT_CONTACT_CONFIRMED', expectedVersion: ver });
    expect(pc.status).toBe(200);
    ver = pc.body.data.versionNumber as number;

    const trans = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: ver });
    expect(trans.status).toBe(200);
    expect(trans.body.data.currentState).toBe('EN_ROUTE_TO_HOSPITAL');
  });
});
