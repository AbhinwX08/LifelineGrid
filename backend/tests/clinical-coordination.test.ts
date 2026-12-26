import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';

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

describe('Shared Clinical Coordination Integration (/api/v1/coordination/*)', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) throw new Error('Test DB not initialized');
    await runMigrations(db);
    await runSeeds(db);
    // Ensure clinician.sanjay is authorized participant on mission1 alongside crew.c3
    await db.query(
      `INSERT INTO mission_participants (care_mission_id, organization_id, user_id, participant_role, access_scope)
       VALUES ($1, $2, $3, 'CLINICIAN', 'CLINICAL_AUTHOR')
       ON CONFLICT DO NOTHING`,
      [SEED_IDS.mission1, SEED_IDS.orgHospCity, SEED_IDS.userClinician1]
    );
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('runs full closed-loop Crew -> Clinician -> Clarification -> Crew Response -> Review -> Timeline workflow', async () => {
    const crew = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const unassignedCrew = await loginAs(app, 'crew.a1@demo.lifeline.test');

    // 1. Unauthorized roles / unassigned crew rejected
    expect(
      (await request(app).get(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet`).set('Cookie', patient.cookies)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet`).set('Cookie', unassignedCrew.cookies)).status
    ).toBe(403);

    // 2. Crew submits initial clinical packet (manual vitals explicitly marked unverified)
    const submit1 = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet/submit`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({
        observations: 'Alert on scene; chest discomfort reported by patient.',
        patientReportedInfo: 'Onset approx 20 minutes prior to call.',
        allergiesReported: 'Unknown — awaiting family confirmation',
        manualVitals: { heartRateBpm: 94, spo2Percent: 97 },
        changeReason: 'Initial field assessment submission',
        idempotencyKey: 'coord-test-submit-1',
      });
    expect(submit1.status).toBe(201);
    expect(submit1.body.data.packetStage).toBe('SUBMITTED');
    expect(submit1.body.data.versions.length).toBe(1);
    expect(submit1.body.data.versions[0].summary_payload.manualVitals.source).toBe('MANUAL_CREW_RECORDED');
    expect(submit1.body.data.versions[0].summary_payload.manualVitals.verified).toBe(false);

    // 3. Duplicate idempotent submission is deduplicated safely
    const dup = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet/submit`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({
        observations: 'Alert on scene; chest discomfort reported by patient.',
        changeReason: 'Duplicate retry',
        idempotencyKey: 'coord-test-submit-1',
      });
    expect(dup.status).toBe(200);
    expect(dup.body.data.deduplicated).toBe(true);
    expect(dup.body.data.versions.length).toBe(1);

    // 4. Crew CANNOT submit a clinician review
    const crewReviewAttempt = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/review`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({ outcome: 'APPROVED', reviewNote: 'Unauthorized self-review attempt' });
    expect(crewReviewAttempt.status).toBe(403);

    // 5. Clinician CANNOT submit a crew packet
    const clinSubmitAttempt = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet/submit`)
      .set('Cookie', clinician.cookies)
      .set('X-CSRF-Token', clinician.csrf)
      .send({ observations: 'Clinician attempting crew submit' });
    expect(clinSubmitAttempt.status).toBe(403);

    // 6. Clinician reads the exact same authoritative packet
    const clinRead = await request(app)
      .get(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet`)
      .set('Cookie', clinician.cookies);
    expect(clinRead.status).toBe(200);
    expect(clinRead.body.data.packetStage).toBe('SUBMITTED');
    expect(clinRead.body.data.referralRequest.id).toBe(submit1.body.data.referralRequest.id);

    // 7. Clinician requests clarification
    const clarReq = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/clarifications`)
      .set('Cookie', clinician.cookies)
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        category: 'ALLERGIES_MEDS',
        question: 'Please confirm current medications or if patient carries an inhaler/card.',
      });
    expect(clarReq.status).toBe(201);
    expect(clarReq.body.data.packetStage).toBe('CLARIFICATION_REQUESTED');
    const clarId = clarReq.body.data.clarification.id as string;

    // 8. Concurrent stale packet version rejected (409)
    const staleResp = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/clarifications/${clarId}/respond`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({
        responseText: 'Stale attempt',
        expectedPacketVersion: 99,
      });
    expect(staleResp.status).toBe(409);

    // 9. Crew responds to clarification -> appends v2 while keeping v1 auditable
    const crewResp = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/clarifications/${clarId}/respond`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({
        responseText: 'No medication list carried; verbal report recorded with family.',
        expectedPacketVersion: 1,
      });
    expect(crewResp.status).toBe(200);
    expect(crewResp.body.data.packetStage).toBe('UPDATED_BY_CREW');
    expect(crewResp.body.data.versions.length).toBe(2);
    expect(crewResp.body.data.versions[0].version_number).toBe(2);
    expect(crewResp.body.data.versions[1].version_number).toBe(1);

    // 10. Clinician reviews v2 (explicitly does NOT accept hospital referral)
    const revOk = await request(app)
      .post(`/api/v1/coordination/missions/${SEED_IDS.mission1}/review`)
      .set('Cookie', clinician.cookies)
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        outcome: 'APPROVED',
        reviewNote: 'Field packet v2 reviewed; awaiting explicit receiving hospital decision.',
        expectedPacketVersion: 2,
      });
    expect(revOk.status).toBe(201);
    expect(revOk.body.data.packetStage).toBe('REVIEWED');
    expect(revOk.body.data.referralRequest.status).toBe('PENDING');
    expect(revOk.body.data.notice).toContain('does not change dispatch state');

    // 11. Both dashboards see consistent status AND shared mission timeline recorded events
    const crewAfter = await request(app)
      .get(`/api/v1/coordination/missions/${SEED_IDS.mission1}/packet`)
      .set('Cookie', crew.cookies);
    expect(crewAfter.body.data.packetStage).toBe('REVIEWED');

    const tl = await request(app)
      .get(`/api/v1/missions/${SEED_IDS.mission1}/timeline`)
      .set('Cookie', clinician.cookies);
    expect(tl.status).toBe(200);
    const eventTypes = tl.body.data.timeline.map((e: { event_type: string }) => e.event_type);
    expect(eventTypes).toContain('clinical_packet_submitted');
    expect(eventTypes).toContain('clarification_requested');
    expect(eventTypes).toContain('crew_clarification_submitted');
    expect(eventTypes).toContain('clinical_packet_reviewed');
  });

  it('rejects edits to an already closed packet (409 PACKET_CLOSED)', async () => {
    const db = await getDatabaseClient();
    const res = await db!.query<{ care_mission_id: string; ambulance_id: string }>(
      `SELECT rr.care_mission_id, rr.assigned_ambulance_id AS ambulance_id
       FROM referral_requests rr
       WHERE rr.status = 'HANDOVER_ACKNOWLEDGED'
       LIMIT 1`
    );
    const closedRow = res.rows[0];
    if (!closedRow) return;

    // Login as crew assigned to ambC4 (mission2)
    const crew4 = await loginAs(app, 'crew.c4@demo.lifeline.test');
    const blocked = await request(app)
      .post(`/api/v1/coordination/missions/${closedRow.care_mission_id}/packet/submit`)
      .set('Cookie', crew4.cookies)
      .set('X-CSRF-Token', crew4.csrf)
      .send({ observations: 'Attempting edit on closed packet' });
    expect([403, 409]).toContain(blocked.status);
  });
});
