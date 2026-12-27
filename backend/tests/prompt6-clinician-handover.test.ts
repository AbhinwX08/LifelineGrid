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

describe('Prompt 6 — Clinician Workflow, Evidence-Grounded Handover & Strict Role Boundaries', () => {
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

  it('returns evidence-grounded handover summary (missing fields labeled UNKNOWN/NOT_RECORDED), records explicit handover, emits canonical events & enforces role boundaries', async () => {
    const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    // Create a fresh mission + referral associated with clinician's org (City)
    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'CARDIAC_EVENT',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: {
          locationLabel: 'Prompt 6 Handover Test',
          landmarkDescription: 'Synthetic Clinic Transfer',
          latitude: 12.9712,
          longitude: 77.5905,
          locationConfidence: 'HIGH',
          locationSource: 'DEVICE_GPS',
          isRuralArea: false,
        },
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;

    const rRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospCity,
        requiredCapabilityCode: 'CRITICAL_CARE',
      });
    expect(rRes.status).toBe(201);
    const referralId = rRes.body.data.referral.id as string;

    // 1. Handover summary strictly reflects recorded facts (no fabricated allergies/meds!)
    const sumRes = await request(app)
      .get(`/api/v1/clinicians/packets/${referralId}/handover-summary`)
      .set('Cookie', clinician.cookies);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.clinicalFacts.allergies).toBe('UNKNOWN');
    expect(sumRes.body.data.clinicalFacts.medicationHistory).toBe('NOT_RECORDED');
    expect(sumRes.body.data.milestones).toEqual({
      referralAccepted: false,
      ambulanceArrived: false,
      handoverRecorded: false,
      admissionRecorded: false,
    });

    // 2. EXCEPTION_HANDOVER without exceptionReason rejected (400)
    const badExc = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/handover`)
      .set('Cookie', clinician.cookies)
      .set('X-CSRF-Token', clinician.csrf)
      .send({ handoverStatus: 'EXCEPTION_HANDOVER' });
    expect(badExc.status).toBe(400);

    // 3. Explicit ACKNOWLEDGED handover succeeds & keeps acceptance/arrival/admission distinct!
    const okHandover = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/handover`)
      .set('Cookie', clinician.cookies)
      .set('X-CSRF-Token', clinician.csrf)
      .send({
        handoverStatus: 'ACKNOWLEDGED',
        handoverNotes: 'Verbal summary completed with receiving ED coordinator.',
      });
    expect(okHandover.status).toBe(201);

    const sumAfter = await request(app)
      .get(`/api/v1/clinicians/packets/${referralId}/handover-summary`)
      .set('Cookie', clinician.cookies);
    expect(sumAfter.status).toBe(200);
    expect(sumAfter.body.data.milestones).toEqual({
      referralAccepted: false,
      ambulanceArrived: false,
      handoverRecorded: true,
      admissionRecorded: false,
    });

    // History returns immutable handover record
    const histRes = await request(app)
      .get(`/api/v1/clinicians/packets/${referralId}/handovers`)
      .set('Cookie', clinician.cookies);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.handovers.length).toBe(1);

    // Canonical domain events recorded with real monotonic sequence IDs
    const evs = await db.query<{ event_type: string; id: string }>(
      `SELECT event_type, id::text FROM domain_outbox_events
       WHERE care_mission_id = $1 AND event_type LIKE 'clinical.handover.%'
       ORDER BY id ASC`,
      [missionId]
    );
    expect(evs.rows.map((e) => e.event_type)).toEqual(
      expect.arrayContaining(['clinical.handover.created', 'clinical.handover.acknowledged'])
    );
    for (const r of evs.rows) {
      expect(BigInt(r.id)).toBeGreaterThan(0n);
    }

    // 4. Role boundaries: clinician CANNOT accept referrals or modify bed inventory!
    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${referralId}/accept`)
          .set('Cookie', clinician.cookies)
          .set('X-CSRF-Token', clinician.csrf)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/hospitals/me/beds/configure')
          .set('Cookie', clinician.cookies)
          .set('X-CSRF-Token', clinician.csrf)
          .send({ departmentId: SEED_IDS.hospCity, bedCategory: 'ICU', totalBeds: 10 })
      ).status
    ).toBe(403);

    // Patient CANNOT access clinician handover summary or record handover
    expect(
      (
        await request(app)
          .get(`/api/v1/clinicians/packets/${referralId}/handover-summary`)
          .set('Cookie', patient.cookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/handover`)
          .set('Cookie', patient.cookies)
          .set('X-CSRF-Token', patient.csrf)
          .send({ handoverStatus: 'ACKNOWLEDGED' })
      ).status
    ).toBe(403);
  });
});
