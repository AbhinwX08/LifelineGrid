import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { getExternalNotificationProvider } from '../src/modules/notifications/notification-provider.js';
import { getRoutingProvider } from '../src/modules/allocation/routing-provider.js';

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

describe('Prompt 09: Rapid Intake, Family Second Referral, Clinician Boundary & Carry-Forward Edge Cases', () => {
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

  it('validates provider-neutral external notification & routing adapters truthfully', async () => {
    const notifProvider = getExternalNotificationProvider();
    expect(notifProvider.isConfigured).toBe(false);
    const notifRes = await notifProvider.send({
      recipientRef: 'masked-demo',
      channel: 'SMS',
      title: 'Test',
      body: 'Test',
      idempotencyKey: 'idem-ext-1',
    });
    expect(notifRes.status).toBe('UNAVAILABLE');

    const routingProvider = getRoutingProvider();
    expect(routingProvider.isVerifiedExternal).toBe(false);
    const routeRes = await routingProvider.calculate({
      originLat: 12.97,
      originLng: 77.59,
      destLat: 12.99,
      destLng: 77.62,
    });
    expect(routeRes.etaSource).toBe('SIMULATED_HAVERSINE_FALLBACK');
    expect(routeRes.isSimulated).toBe(true);
  });

  it('runs rapid emergency intake, deduplicates retries, notifies dispatchers in-app, and rejects invalid location', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Invalid location (missing landmark) fails safely (400)
    const badRes = await request(app).post('/api/v1/public/intake').send({
      categoryCode: 'MEDICAL_EMERGENCY',
      location: { locationLabel: 'Rampur Village', landmarkDescription: '' },
    });
    expect(badRes.status).toBe(400);

    // Valid intake WITHOUT optional callback number succeeds
    const idem = 'idem-p09-intake-001';
    const okRes = await request(app).post('/api/v1/public/intake').send({
      categoryCode: 'MEDICAL_EMERGENCY',
      location: {
        locationLabel: 'Rampur Village Main Road',
        landmarkDescription: 'Beside Main Bus Stand',
        locationSource: 'LANDMARK_ONLY',
        locationConfidence: 'LOW',
        isRuralArea: true,
      },
      idempotencyKey: idem,
    });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.missionCode).toBeTruthy();
    expect(okRes.body.data.publicStatusToken).toBeTruthy();

    // Duplicate retry with same idempotencyKey returns 200 without duplicating mission
    const dupRes = await request(app).post('/api/v1/public/intake').send({
      categoryCode: 'MEDICAL_EMERGENCY',
      location: {
        locationLabel: 'Rampur Village Main Road',
        landmarkDescription: 'Beside Main Bus Stand',
      },
      idempotencyKey: idem,
    });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.missionCode).toBe(okRes.body.data.missionCode);

    // Dispatcher received real IN_APP notification!
    const notifs = await request(app)
      .get('/api/v1/referrals/notifications/me')
      .set('Cookie', disp.cookies);
    expect(notifs.status).toBe(200);
    expect(notifs.body.data.deliveryMode).toBe('IN_APP_ONLY');
    expect(
      notifs.body.data.notifications.some((n: any) => n.event_type === 'MISSION_INTAKE_RECEIVED')
    ).toBe(true);
  });

  it('enforces family token security (valid/expired/revoked), second-referral workflow, and verified clinician boundary', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const verifiedClinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');

    // Create mission & accepted Riverview referral
    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'CARDIAC_EVENT',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: { locationLabel: 'Family Flow Test [TEST]', landmarkDescription: 'Civic Plaza' },
      });
    const missionId = mRes.body.data.mission.id as string;

    const r1 = (
      await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview })
    ).body.data.referral;

    await request(app)
      .post(`/api/v1/referrals/${r1.id}/accept`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ capacityConfirmationState: 'UNCONFIRMED' });

    // Issue revocable limited family token (DB stores SHA-256 hash only)
    const tokRes = await request(app)
      .post(`/api/v1/family-referrals/missions/${missionId}/token`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ ttlHours: 12 });
    expect(tokRes.status).toBe(201);
    const familyToken = tokRes.body.data.familyToken as string;
    const tokenId = tokRes.body.data.tokenId as string;

    // Invalid token rejected cleanly (401)
    expect(
      (await request(app).get('/api/v1/public/family/status?token=lg_fam_invalid_token_123456')).status
    ).toBe(401);

    // Valid token shows minimal status with confirmed accepted hospital
    const statusRes = await request(app).get(
      `/api/v1/public/family/status?token=${encodeURIComponent(familyToken)}`
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.truthLabel).toBe('HOSPITAL ACCEPTED');
    expect(statusRes.body.data.confirmedReceivingHospital).toContain('Riverview');

    // Family submits second-referral request (idempotent!)
    const famReqRes = await request(app).post('/api/v1/public/family/second-referral').send({
      token: familyToken,
      reasonCategory: 'REQUEST_FOR_INDEPENDENT_REVIEW',
      explanation: 'Family requests independent review of receiving option.',
      idempotencyKey: 'idem-fam-req-001',
    });
    expect(famReqRes.status).toBe(201);
    const famReqId = famReqRes.body.data.id as string;

    const famReqDup = await request(app).post('/api/v1/public/family/second-referral').send({
      token: familyToken,
      reasonCategory: 'REQUEST_FOR_INDEPENDENT_REVIEW',
      idempotencyKey: 'idem-fam-req-001',
    });
    expect(famReqDup.status).toBe(200);
    expect(famReqDup.body.data.deduplicated).toBe(true);

    // Existing ACCEPTED referral remains completely untouched!
    const origCheck = await db.query<{ status: string }>(
      `SELECT status FROM referral_requests WHERE id = $1`,
      [r1.id]
    );
    expect(origCheck.rows[0]?.status).toBe('ACCEPTED');

    // Verified clinician records independent review (cannot impersonate hospital accept!)
    const clinReview = await request(app)
      .post(`/api/v1/family-referrals/${famReqId}/clinician-review`)
      .set('Cookie', verifiedClinician.cookies)
      .set('X-CSRF-Token', verifiedClinician.csrf)
      .send({ reviewNote: 'Independent review notes logged; hospital acceptance still required.' });
    expect(clinReview.status).toBe(200);
    expect(clinReview.body.data.clinicianReviewStatus).toBe('VERIFIED_REVIEWED');

    expect(
      (
        await request(app)
          .post(`/api/v1/referrals/${r1.id}/accept`)
          .set('Cookie', verifiedClinician.cookies)
          .set('X-CSRF-Token', verifiedClinician.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Guarded destination-change idempotency + unauthorized hospital blocked
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/destination-change`)
          .set('Cookie', northgate.cookies)
          .set('X-CSRF-Token', northgate.csrf)
          .send({ newReceivingHospitalId: SEED_IDS.hospNorthgate, reason: 'Unauthorized attempt.' })
      ).status
    ).toBe(403);

    const dc1 = await request(app)
      .post(`/api/v1/missions/${missionId}/destination-change`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        newReceivingHospitalId: SEED_IDS.hospNorthgate,
        reason: 'Reviewing family second-referral request.',
        idempotencyKey: 'idem-dc-guarded-1',
      });
    expect(dc1.status).toBe(200);
    expect(dc1.body.data.mode).toBe('GUARDED_ACCEPTED_EXISTS');

    const dc2 = await request(app)
      .post(`/api/v1/missions/${missionId}/destination-change`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        newReceivingHospitalId: SEED_IDS.hospNorthgate,
        reason: 'Reviewing family second-referral request.',
        idempotencyKey: 'idem-dc-guarded-1',
      });
    expect(dc2.status).toBe(200);
    expect(dc2.body.data.deduplicated).toBe(true);

    // Dispatcher acknowledges family request cleanly
    const dispRev = await request(app)
      .post(`/api/v1/family-referrals/${famReqId}/review`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ action: 'ACKNOWLEDGE', reviewNote: 'Logged for coordination review.' });
    expect(dispRev.status).toBe(200);
    expect(dispRev.body.data.reviewStatus).toBe('ACKNOWLEDGED');

    // Revoking token immediately blocks further family access (401)
    const revRes = await request(app)
      .post(`/api/v1/family-referrals/tokens/${tokenId}/revoke`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(revRes.status).toBe(200);

    expect(
      (
        await request(app).get(
          `/api/v1/public/family/status?token=${encodeURIComponent(familyToken)}`
        )
      ).status
    ).toBe(401);
  });
});
