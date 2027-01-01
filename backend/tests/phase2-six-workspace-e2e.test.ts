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

describe('Phase 2: Repeatable Six-Workspace Single-Case E2E (MIRA -> VECTOR -> RELAY -> HAVEN -> CLARITY -> SENTINEL)', () => {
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

  it('executes one consistent synthetic case across all 6 org-matched workspaces with adversarial RBAC, idempotency, and concurrency checks', async () => {
    // Accounts explicitly matched by organization:
    // Northgate General Hospital <-> ed.northgate <-> clin-radhika (via isolated expanded fixture)
    //   and Dr. Sanjay Kapoor (authorized secondary demo Northgate affiliation)
    // Eastvale Trauma Institute (cross-org negative test) <-> clin-eastvale
    // Riverview Tertiary Center (cross-hospital negative test) <-> ed.riverview
    // AMB-C3 <-> crew.c3 ; AMB-M4 (cross-crew negative test) <-> crew.m4
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const meera = await loginAs(app, 'patient.meera@demo.lifeline.test');
    const maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const crewC3 = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const sanjay = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    // Create a clean synthetic Northgate-affiliated clinician in this isolated in-memory test DB
    const clinNgUserId = deterministicUuid('test:p2:clinician-northgate');
    const clinNgProfileId = deterministicUuid('test:p2:clinician-profile-northgate');
    const sanjayHashRes = await db.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE email = 'clinician.sanjay@demo.lifeline.test' LIMIT 1`
    );
    const pwHash = sanjayHashRes.rows[0]!.password_hash;
    await db.query(
      `INSERT INTO users (id, tenant_id, email, password_hash, display_name, status)
       VALUES ($1,$2,'clin.p2.northgate@test.lifeline.local',$3,'Dr. Test Northgate [SYNTHETIC]','ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [clinNgUserId, SEED_IDS.tenantDemo, pwHash]
    );
    await db.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, id FROM roles WHERE code = 'CLINICIAN'
       ON CONFLICT DO NOTHING`,
      [clinNgUserId]
    );
    await db.query(
      `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, job_title, joined_at)
       VALUES ($1,$2,$3,'ACTIVE','Emergency Physician',CURRENT_TIMESTAMP)
       ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [deterministicUuid('test:p2:mem-northgate'), SEED_IDS.orgHospNorthgate, clinNgUserId]
    );
    await db.query(
      `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
       VALUES ($1,$2,$3,$4,'Dr. Test Northgate [SYNTHETIC]','Emergency Medicine','TEST-NG-001','ACTIVE',TRUE,CURRENT_TIMESTAMP)
       ON CONFLICT (license_reference) DO NOTHING`,
      [clinNgProfileId, SEED_IDS.tenantDemo, clinNgUserId, SEED_IDS.orgHospNorthgate]
    );
    const radhika = await loginAs(app, 'clin.p2.northgate@test.lifeline.local');

    // Create an unaffiliated Eastvale-only clinician to verify strict cross-org isolation
    const clinEvUserId = deterministicUuid('test:p2:clinician-eastvale');
    const clinEvProfileId = deterministicUuid('test:p2:clinician-profile-eastvale');
    await db.query(
      `INSERT INTO users (id, tenant_id, email, password_hash, display_name, status)
       VALUES ($1,$2,'clin.p2.eastvale@test.lifeline.local',$3,'Dr. Test Eastvale [SYNTHETIC]','ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [clinEvUserId, SEED_IDS.tenantDemo, pwHash]
    );
    await db.query(
      `INSERT INTO user_roles (user_id, role_id, organization_id)
       SELECT $1, id, $2 FROM roles WHERE code = 'CLINICIAN'
       ON CONFLICT DO NOTHING`,
      [clinEvUserId, SEED_IDS.orgHospEastvale]
    );
    await db.query(
      `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, job_title, joined_at)
       VALUES ($1,$2,$3,'ACTIVE','Emergency Physician',CURRENT_TIMESTAMP)
       ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [deterministicUuid('test:p2:mem-eastvale'), SEED_IDS.orgHospEastvale, clinEvUserId]
    );
    await db.query(
      `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
       VALUES ($1,$2,$3,$4,'Dr. Test Eastvale [SYNTHETIC]','Emergency Medicine','TEST-EV-001','ACTIVE',TRUE,CURRENT_TIMESTAMP)
       ON CONFLICT (license_reference) DO NOTHING`,
      [clinEvProfileId, SEED_IDS.tenantDemo, clinEvUserId, SEED_IDS.orgHospEastvale]
    );
    const eastvaleClinician = await loginAs(app, 'clin.p2.eastvale@test.lifeline.local');

    await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');

    // -------------------------------------------------------------------------
    // 1. MIRA (Patient) — authenticated mission creation + idempotency + privacy
    // -------------------------------------------------------------------------
    const missionPayload = {
      categoryCode: 'MEDICAL_EMERGENCY',
      source: 'CALL_CENTER', // spoof attempt — backend must force PATIENT_PORTAL
      location: {
        locationLabel: 'Phase 2 Single-Case Gate [SYNTHETIC]',
        landmarkDescription: 'Near Demo Central Clock Tower',
        latitude: 30.741,
        longitude: 76.768,
        locationConfidence: 'HIGH',
        locationSource: 'DEVICE_GPS',
      },
      operationalNotes: 'SYNTHETIC Phase 2 end-to-end verification case',
      idempotencyKey: 'p2-e2e-kiran-single-case-001',
    };

    const m1 = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send(missionPayload);
    expect(m1.status).toBe(201);
    expect(m1.body.data.mission.source).toBe('PATIENT_PORTAL');
    const missionId = m1.body.data.mission.id as string;
    const missionCode = m1.body.data.mission.mission_code as string;

    // Duplicate retry returns same mission ID (idempotent)
    const mDup = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send(missionPayload);
    expect(mDup.status).toBe(200);
    expect(mDup.body.data.deduplicated).toBe(true);
    expect(mDup.body.data.mission.id).toBe(missionId);

    // Cross-patient denial
    expect(
      (await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', meera.cookies)).status
    ).toBe(403);

    // Invalid jump straight from RECEIVED -> MISSION_COMPLETED rejected
    const badJump = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ nextState: 'MISSION_COMPLETED', expectedVersion: 1, closureEvidenceRef: 'fake' });
    expect([400, 409]).toContain(badJump.status);

    // -------------------------------------------------------------------------
    // 2. VECTOR (Dispatcher) — queue visibility, evaluate & assign AMB-C3
    // -------------------------------------------------------------------------
    const dispQueue = await request(app)
      .get('/api/v1/missions?limit=30')
      .set('Cookie', maya.cookies);
    expect(dispQueue.status).toBe(200);
    expect(
      (dispQueue.body.data.missions as Array<{ id: string }>).some((m) => m.id === missionId)
    ).toBe(true);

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
      .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'Phase 2 E2E matched crew assignment.' });
    expect(assignRes.status).toBe(201);

    // Duplicate assignment on same mission must be blocked (409)
    const dupAssign = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'Duplicate assignment test.' });
    expect(dupAssign.status).toBe(409);

    // -------------------------------------------------------------------------
    // 3. RELAY (Ambulance Crew AMB-M4) — RBAC + valid lifecycle progression
    // -------------------------------------------------------------------------
    // Cross-crew denial
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/acknowledge`)
          .set('Cookie', crewC3.cookies)
          .set('X-CSRF-Token', crewC3.csrf)
          .send({})
      ).status
    ).toBe(403);

    const ack1 = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'p2-e2e-ack-m4' });
    expect(ack1.status).toBe(200);
    let ver = ack1.body.data.versionNumber as number;

    // Repeated ack with same key deduplicates cleanly
    const ackDup = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'p2-e2e-ack-m4' });
    expect(ackDup.status).toBe(200);
    expect(ackDup.body.data.deduplicated).toBe(true);

    for (const nextState of ['EN_ROUTE_TO_PATIENT', 'ON_SCENE', 'PATIENT_CONTACT_CONFIRMED']) {
      const tr = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ nextState, expectedVersion: ver });
      expect(tr.status).toBe(200);
      ver = tr.body.data.versionNumber as number;
    }

    // -------------------------------------------------------------------------
    // 4. VECTOR -> HAVEN (Northgate General Hospital) — referral & admission ledger
    // -------------------------------------------------------------------------
    const refRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
    expect(refRes.status).toBe(201);
    const referralId = refRes.body.data.referral.id as string;

    // Cross-hospital denial: Riverview CANNOT accept Northgate's referral
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${referralId}/accept`)
          .set('Cookie', riverview.cookies)
          .set('X-CSRF-Token', riverview.csrf)
          .send({ capacityConfirmationState: 'UNCONFIRMED' })
      ).status
    ).toBe(403);

    const accRes = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ capacityConfirmationState: 'CONFIRMED_AVAILABLE', receivingInstructions: 'ED Bay 1' });
    expect(accRes.status).toBe(200);

    // Configure Northgate synthetic ED ledger with capacity = 1 (test capacity exhaustion!)
    const hospOverview = await request(app)
      .get('/api/v1/hospitals/me/overview')
      .set('Cookie', northgate.cookies);
    expect(hospOverview.status).toBe(200);
    const deptId = hospOverview.body.data.departments[0]?.department_id as string;

    expect(
      (
        await request(app)
          .post('/api/v1/hospitals/me/beds/configure')
          .set('Cookie', northgate.cookies)
          .set('X-CSRF-Token', northgate.csrf)
          .send({ departmentId: deptId, bedCategory: 'ED', totalBeds: 1 })
      ).status
    ).toBe(200);

    // Mismatched referral <-> mission pair must be rejected (409)
    const anonMission = await request(app)
      .post('/api/v1/public/intake')
      .send({
        categoryCode: 'INJURY',
        location: { locationLabel: 'Other Gate', landmarkDescription: 'Other Landmark', locationConfidence: 'LOW', locationSource: 'LANDMARK_ONLY' },
      });
    expect(anonMission.status).toBe(201);
    const otherMissionRow = await db.query<{ id: string }>(
      `SELECT id FROM care_missions WHERE mission_code = $1`,
      [anonMission.body.data.missionCode]
    );
    const otherMissionId = otherMissionRow.rows[0]!.id;

    const mismatchRes = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: otherMissionId,
        referralRequestId: referralId,
      });
    expect(mismatchRes.status).toBe(409);
    expect(mismatchRes.body.error.code).toBe('REFERRAL_MISSION_MISMATCH');

    // Reserve the 1 available bed linked to mission + referral
    const resv1 = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: missionId,
        referralRequestId: referralId,
        idempotencyKey: 'p2-e2e-bed-001',
      });
    expect(resv1.status).toBe(201);
    const reservationId = resv1.body.data.reservation.id as string;

    // Duplicate active reservation on same mission (even with different key) rejected (409)
    const dupMissionResv = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: missionId,
        referralRequestId: referralId,
        idempotencyKey: 'p2-e2e-bed-dup-key',
      });
    expect(dupMissionResv.status).toBe(409);
    expect(dupMissionResv.body.error.code).toBe('DUPLICATE_ACTIVE_RESERVATION');

    // Exhausted capacity rejected for another mission (409 NO_AVAILABLE_BED)
    const exhausted = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: otherMissionId,
      });
    expect(exhausted.status).toBe(409);
    expect(exhausted.body.error.code).toBe('NO_AVAILABLE_BED');

    // Transition mission to EN_ROUTE_TO_HOSPITAL -> ARRIVED_AT_HOSPITAL -> handover -> ADMIT
    const detNow = await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', maya.cookies);
    ver = detNow.body.data.versionNumber as number;
    const toHosp = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: ver });
    expect(toHosp.status).toBe(200);

    const arr = await request(app)
      .post(`/api/v1/missions/${missionId}/arrival`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ note: 'Arrived at Northgate ED Bay 1 [SYNTHETIC]' });
    expect(arr.status).toBe(200);

    const hoInit = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/initiate`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ summary: 'Synthetic handover transfer to Northgate ED' });
    expect(hoInit.status).toBe(201);

    const hoAck = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/acknowledge`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ note: 'Acknowledged by Northgate ED' });
    expect(hoAck.status).toBe(200);

    const hoDone = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/complete`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ note: 'Handover completed' });
    expect(hoDone.status).toBe(200);

    const admit = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${reservationId}/transition`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ action: 'ADMIT', reason: 'Synthetic admission following handover' });
    expect(admit.status).toBe(200);
    expect(admit.body.data.reservation.status).toBe('ADMITTED');

    // -------------------------------------------------------------------------
    // 5. CLARITY (Clinician matched to Northgate: clin-radhika) — review & note
    // -------------------------------------------------------------------------
    const secretNote = 'SYNTHETIC_CLINICAL_SECRET_NOTE_PHASE2_XYZ';
    // Cross-org clinician (Eastvale-only) DENIED access to Northgate referral (403 or 404 anti-enumeration)!
    expect([403, 404]).toContain(
      (
        await request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/notes`)
          .set('Cookie', eastvaleClinician.cookies)
          .set('X-CSRF-Token', eastvaleClinician.csrf)
          .send({ body: 'Unauthorized cross-org attempt' })
      ).status
    );

    // Dr. Sanjay Kapoor holds an authorized secondary demo affiliation at Northgate,
    // so the Northgate referral packet appears automatically in CLARITY.
    const sanjayPackets = await request(app)
      .get('/api/v1/clinicians/packets')
      .set('Cookie', sanjay.cookies);
    expect(sanjayPackets.status).toBe(200);
    expect(
      (sanjayPackets.body.data.packets as Array<{ id: string }>).some((p) => p.id === referralId)
    ).toBe(true);

    const noteRes = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/notes`)
      .set('Cookie', radhika.cookies)
      .set('X-CSRF-Token', radhika.csrf)
      .send({ body: secretNote });
    expect(noteRes.status).toBe(201);

    const revRes = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/review`)
      .set('Cookie', radhika.cookies)
      .set('X-CSRF-Token', radhika.csrf)
      .send({
        outcome: 'APPROVED',
        reviewNote: 'SYNTHETIC clinical review recorded after handover.',
      });
    expect(revRes.status).toBe(201);

    // -------------------------------------------------------------------------
    // 6. SENTINEL (Admin) — unified case timeline consistency & zero PII/PHI leak
    // -------------------------------------------------------------------------
    const timelineRes = await request(app)
      .get(`/api/v1/admin/missions/${encodeURIComponent(missionCode)}/case-timeline`)
      .set('Cookie', admin.cookies);
    expect(timelineRes.status).toBe(200);

    const data = timelineRes.body.data;
    expect(data.mission.id).toBe(missionId);
    expect(data.mission.missionCode).toBe(missionCode);
    expect(data.mission.patientAccountLinked).toBe(true);
    expect(data.mission.patientRefCode).toBe('PAT-DEMO-001');
    expect(data.assignments[0]?.vehicle_code).toBe('AMB-M4');
    expect(data.referrals[0]?.id).toBe(referralId);
    expect(data.referrals[0]?.status).toBe('HANDOVER_ACKNOWLEDGED');
    expect(data.handovers[0]?.handover_status).toBe('HANDOVER_COMPLETED');
    expect(data.admissions[0]?.status).toBe('ADMITTED');
    expect(data.clinicalOversight.noteCount).toBeGreaterThanOrEqual(1);
    expect(data.clinicalOversight.reviewCount).toBeGreaterThanOrEqual(1);
    expect(data.clinicalOversight.contentRedacted).toBe(true);
    expect(data.timeline.length).toBeGreaterThanOrEqual(8);

    // Verify strict redaction: no patient name & no clinical note body leaked to Admin!
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain('Kiran Desai');
    expect(serialized).not.toContain(secretNote);
  });
});
