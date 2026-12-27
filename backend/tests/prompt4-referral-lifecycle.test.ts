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
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

async function createMission(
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
        landmarkDescription: 'Prompt 4 Test Landmark',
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

describe('Prompt 4 — Complete Referral Lifecycle, Atomic Bed-Reserved Acceptance & Versioned Care Offers', () => {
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

  it('supports acknowledge-receipt, start-review, versioned care offers (non-clinical-order), acknowledge, withdraw & RBAC', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const city = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    const missionId = await createMission(app, disp, 'Care Offer Workflow [P4]');

    const createRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospRiverview,
        requiredCapabilityCode: 'CRITICAL_CARE',
      });
    expect(createRes.status).toBe(201);
    const referralId = createRes.body.data.referral.id as string;

    // Wrong hospital cannot acknowledge receipt or submit care offer
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${referralId}/acknowledge-receipt`)
          .set('Cookie', city.cookies)
          .set('X-CSRF-Token', city.csrf)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${referralId}/care-offers`)
          .set('Cookie', city.cookies)
          .set('X-CSRF-Token', city.csrf)
          .send({
            proposedCarePathway: 'Unauthorized hospital attempt',
            preparationStatus: 'PREPARING',
            readinessState: 'ESTIMATED',
          })
      ).status
    ).toBe(403);

    // Receiving hospital acknowledges receipt & starts review
    const ackRec = await request(app)
      .post(`/api/v1/referrals/${referralId}/acknowledge-receipt`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ note: 'ED desk confirmed receipt.' });
    expect(ackRec.status).toBe(200);

    const revRes = await request(app)
      .post(`/api/v1/referrals/${referralId}/start-review`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ note: 'Duty coordinator reviewing packet.' });
    expect(revRes.status).toBe(200);

    // Care offer v1 submitted (with idempotency key)
    const offerV1 = await request(app)
      .post(`/api/v1/referrals/${referralId}/care-offers`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        status: 'SUBMITTED',
        availableSpecialty: 'Cardiology',
        proposedCarePathway: 'ED stabilization bay ready; duty cardiology team notified.',
        preparationStatus: 'PREPARING',
        readinessState: 'ESTIMATED',
        responsibleTeam: 'ED Team A',
        idempotencyKey: 'offer-v1-idem-p4',
      });
    expect(offerV1.status).toBe(201);
    expect(offerV1.body.data.offer.version_number).toBe(1);
    expect(offerV1.body.data.offer.is_clinical_order).toBe(false);

    // Duplicate idempotency key returns deduplicated 200
    const offerV1Dup = await request(app)
      .post(`/api/v1/referrals/${referralId}/care-offers`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        status: 'SUBMITTED',
        proposedCarePathway: 'ED stabilization bay ready; duty cardiology team notified.',
        preparationStatus: 'PREPARING',
        readinessState: 'ESTIMATED',
        idempotencyKey: 'offer-v1-idem-p4',
      });
    expect(offerV1Dup.status).toBe(200);
    expect(offerV1Dup.body.data.deduplicated).toBe(true);

    // Revise -> v2 created, v1 preserved immutably as REVISED
    const offerV2 = await request(app)
      .post(`/api/v1/referrals/${referralId}/care-offers`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        status: 'SUBMITTED',
        availableSpecialty: 'Interventional Cardiology',
        proposedCarePathway: 'Resus Bay 2 cleared; cath-lab standby confirmed (operational).',
        preparationStatus: 'READY',
        readinessState: 'CONFIRMED_OPERATIONAL',
        responsibleTeam: 'ED Resus + Cardiology',
      });
    expect(offerV2.status).toBe(201);
    const v2Id = offerV2.body.data.offer.id as string;
    expect(offerV2.body.data.offer.version_number).toBe(2);

    // Dispatcher acknowledges v2
    const ackOffer = await request(app)
      .post(`/api/v1/referrals/${referralId}/care-offers/${v2Id}/acknowledge`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf);
    expect(ackOffer.status).toBe(200);
    expect(ackOffer.body.data.offer.status).toBe('ACKNOWLEDGED');

    // Patient CANNOT read internal care-offer history
    expect(
      (
        await request(app)
          .get(`/api/v1/referrals/${referralId}/care-offers`)
          .set('Cookie', patient.cookies)
      ).status
    ).toBe(403);

    // History preserves BOTH v1 (REVISED) and v2 (ACKNOWLEDGED)
    const listRes = await request(app)
      .get(`/api/v1/referrals/${referralId}/care-offers`)
      .set('Cookie', disp.cookies);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.offers.length).toBe(2);
    expect(listRes.body.data.offers[0].version_number).toBe(2);
    expect(listRes.body.data.offers[1].status).toBe('REVISED');

    // Canonical referral.* domain events written with real monotonic sequence IDs
    const evs = await db.query<{ event_type: string; id: string }>(
      `SELECT event_type, id::text FROM domain_outbox_events
       WHERE care_mission_id = $1 AND event_type LIKE 'referral.%'
       ORDER BY id ASC`,
      [missionId]
    );
    const types = evs.rows.map((r) => r.event_type);
    expect(types).toEqual(
      expect.arrayContaining([
        'referral.received',
        'referral.review.started',
        'referral.care_offer.submitted',
        'referral.care_offer.revised',
        'referral.care_offer.acknowledged',
      ])
    );
    for (const r of evs.rows) {
      expect(BigInt(r.id)).toBeGreaterThan(0n);
    }

    // Hospital can withdraw v2 with reason
    const wdRes = await request(app)
      .post(`/api/v1/referrals/${referralId}/care-offers/${v2Id}/withdraw`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ reason: 'Updated bay assignment pending equipment reset.' });
    expect(wdRes.status).toBe(200);
    expect(wdRes.body.data.offer.status).toBe('WITHDRAWN');
  });

  it('atomically reserves bed on acceptance, rolls back on bed exhaustion, and enforces privacy-safe accepted-hospital view', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'Atomic Bed Accept [P4]');

    // Before acceptance -> accepted-hospital returns hasAcceptedHospital: false
    const beforeAcc = await request(app)
      .get(`/api/v1/missions/${missionId}/accepted-hospital`)
      .set('Cookie', disp.cookies);
    expect(beforeAcc.status).toBe(200);
    expect(beforeAcc.body.data.hasAcceptedHospital).toBe(false);

    const createRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospRiverview,
        requiredCapabilityCode: 'CRITICAL_CARE',
      });
    const referralId = createRes.body.data.referral.id as string;

    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [SEED_IDS.hospRiverview]
    );
    const deptId = deptRes.rows[0]!.id;

    // 1. Exhausted bed ledger (total=1, reserved=1) -> accept MUST fail (409) & ROLL BACK!
    await db.query(
      `INSERT INTO hospital_bed_ledger (
         id, tenant_id, hospital_id, department_id, bed_category, total_beds, reserved_beds, occupied_beds, is_synthetic
       ) VALUES ($1,$2,$3,$4,'ICU',1,1,0,TRUE)
       ON CONFLICT (hospital_id, department_id, bed_category)
       DO UPDATE SET total_beds = 1, reserved_beds = 1, occupied_beds = 0`,
      [crypto.randomUUID(), SEED_IDS.tenantDemo, SEED_IDS.hospRiverview, deptId]
    );

    const failAccept = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        reserveBed: true,
        departmentId: deptId,
        bedCategory: 'ICU',
        capacityConfirmationState: 'CONFIRMED_AVAILABLE',
      });
    expect(failAccept.status).toBe(409);
    expect(failAccept.body.error.code).toBe('NO_AVAILABLE_BED');

    // Verify rollback: referral is STILL PENDING (not ACCEPTED!)
    const stillPending = await db.query<{ status: string }>(
      `SELECT status FROM referral_requests WHERE id = $1`,
      [referralId]
    );
    expect(stillPending.rows[0]!.status).toBe('PENDING');

    // 2. Increase ledger capacity -> accept succeeds atomically and reserves exactly 1 bed
    await db.query(
      `UPDATE hospital_bed_ledger SET total_beds = 2, reserved_beds = 0, occupied_beds = 0
       WHERE hospital_id = $1 AND department_id = $2 AND bed_category = 'ICU'`,
      [SEED_IDS.hospRiverview, deptId]
    );

    const okAccept = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        reserveBed: true,
        departmentId: deptId,
        bedCategory: 'ICU',
        receivingInstructions: 'Bring patient directly to ED Bay 2.',
        capacityConfirmationState: 'CONFIRMED_AVAILABLE',
        reservationIdempotencyKey: `idem-bed-accept-${referralId}`,
      });
    expect(okAccept.status).toBe(200);
    expect(okAccept.body.data.referral.status).toBe('ACCEPTED');

    const ledgerAfter = await db.query<{ reserved_beds: number }>(
      `SELECT reserved_beds FROM hospital_bed_ledger
       WHERE hospital_id = $1 AND department_id = $2 AND bed_category = 'ICU'`,
      [SEED_IDS.hospRiverview, deptId]
    );
    expect(ledgerAfter.rows[0]!.reserved_beds).toBe(1);

    // Canonical referral.accepted event carries bedReservationId
    const evAcc = await db.query<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM domain_outbox_events
       WHERE care_mission_id = $1 AND event_type = 'referral.accepted'
       ORDER BY id DESC LIMIT 1`,
      [missionId]
    );
    expect(evAcc.rows[0]!.payload['bedReservationId']).toBeTruthy();

    // Dispatcher sees full accepted-hospital details
    const afterAccDisp = await request(app)
      .get(`/api/v1/missions/${missionId}/accepted-hospital`)
      .set('Cookie', disp.cookies);
    expect(afterAccDisp.status).toBe(200);
    expect(afterAccDisp.body.data.hasAcceptedHospital).toBe(true);
    expect(afterAccDisp.body.data.acceptedHospital.receivingInstructions).toBe(
      'Bring patient directly to ED Bay 2.'
    );

    // Link patient Kiran to this mission and verify minimal privacy-safe patient view
    const patProfile = await db.query<{ id: string }>(
      `SELECT id FROM patient_profiles WHERE user_id = $1 LIMIT 1`,
      [SEED_IDS.userPatient1]
    );
    if (patProfile.rows[0]) {
      await db.query(`UPDATE care_missions SET patient_profile_id = $1 WHERE id = $2`, [
        patProfile.rows[0].id,
        missionId,
      ]);
      const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      const patView = await request(app)
        .get(`/api/v1/missions/${missionId}/accepted-hospital`)
        .set('Cookie', patient.cookies);
      expect(patView.status).toBe(200);
      expect(patView.body.data.hasAcceptedHospital).toBe(true);
      expect(patView.body.data.acceptedHospital.hospitalName).toContain('Riverview');
      expect(patView.body.data.acceptedHospital.receivingInstructions).toBeUndefined();
      expect(patView.body.data.acceptedHospital.preliminaryCareOffer).toBeUndefined();
    }
  });
});
