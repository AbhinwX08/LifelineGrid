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
import { sweepLifecycleEscalations } from '../src/modules/lifecycle/lifecycle-remediation.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

async function loginAgent(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const csrf = list.find((c) => c.startsWith('lg_csrf='))?.split(';')[0]?.split('=')[1] ?? '';
  return { agent, csrf, userId: res.body.data.user.id as string };
}

describe('Master Integration — L1–L5 Lifecycle Remediation Workflows', () => {
  let db: DatabaseClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Expected test database client');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    app = createApp();
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  async function createPatientMission(
    patient: Awaited<ReturnType<typeof loginAgent>>,
    label: string
  ) {
    const res = await patient.agent
      .post('/api/v1/missions')
      .set('X-CSRF-Token', patient.csrf)
      .send({
        categoryCode: 'CARDIAC_EVENT',
        source: 'PATIENT_PORTAL',
        operationalNotes: `Master lifecycle test: ${label}`,
        location: {
          locationLabel: 'Demo Sector 17',
          landmarkDescription: 'Near Central Park Gate',
          latitude: 30.7333,
          longitude: 76.7794,
        },
        idempotencyKey: `l15-m-${crypto.randomUUID()}`,
      });
    expect([200, 201]).toContain(res.status);
    return res.body.data.mission.id as string;
  }

  it('L1: enforces ownership, CSRF, idempotency, clarification loop, uncommitted cancel, and committed escalation guard', async () => {
    const kiran = await loginAgent(app, 'patient.kiran@demo.lifeline.test');
    const meera = await loginAgent(app, 'patient.meera@demo.lifeline.test');
    const dispatcher = await loginAgent(app, 'dispatch.maya@demo.lifeline.test');

    const missionId = await createPatientMission(kiran, 'L1 uncommitted');

    // Missing CSRF rejected
    const noCsrf = await kiran.agent
      .post(`/api/v1/lifecycle/missions/${missionId}/cancellation-requests`)
      .send({ reasonCode: 'PATIENT_RECOVERED' });
    expect(noCsrf.status).toBe(403);

    // Non-owner patient rejected
    const wrongOwner = await meera.agent
      .post(`/api/v1/lifecycle/missions/${missionId}/cancellation-requests`)
      .set('X-CSRF-Token', meera.csrf)
      .send({ reasonCode: 'PATIENT_RECOVERED' });
    expect(wrongOwner.status).toBe(403);

    // Idempotent submission
    const idemKey = `l1-idem-${crypto.randomUUID()}`;
    const req1 = await kiran.agent
      .post(`/api/v1/lifecycle/missions/${missionId}/cancellation-requests`)
      .set('X-CSRF-Token', kiran.csrf)
      .send({ reasonCode: 'ALTERNATIVE_TRANSPORT', reasonDetail: 'Family driving', idempotencyKey: idemKey });
    expect(req1.status).toBe(201);
    const requestId = req1.body.data.request.id as string;

    const reqReplay = await kiran.agent
      .post(`/api/v1/lifecycle/missions/${missionId}/cancellation-requests`)
      .set('X-CSRF-Token', kiran.csrf)
      .send({ reasonCode: 'ALTERNATIVE_TRANSPORT', reasonDetail: 'Family driving', idempotencyKey: idemKey });
    expect(reqReplay.status).toBe(200);
    expect(reqReplay.body.data.deduplicated).toBe(true);
    expect(reqReplay.body.data.request.id).toBe(requestId);

    // Second distinct active request blocked
    const dup = await kiran.agent
      .post(`/api/v1/lifecycle/missions/${missionId}/cancellation-requests`)
      .set('X-CSRF-Token', kiran.csrf)
      .send({ reasonCode: 'ACCIDENTAL_REQUEST' });
    expect(dup.status).toBe(409);

    // Clarification round-trip
    const clar = await dispatcher.agent
      .post(`/api/v1/lifecycle/cancellation-requests/${requestId}/decide`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({
        decision: 'REQUEST_CLARIFICATION',
        clarificationQuestion: 'Please confirm patient is safe.',
      });
    expect(clar.status).toBe(200);
    expect(clar.body.data.request.status).toBe('NEEDS_CLARIFICATION');

    const reply = await kiran.agent
      .post(`/api/v1/lifecycle/cancellation-requests/${requestId}/respond`)
      .set('X-CSRF-Token', kiran.csrf)
      .send({ responseText: 'Patient is safe and already arriving at clinic.' });
    expect(reply.status).toBe(200);
    expect(reply.body.data.request.status).toBe('PENDING_REVIEW');

    // Accept cancel on uncommitted mission
    const accept = await dispatcher.agent
      .post(`/api/v1/lifecycle/cancellation-requests/${requestId}/decide`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({ decision: 'ACCEPT', dispatcherNote: 'Confirmed safe cancellation.' });
    expect(accept.status).toBe(200);
    expect(accept.body.data.missionState).toBe('MISSION_CANCELLED');

    const missionCheck = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [missionId]
    );
    expect(missionCheck.rows[0]?.current_state).toBe('MISSION_CANCELLED');

    // Committed mission blocks direct ACCEPT and supports ESCALATE
    const committedMissionId = await createPatientMission(kiran, 'L1 committed');
    await db.query(
      `UPDATE care_missions SET current_state = 'EN_ROUTE_TO_HOSPITAL' WHERE id = $1`,
      [committedMissionId]
    );
    const cReq = await kiran.agent
      .post(`/api/v1/lifecycle/missions/${committedMissionId}/cancellation-requests`)
      .set('X-CSRF-Token', kiran.csrf)
      .send({ reasonCode: 'OTHER', reasonDetail: 'Testing committed safeguard' });
    expect(cReq.status).toBe(201);
    expect(cReq.body.data.operationallyCommitted).toBe(true);
    const cReqId = cReq.body.data.request.id as string;

    const blockedAccept = await dispatcher.agent
      .post(`/api/v1/lifecycle/cancellation-requests/${cReqId}/decide`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({ decision: 'ACCEPT', dispatcherNote: 'Should be rejected as committed' });
    expect(blockedAccept.status).toBe(409);
    expect(blockedAccept.body.error.code).toBe('MISSION_OPERATIONALLY_COMMITTED');

    const escalate = await dispatcher.agent
      .post(`/api/v1/lifecycle/cancellation-requests/${cReqId}/decide`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({ decision: 'ESCALATE', dispatcherNote: 'Escalate committed request' });
    expect(escalate.status).toBe(200);
    expect(escalate.body.data.request.status).toBe('ESCALATED');
    expect(escalate.body.data.escalationId).toBeTruthy();
  });

  it('L2: allows owning hospital to withdraw ACCEPTED referral while preserving original ACCEPTED history', async () => {
    const kiran = await loginAgent(app, 'patient.kiran@demo.lifeline.test');
    const dispatcher = await loginAgent(app, 'dispatch.maya@demo.lifeline.test');
    const northgate = await loginAgent(app, 'ed.northgate@demo.lifeline.test');
    const riverview = await loginAgent(app, 'ed.riverview@demo.lifeline.test');

    const missionId = await createPatientMission(kiran, 'L2 referral withdrawal');
    const createRef = await dispatcher.agent
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospNorthgate,
        operationalSummary: 'Cardiac patient for L2 withdrawal test',
        idempotencyKey: `l2-ref-${crypto.randomUUID()}`,
      });
    expect([200, 201]).toContain(createRef.status);
    const referralId = createRef.body.data.referral.id as string;

    const acceptRef = await northgate.agent
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ capacityConfirmationState: 'UNCONFIRMED', receivingInstructions: 'Proceed to ED Bay 2' });
    expect(acceptRef.status).toBe(200);

    // Wrong hospital rejected
    const wrongHosp = await riverview.agent
      .post(`/api/v1/lifecycle/referrals/${referralId}/withdraw`)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        withdrawalReasonCode: 'FACILITY_DIVERSION',
        explanation: 'Cross-hospital attempt must fail',
      });
    expect(wrongHosp.status).toBe(403);

    // Owning hospital withdraws accepted referral idempotently
    const idemKey = `l2-w-${crypto.randomUUID()}`;
    const withdraw = await northgate.agent
      .post(`/api/v1/lifecycle/referrals/${referralId}/withdraw`)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        withdrawalReasonCode: 'EMERGENCY_CAPACITY_LOSS',
        explanation: 'Sudden ED bay outage after acceptance',
        idempotencyKey: idemKey,
      });
    expect(withdraw.status).toBe(201);
    expect(withdraw.body.data.referralStatus).toBe('WITHDRAWN');
    expect(withdraw.body.data.escalationId).toBeTruthy();

    const replay = await northgate.agent
      .post(`/api/v1/lifecycle/referrals/${referralId}/withdraw`)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        withdrawalReasonCode: 'EMERGENCY_CAPACITY_LOSS',
        explanation: 'Sudden ED bay outage after acceptance',
        idempotencyKey: idemKey,
      });
    expect(replay.status).toBe(200);
    expect(replay.body.data.deduplicated).toBe(true);

    // Original ACCEPTED decision history is preserved intact!
    const decisions = await db.query<{ decision: string }>(
      `SELECT decision FROM referral_decisions WHERE referral_request_id = $1`,
      [referralId]
    );
    expect(decisions.rows.some((d) => d.decision === 'ACCEPTED')).toBe(true);
  });

  it('L3 & L4: supports handover return/supersede without auto-cancelling mission, and separates clinical encounter discharge', async () => {
    const kiran = await loginAgent(app, 'patient.kiran@demo.lifeline.test');
    const dispatcher = await loginAgent(app, 'dispatch.maya@demo.lifeline.test');
    const northgate = await loginAgent(app, 'ed.northgate@demo.lifeline.test');
    const clinician = await loginAgent(app, 'clinician.sanjay@demo.lifeline.test');
    const admin = await loginAgent(app, 'admin@demo.lifeline.test');

    const missionId = await createPatientMission(kiran, 'L3 L4 handover encounter');
    const createRef = await dispatcher.agent
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospNorthgate,
        operationalSummary: 'Referral for L3/L4 verification',
        idempotencyKey: `l3-ref-${crypto.randomUUID()}`,
      });
    const referralId = createRef.body.data.referral.id as string;
    const tokenRes = await db.query<{ id: string }>(
      `SELECT id FROM referral_tokens WHERE referral_request_id = $1 LIMIT 1`,
      [referralId]
    );

    const hoIns = await db.query<{ id: string }>(
      `INSERT INTO referral_handover_records (
         care_mission_id, referral_request_id, referral_token_id,
         receiving_hospital_id, acknowledged_by_user_id, handover_status, handover_notes
       ) VALUES ($1,$2,$3,$4,$5,'ACKNOWLEDGED','Initial handover summary')
       RETURNING id`,
      [missionId, referralId, tokenRes.rows[0]!.id, SEED_IDS.hospNorthgate, northgate.userId]
    );
    const handoverId = hoIns.rows[0]!.id;

    // L2 must BLOCK withdrawal once handover is recorded
    await db.query(`UPDATE referral_requests SET status = 'ACCEPTED' WHERE id = $1`, [referralId]);
    const blockedWithdraw = await northgate.agent
      .post(`/api/v1/lifecycle/referrals/${referralId}/withdraw`)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ withdrawalReasonCode: 'OTHER', explanation: 'Attempt after handover' });
    expect(blockedWithdraw.status).toBe(409);
    expect(blockedWithdraw.body.error.code).toBe('HANDOVER_ALREADY_RECORDED');

    // L3: RETURNED_FOR_CLARIFICATION requires notes
    const badReturn = await clinician.agent
      .post(`/api/v1/lifecycle/handovers/${handoverId}/reviews`)
      .set('X-CSRF-Token', clinician.csrf)
      .send({ reviewStatus: 'RETURNED_FOR_CLARIFICATION' });
    expect(badReturn.status).toBe(400);

    const ret = await clinician.agent
      .post(`/api/v1/lifecycle/handovers/${handoverId}/reviews`)
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        reviewStatus: 'RETURNED_FOR_CLARIFICATION',
        reviewNotes: 'Missing baseline blood pressure timing.',
      });
    expect(ret.status).toBe(201);
    expect(ret.body.data.missionAutoCancelled).toBe(false);
    const firstReviewId = ret.body.data.review.id as string;

    // Original mission was NOT cancelled
    const mAfterReturn = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [missionId]
    );
    expect(mAfterReturn.rows[0]?.current_state).not.toBe('MISSION_CANCELLED');

    // Resubmission supersedes prior review and accepts
    const acc = await clinician.agent
      .post(`/api/v1/lifecycle/handovers/${handoverId}/reviews`)
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        reviewStatus: 'ACCEPTED',
        reviewNotes: 'BP timing clarified and verified.',
        supersedesReviewId: firstReviewId,
      });
    expect(acc.status).toBe(201);
    expect(acc.body.data.review.resubmission_sequence).toBe(2);

    const priorStatus = await db.query<{ review_status: string }>(
      `SELECT review_status FROM handover_reviews WHERE id = $1`,
      [firstReviewId]
    );
    expect(priorStatus.rows[0]?.review_status).toBe('SUPERSEDED');

    // L4: Open & discharge clinical encounter without closing mission/referral
    const openEnc = await clinician.agent
      .post('/api/v1/lifecycle/encounters')
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        careMissionId: missionId,
        hospitalId: SEED_IDS.hospNorthgate,
        handoverRecordId: handoverId,
      });
    expect(openEnc.status).toBe(201);
    const encounterId = openEnc.body.data.encounter.id as string;

    const discharge = await clinician.agent
      .post(`/api/v1/lifecycle/encounters/${encounterId}/discharge`)
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        dispositionCode: 'DISCHARGED_HOME',
        dischargeSummary: 'Stabilized and discharged with outpatient cardiology follow-up.',
        expectedVersion: 1,
      });
    expect(discharge.status).toBe(200);
    expect(discharge.body.data.encounter.encounter_status).toBe('DISCHARGED');
    expect(discharge.body.data.separationNotice).toMatch(/does NOT automatically discharge hospital beds/i);

    // Confirm optimistic version conflict & already-discharged guard
    const dupDis = await clinician.agent
      .post(`/api/v1/lifecycle/encounters/${encounterId}/discharge`)
      .set('X-CSRF-Token', clinician.csrf)
      .send({ dispositionCode: 'DISCHARGED_HOME', dischargeSummary: 'Duplicate attempt' });
    expect(dupDis.status).toBe(409);

    // Confirm Care Mission & referral were NOT auto-closed by encounter discharge
    const mAfterEnc = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [missionId]
    );
    const rAfterEnc = await db.query<{ status: string }>(
      `SELECT status FROM referral_requests WHERE id = $1`,
      [referralId]
    );
    expect(mAfterEnc.rows[0]?.current_state).not.toBe('MISSION_COMPLETED');
    expect(rAfterEnc.rows[0]?.status).toBe('ACCEPTED');

    // L5: Idempotent escalation sweep creates overdue escalations exactly once
    const future = new Date(Date.now() + 48 * 3_600_000);
    const sweep1 = await sweepLifecycleEscalations(db, SEED_IDS.tenantDemo, { now: future });
    expect(sweep1.createdCount).toBeGreaterThanOrEqual(1);
    const sweep2 = await sweepLifecycleEscalations(db, SEED_IDS.tenantDemo, { now: future });
    expect(sweep2.createdCount).toBe(0);

    // Admin lists and acknowledges an open escalation
    const listEsc = await admin.agent.get('/api/v1/lifecycle/escalations?status=OPEN');
    expect(listEsc.status).toBe(200);
    const firstOpen = listEsc.body.data.escalations[0];
    expect(firstOpen).toBeTruthy();

    const ackRes = await admin.agent
      .post(`/api/v1/lifecycle/escalations/${firstOpen.id}/acknowledge`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ note: 'Verified during L5 validation.' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.escalation.escalation_status).toBe('ACKNOWLEDGED');
  });
});
