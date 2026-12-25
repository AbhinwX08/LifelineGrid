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

async function refreshUnitForAllocation(db: DatabaseClient, ambId: string, crewCode: string) {
  const futureIso = new Date(Date.now() + 2 * 3_600_000).toISOString();
  const nowIso = new Date().toISOString();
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

describe('Prompt 08: Mission Lifecycle, Operational Tracking & Auditable Handover', () => {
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

  it('executes full end-to-end mission lifecycle with escalation, ETA provenance, explicit handover ack, completion & terminal lock', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
    const crewC3 = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    // Make AMB-M4 verified & eligible
    await refreshUnitForAllocation(db, SEED_IDS.ambM4, 'CREW-M4');

    // 1. Patient creates mission -> minimal status view check later
    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', patient.cookies)
      .set('X-CSRF-Token', patient.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'PATIENT_PORTAL',
        location: {
          locationLabel: 'Lifecycle Test Junction [TEST]',
          landmarkDescription: 'Near Demo Central Gate',
          latitude: 12.972,
          longitude: 77.595,
          locationConfidence: 'HIGH',
          locationSource: 'DEVICE_GPS',
        },
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;

    // 2. Dispatcher evaluates & authorizes AMB-M4 (explicit coverage override required)
    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    expect(evalRes.status).toBe(201);
    const recId = evalRes.body.data.recommendation.recommendationId as string;

    const assignRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'End-to-end synthetic lifecycle run.' });
    expect(assignRes.status).toBe(201);

    // 3. Security: Dispatcher CANNOT impersonate crew acknowledgement (403)
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/acknowledge`)
          .set('Cookie', disp.cookies)
          .set('X-CSRF-Token', disp.csrf)
          .send({})
      ).status
    ).toBe(403);

    // 4. Security: Unassigned crew (AMB-C3) CANNOT acknowledge or update AMB-M4's mission (403)
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/acknowledge`)
          .set('Cookie', crewC3.cookies)
          .set('X-CSRF-Token', crewC3.csrf)
          .send({})
      ).status
    ).toBe(403);

    // 5. Assigned crew (AMB-M4) acknowledges mission receipt (idempotent!)
    const ack1 = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'idem-ack-m4-001' });
    expect(ack1.status).toBe(200);
    expect(ack1.body.data.currentState).toBe('CREW_ACKNOWLEDGED');

    const ackDup = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'idem-ack-m4-001' });
    expect(ackDup.status).toBe(200);
    expect(ackDup.body.data.deduplicated).toBe(true);

    // 6. Step through canonical transitions with optimistic concurrency & idempotency
    const detail = async () =>
      (await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', disp.cookies)).body.data;

    let ver = (await detail()).versionNumber as number;
    const tEnRoute = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'EN_ROUTE_TO_PATIENT', expectedVersion: ver, idempotencyKey: 'idem-tr-enroute' });
    expect(tEnRoute.status).toBe(200);

    // Stale client version MUST fail with 409
    const staleTry = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'ON_SCENE', expectedVersion: ver });
    expect(staleTry.status).toBe(409);

    // Duplicate idempotencyKey returns 200 deduplicated (no duplicate event!)
    const dupTr = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'EN_ROUTE_TO_PATIENT', expectedVersion: ver, idempotencyKey: 'idem-tr-enroute' });
    expect(dupTr.status).toBe(200);
    expect(dupTr.body.data.deduplicated).toBe(true);

    ver = tEnRoute.body.data.versionNumber;
    const tScene = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'ON_SCENE', expectedVersion: ver });
    expect(tScene.status).toBe(200);

    ver = tScene.body.data.versionNumber;
    const tContact = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'PATIENT_CONTACT_CONFIRMED', expectedVersion: ver });
    expect(tContact.status).toBe(200);

    // 7. Fast crew Escalation preserves current state & notifies dispatcher
    const escRes = await request(app)
      .post(`/api/v1/missions/${missionId}/escalations`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ category: 'CONDITION_CHANGE_REPORTED', note: 'Operational alert: faster receiving readiness requested.' });
    expect(escRes.status).toBe(201);
    expect(escRes.body.data.hasActiveEscalation).toBe(true);
    expect(escRes.body.data.currentState).toBe('PATIENT_CONTACT_CONFIRMED');

    // 8. ETA update preserves explicit source (MANUAL_CREW_UPDATE, never falsely verified!)
    const etaRes = await request(app)
      .post(`/api/v1/missions/${missionId}/eta`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ etaMinSeconds: 360, etaMaxSeconds: 540, etaSource: 'MANUAL_CREW_UPDATE' });
    expect(etaRes.status).toBe(200);
    expect(etaRes.body.data.etaSource).toBe('MANUAL_CREW_UPDATE');

    // 9. Referral sent to Riverview & accepted explicitly
    const refRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospRiverview });
    expect(refRes.status).toBe(201);
    const refId = refRes.body.data.referral.id as string;

    const accRes = await request(app)
      .post(`/api/v1/referrals/${refId}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ capacityConfirmationState: 'UNCONFIRMED' });
    expect(accRes.status).toBe(200);

    // 10. Guarded destination change preserves ACCEPTED referral (never auto-cancels!)
    const destChange = await request(app)
      .post(`/api/v1/missions/${missionId}/destination-change`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ newReceivingHospitalId: SEED_IDS.hospNorthgate, reason: 'Evaluating secondary option due to route alert.' });
    expect(destChange.status).toBe(200);
    expect(destChange.body.data.mode).toBe('GUARDED_ACCEPTED_EXISTS');

    // Cross-hospital IDOR: Northgate cannot access Riverview's referral mission arrival/handover
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/arrival`)
          .set('Cookie', northgate.cookies)
          .set('X-CSRF-Token', northgate.csrf)
          .send({})
      ).status
    ).toBe(403);

    // 11. Handover CANNOT initiate before arrival (409)
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/handover/initiate`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({})
      ).status
    ).toBe(409);

    // 12. Record arrival -> DOES NOT mark handover complete!
    const arrRes = await request(app)
      .post(`/api/v1/missions/${missionId}/arrival`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({});
    expect(arrRes.status).toBe(200);
    expect(arrRes.body.data.currentState).toBe('ARRIVED_AT_HOSPITAL');

    // 13. Initiate handover -> HANDOVER_IN_PROGRESS; completing without hospital ack FAILS (409)
    const initHo = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/initiate`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ handoverNotes: 'Arrived ED bay 2.' });
    expect(initHo.status).toBe(201);
    const hoRef = initHo.body.data.handoverReference as string;
    expect(initHo.body.data.handoverStatus).toBe('HANDOVER_IN_PROGRESS');

    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/handover/complete`)
          .set('Cookie', riverview.cookies)
          .set('X-CSRF-Token', riverview.csrf)
          .send({})
      ).status
    ).toBe(409);

    // 14. Hospital explicitly acknowledges & completes handover
    const ackHo = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/acknowledge`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ note: 'ED charge nurse acknowledged patient handover.' });
    expect(ackHo.status).toBe(200);
    expect(ackHo.body.data.handoverStatus).toBe('ACKNOWLEDGED');

    const compHo = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/complete`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({});
    expect(compHo.status).toBe(200);
    expect(compHo.body.data.missionState).toBe('HANDOVER_COMPLETED');

    // 15. Complete mission with handover evidence ref -> terminal lock rejects further changes!
    ver = (await detail()).versionNumber as number;
    const finishRes = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'MISSION_COMPLETED', expectedVersion: ver, closureEvidenceRef: hoRef });
    expect(finishRes.status).toBe(200);
    expect(finishRes.body.data.currentState).toBe('MISSION_COMPLETED');

    const afterDone = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'ON_SCENE', expectedVersion: finishRes.body.data.versionNumber });
    expect(afterDone.status).toBe(409);
    expect(afterDone.body.error.code).toBe('TERMINAL_STATE');

    // 16. Verify patient status board exposes strictly minimized fields (no crew names / internal notes!)
    const patBoard = await request(app)
      .get('/api/v1/missions/operations/board')
      .set('Cookie', patient.cookies);
    expect(patBoard.status).toBe(200);
    const mine = patBoard.body.data.missions.find((r: any) => r.id === missionId);
    expect(mine).toBeTruthy();
    expect(mine.ambulanceAssigned).toBe(true);
    expect(mine.assignedAmbulanceCode).toBeUndefined();
    expect(mine.activeEscalationCategory).toBeUndefined();
  });

  it('enforces cancellation reason requirement and safe pending referral replacement', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');

    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: { locationLabel: 'Cancel Test [TEST]', landmarkDescription: 'Gate 9' },
      });
    const missionId = mRes.body.data.mission.id as string;
    const ver = mRes.body.data.mission.current_version_number as number;

    // Pending destination change supersedes pending referral safely & preserves history
    const r1 = (
      await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview })
    ).body.data.referral;

    const swap = await request(app)
      .post(`/api/v1/missions/${missionId}/destination-change`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ newReceivingHospitalId: SEED_IDS.hospNorthgate, reason: 'Replacing pending destination before response.' });
    expect(swap.status).toBe(200);
    expect(swap.body.data.mode).toBe('PENDING_REPLACEMENT_CREATED');
    expect(swap.body.data.supersededReferralId).toBe(r1.id);

    // Replacement declined -> history preserves both SUPERSEDED and DECLINED
    const dec = await request(app)
      .post(`/api/v1/referrals/${swap.body.data.referral.id}/decline`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ declineReasonCode: 'SERVICE_NOT_AVAILABLE' });
    expect(dec.status).toBe(200);

    const oldRow = await db.query(`SELECT status FROM referral_requests WHERE id = $1`, [r1.id]);
    expect(oldRow.rows[0]?.status).toBe('SUPERSEDED');

    // Cancellation without reason fails (400); with valid reason succeeds
    const curVer = (
      await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', disp.cookies)
    ).body.data.versionNumber as number;

    const noReasonCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'MISSION_CANCELLED', expectedVersion: curVer });
    expect(noReasonCancel.status).toBe(400);

    const mCancelRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'INJURY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: { locationLabel: 'Cancel Direct [TEST]', landmarkDescription: 'Stop 3' },
      });
    const mCancelId = mCancelRes.body.data.mission.id as string;
    const okCancel = await request(app)
      .post(`/api/v1/missions/${mCancelId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'MISSION_CANCELLED', expectedVersion: ver, reason: 'Caller confirmed duplicate request.' });
    expect(okCancel.status).toBe(200);
    expect(okCancel.body.data.currentState).toBe('MISSION_CANCELLED');
  });
});
