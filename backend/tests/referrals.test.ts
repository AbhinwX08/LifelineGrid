import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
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

async function createTestMission(
  app: ReturnType<typeof createApp>,
  session: { cookies: string[]; csrf: string },
  label: string
) {
  const res = await request(app)
    .post('/api/v1/missions')
    .set('Cookie', session.cookies)
    .set('X-CSRF-Token', session.csrf)
    .send({
      categoryCode: 'CARDIAC_EVENT',
      jurisdictionCode: 'IN-DEMO-01',
      source: 'DISPATCHER_ASSISTED',
      location: {
        locationLabel: label,
        landmarkDescription: 'Synthetic Hospital Referral Test Landmark',
        latitude: 12.978,
        longitude: 77.62,
        locationConfidence: 'HIGH',
        locationSource: 'DEVICE_GPS',
        isRuralArea: false,
      },
    });
  expect(res.status).toBe(201);
  return res.body.data.mission.id as string;
}

describe('Prompt 07: Hospital Acceptance & Closed-Loop Referral Orchestration', () => {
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

  it('Scenario 1 & 7: separates capability truth from capacity confirmation, requires explicit hospital acceptance, and notifies idempotently', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    const missionId = await createTestMission(app, disp, 'Scenario 1 Acceptance [TEST]');

    // Hospital destination shortlist distinguishes capability truth vs unconfirmed/stale capacity
    const shortlistRes = await request(app)
      .get(`/api/v1/missions/${missionId}/hospitals/recommendations`)
      .set('Cookie', disp.cookies);
    expect(shortlistRes.status).toBe(200);
    const hospitals = shortlistRes.body.data.hospitals as Array<any>;
    const rvItem = hospitals.find((h) => h.hospitalId === SEED_IDS.hospRiverview);
    const oakItem = hospitals.find((h) => h.hospitalId === SEED_IDS.hospOakridge);
    expect(rvItem).toBeTruthy();
    expect(rvItem.isSimulatedEta).toBe(true);
    expect(rvItem.etaSource).toBe('SIMULATED_HAVERSINE_FALLBACK');
    // SIM_CLOCK expired -> capacity MUST honestly be UNCONFIRMED, not faked available!
    expect(rvItem.capacityConfirmationState).toBe('UNCONFIRMED');
    expect(oakItem.capabilityTruthState).toBe('UNKNOWN_CAPABILITY');

    // Create referral with idempotency key -> ALWAYS starts PENDING (never ACCEPTED!)
    const idem = 'idem-ref-scenario1-001';
    const createRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospRiverview,
        requiredCapabilityCode: 'CRITICAL_CARE',
        requiredSetupTags: ['CRITICAL_CARE'],
        idempotencyKey: idem,
      });
    expect(createRes.status).toBe(201);
    const referralId = createRes.body.data.referral.id as string;
    expect(createRes.body.data.referral.status).toBe('PENDING');
    expect(createRes.body.data.referral.acceptedAt).toBeNull();
    expect(createRes.body.data.referral.capacityConfirmationState).toBe('UNCONFIRMED');

    // Repeated request with same idempotencyKey and identical logical payload deduplicates safely
    const retryRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospRiverview,
        requiredCapabilityCode: 'CRITICAL_CARE',
        requiredSetupTags: ['CRITICAL_CARE'],
        idempotencyKey: idem,
      });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.deduplicated).toBe(true);

    // Duplicate active referral to same hospital without idempotency key is blocked (409)
    const dupRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospRiverview });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_ACTIVE_REFERRAL');

    // RBAC: Dispatcher and Patient CANNOT accept on behalf of a hospital
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${referralId}/accept`)
          .set('Cookie', disp.cookies)
          .set('X-CSRF-Token', disp.csrf)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${referralId}/accept`)
          .set('Cookie', patient.cookies)
          .set('X-CSRF-Token', patient.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Receiving hospital sees referral in its own queue & explicitly accepts (keeping capacity UNCONFIRMED!)
    const incomingRes = await request(app)
      .get(`/api/v1/hospitals/${SEED_IDS.hospRiverview}/incoming-referrals?status=PENDING`)
      .set('Cookie', riverview.cookies);
    expect(incomingRes.status).toBe(200);
    expect(incomingRes.body.data.referrals.some((r: any) => r.id === referralId)).toBe(true);

    const acceptRes = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        receivingInstructions: 'ED Bay 2 ready for intake.',
        capacityConfirmationState: 'UNCONFIRMED',
      });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.referral.status).toBe('ACCEPTED');
    expect(acceptRes.body.data.referral.capacityConfirmationState).toBe('UNCONFIRMED');
    expect(acceptRes.body.data.referral.acceptedByUserId).toBe(SEED_IDS.userHospRiverview);

    // Check mission timeline records both referral_sent and referral_accepted
    const timelineRes = await request(app)
      .get(`/api/v1/missions/${missionId}/referral-timeline`)
      .set('Cookie', disp.cookies);
    expect(timelineRes.status).toBe(200);
    const evTypes = timelineRes.body.data.events.map((e: any) => e.event_type);
    expect(evTypes).toContain('referral_sent');
    expect(evTypes).toContain('referral_accepted');

    // Scenario 8: ETA update notifies hospital & preserves simulated flag
    const etaRes = await request(app)
      .post(`/api/v1/referrals/${referralId}/eta`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ etaMinSeconds: 480, etaMaxSeconds: 660, isSimulatedEta: true });
    expect(etaRes.status).toBe(200);
    expect(etaRes.body.data.referral.etaMinSeconds).toBe(480);
    expect(etaRes.body.data.referral.isSimulatedEta).toBe(true);

    // Verify hospital cannot be silently replaced once ACCEPTED
    const replaceBlocked = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
    expect(replaceBlocked.status).toBe(409);
    expect(replaceBlocked.body.error.code).toBe('ACCEPTED_REFERRAL_EXISTS');
  });

  it('Scenario 2, 5 & 10: enforces hospital isolation (IDOR), decline with structured reason, and preserves full alternative referral history', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');

    const missionId = await createTestMission(app, disp, 'Scenario 2 Decline & Alt [TEST]');

    const ref1Res = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
    expect(ref1Res.status).toBe(201);
    const ref1Id = ref1Res.body.data.referral.id as string;

    // Scenario 5 IDOR: Riverview MUST NOT view, list, or act on Northgate's referral
    expect(
      (
        await request(app)
          .get(`/api/v1/hospitals/${SEED_IDS.hospNorthgate}/incoming-referrals`)
          .set('Cookie', riverview.cookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/referrals/${ref1Id}`)
          .set('Cookie', riverview.cookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${ref1Id}/accept`)
          .set('Cookie', riverview.cookies)
          .set('X-CSRF-Token', riverview.csrf)
          .send({})
      ).status
    ).toBe(403);

    // OTHER reason without explanation must fail validation (400)
    const badDecline = await request(app)
      .post(`/api/v1/referrals/${ref1Id}/decline`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({ declineReasonCode: 'OTHER' });
    expect(badDecline.status).toBe(400);

    // Valid structured decline preserves original referral in history
    const decRes = await request(app)
      .post(`/api/v1/referrals/${ref1Id}/decline`)
      .set('Cookie', northgate.cookies)
      .set('X-CSRF-Token', northgate.csrf)
      .send({
        declineReasonCode: 'SERVICE_NOT_AVAILABLE',
        explanation: 'Cardiac unit undergoing scheduled shutdown.',
      });
    expect(decRes.status).toBe(200);
    expect(decRes.body.data.referral.status).toBe('DECLINED');
    expect(decRes.body.data.referral.declineReasonCode).toBe('SERVICE_NOT_AVAILABLE');

    // Scenario 10: Dispatcher creates alternative referral to Riverview — both stay auditable!
    const ref2Res = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospRiverview });
    expect(ref2Res.status).toBe(201);
    const ref2Id = ref2Res.body.data.referral.id as string;
    expect(ref2Res.body.data.referral.attemptSequence).toBe(2);

    const acc2 = await request(app)
      .post(`/api/v1/referrals/${ref2Id}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ capacityConfirmationState: 'CONFIRMED_AVAILABLE' });
    expect(acc2.status).toBe(200);

    const timeline = await request(app)
      .get(`/api/v1/missions/${missionId}/referral-timeline`)
      .set('Cookie', disp.cookies);
    expect(timeline.status).toBe(200);
    expect(timeline.body.data.referrals.length).toBe(2);
    expect(timeline.body.data.referrals[0].status).toBe('DECLINED');
    expect(timeline.body.data.referrals[1].status).toBe('ACCEPTED');
  });

  it('Scenario 3, 4, 6 & 9: handles clarification (no auto-accept), expiry, concurrent version conflict, and cancellation', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const hospAdmin = await loginAs(app, 'hospital.admin@demo.lifeline.test');

    // Scenario 3: Clarification loop NEVER silently accepts
    const m3 = await createTestMission(app, disp, 'Scenario 3 Clarification [TEST]');
    const r3 = (
      await request(app)
        .post(`/api/v1/missions/${m3}/referrals`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview })
    ).body.data.referral;

    const clarReq = await request(app)
      .post(`/api/v1/referrals/${r3.id}/request-clarification`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ question: 'Please confirm ambulance unit ID and oxygen setup.' });
    expect(clarReq.status).toBe(200);
    expect(clarReq.body.data.referral.status).toBe('NEEDS_CLARIFICATION');

    const clarAns = await request(app)
      .post(`/api/v1/referrals/${r3.id}/respond-clarification`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ responseText: 'Unit AMB-C3 with verified oxygen cylinder.' });
    expect(clarAns.status).toBe(200);
    // Still PENDING — NOT auto-accepted!
    expect(clarAns.body.data.referral.status).toBe('PENDING');

    // Scenario 6: Stale expectedVersion detects concurrent hospital modification
    const staleVersion = clarAns.body.data.referral.versionNumber;
    const firstAcc = await request(app)
      .post(`/api/v1/referrals/${r3.id}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ expectedVersion: staleVersion });
    expect(firstAcc.status).toBe(200);

    const secondAcc = await request(app)
      .post(`/api/v1/referrals/${r3.id}/accept`)
      .set('Cookie', hospAdmin.cookies)
      .set('X-CSRF-Token', hospAdmin.csrf)
      .send({ expectedVersion: staleVersion });
    expect(secondAcc.status).toBe(409);

    // Scenario 4: Expired referral cannot be accepted
    const m4 = await createTestMission(app, disp, 'Scenario 4 Expiry [TEST]');
    const r4 = (
      await request(app)
        .post(`/api/v1/missions/${m4}/referrals`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview })
    ).body.data.referral;
    await db.query(
      `UPDATE referral_requests SET expires_at = $2 WHERE id = $1`,
      [r4.id, new Date(Date.now() - 60_000).toISOString()]
    );
    const expAccept = await request(app)
      .post(`/api/v1/referrals/${r4.id}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({});
    expect(expAccept.status).toBe(409);
    expect(expAccept.body.error.code).toBe('REFERRAL_EXPIRED');

    // Scenario 9: Cancellation preserves history and blocks later acceptance
    const m9 = await createTestMission(app, disp, 'Scenario 9 Cancel [TEST]');
    const r9 = (
      await request(app)
        .post(`/api/v1/missions/${m9}/referrals`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview })
    ).body.data.referral;

    const cancelRes = await request(app)
      .post(`/api/v1/referrals/${r9.id}/cancel`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ reason: 'Mission redirected to closer stabilized unit.' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.referral.status).toBe('CANCELLED');

    const lateAcc = await request(app)
      .post(`/api/v1/referrals/${r9.id}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({});
    expect(lateAcc.status).toBe(409);
    expect(lateAcc.body.error.code).toBe('INVALID_REFERRAL_STATE');
  });
});
