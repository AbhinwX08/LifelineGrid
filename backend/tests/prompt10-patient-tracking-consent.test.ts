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
import {
  classifyPatientLocationFreshness,
  dispatchConsentedFamilyNotifications,
  translateMissionStateForPatient,
} from '../src/modules/patients/patient-coordination.service.js';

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
  return { cookies: getCookies(res), csrf: String(res.body.data?.csrfToken ?? '') };
}

describe('Prompt 10 — Patient Tracking, Contacts, Consent, Notifications & Share Links', () => {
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

  it('classifies GPS freshness states and translates mission states cleanly', () => {
    const now = Date.now();
    expect(classifyPatientLocationFreshness(null, false, now).state).toBe('UNAVAILABLE');
    expect(classifyPatientLocationFreshness(null, true, now).state).toBe('UNKNOWN');
    expect(
      classifyPatientLocationFreshness(new Date(now - 20_000).toISOString(), true, now)
    ).toMatchObject({ state: 'LIVE', isLive: true });
    expect(
      classifyPatientLocationFreshness(new Date(now - 120_000).toISOString(), true, now)
    ).toMatchObject({ state: 'RECENT', isLive: false });
    expect(
      classifyPatientLocationFreshness(new Date(now - 240_000).toISOString(), true, now)
    ).toMatchObject({ state: 'AGING', isLive: false });
    expect(
      classifyPatientLocationFreshness(new Date(now - 900_000).toISOString(), true, now)
    ).toMatchObject({ state: 'STALE', isLive: false });

    expect(translateMissionStateForPatient('CREATED')).toBe('Request received');
    expect(translateMissionStateForPatient('MISSION_COMPLETED')).toBe('Mission completed');
    expect(translateMissionStateForPatient('EN_ROUTE_TO_PICKUP')).toBe('Ambulance en route');
  });

  it('enforces patient tracking, contact non-implied consent, revocation, share-link security, preferences & notification dedupe', async () => {
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Look up a mission owned by patient.kiran
    const mRes = await db.query<{ id: string; mission_code: string; tenant_id: string }>(
      `SELECT cm.id, cm.mission_code, cm.tenant_id
       FROM care_missions cm
       JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
       WHERE pp.user_id = $1
       LIMIT 1`,
      [SEED_IDS.userPatient1]
    );
    const mission = mRes.rows[0];
    expect(mission).toBeTruthy();

    // 1. Patient tracking projection
    const trackRes = await request(app)
      .get(`/api/v1/patients/me/missions/${mission!.id}/tracking`)
      .set('Cookie', patient.cookies);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.missionCode).toBe(mission!.mission_code);
    expect(trackRes.body.data.location.freshness).toBeDefined();
    expect(trackRes.body.data.disclaimer).toContain('112');

    // 2. Create emergency contact -> UNVERIFIED, no consent implied!
    const createRes = await request(app)
      .post('/api/v1/patients/me/contacts')
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({
        contactName: 'Riya Test Contact',
        relationship: 'Sister',
        contactReference: '+91-90000-00010',
        preferredLanguage: 'en',
        isPrimary: false,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.contact.verification_status).toBe('UNVERIFIED');
    expect(createRes.body.data.contact.consent_implied).toBe(false);
    const contactId = createRes.body.data.contact.id as string;

    // 3. No notification sent BEFORE consent is explicitly granted
    const preNotif = await dispatchConsentedFamilyNotifications(db, {
      tenantId: mission!.tenant_id,
      careMissionId: mission!.id,
      missionCode: mission!.mission_code,
      eventType: 'PRE_CONSENT_EVENT',
      requiredScope: 'AMBULANCE_ASSIGNED',
      safeTitle: 'Update',
      safeBody: 'Ambulance status updated.',
    });
    expect(preNotif.dispatched).toBe(0);

    // 4. Grant explicit scoped consent (AMBULANCE_ASSIGNED only — NOT AMBULANCE_LOCATION)
    const grantRes = await request(app)
      .post(`/api/v1/patients/me/contacts/${contactId}/consent`)
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ scopes: ['AMBULANCE_ASSIGNED'], status: 'GRANTED' });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.data.status).toBe('GRANTED');

    // Non-granted scope still sends 0 notifications
    const wrongScope = await dispatchConsentedFamilyNotifications(db, {
      tenantId: mission!.tenant_id,
      careMissionId: mission!.id,
      missionCode: mission!.mission_code,
      eventType: 'LOCATION_EVENT_TEST',
      requiredScope: 'AMBULANCE_LOCATION',
      safeTitle: 'Location',
      safeBody: 'Location updated.',
    });
    expect(wrongScope.dispatched).toBe(0);

    // Granted scope generates ONE deduplicated notification with honest UNAVAILABLE channel status
    const ok1 = await dispatchConsentedFamilyNotifications(db, {
      tenantId: mission!.tenant_id,
      careMissionId: mission!.id,
      missionCode: mission!.mission_code,
      eventType: 'AMB_ASSIGNED_TEST',
      requiredScope: 'AMBULANCE_ASSIGNED',
      safeTitle: 'Ambulance assigned',
      safeBody: 'An ambulance has been confirmed.',
    });
    expect(ok1.dispatched).toBe(1);
    expect(ok1.externalProviderConfigured).toBe(false);

    const okDup = await dispatchConsentedFamilyNotifications(db, {
      tenantId: mission!.tenant_id,
      careMissionId: mission!.id,
      missionCode: mission!.mission_code,
      eventType: 'AMB_ASSIGNED_TEST',
      requiredScope: 'AMBULANCE_ASSIGNED',
      safeTitle: 'Ambulance assigned',
      safeBody: 'An ambulance has been confirmed.',
    });
    expect(okDup.dispatched).toBe(0);
    expect(okDup.skipped).toBe(1);

    // 5. Revoke consent -> stops future notifications immediately
    const revokeCons = await request(app)
      .post(`/api/v1/patients/me/contacts/${contactId}/consent`)
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ scopes: ['AMBULANCE_ASSIGNED'], status: 'REVOKED' });
    expect(revokeCons.status).toBe(200);

    const afterRevoke = await dispatchConsentedFamilyNotifications(db, {
      tenantId: mission!.tenant_id,
      careMissionId: mission!.id,
      missionCode: mission!.mission_code,
      eventType: 'AMB_ASSIGNED_AFTER_REVOKE',
      requiredScope: 'AMBULANCE_ASSIGNED',
      safeTitle: 'Ambulance assigned',
      safeBody: 'Should not be generated after revocation.',
    });
    expect(afterRevoke.dispatched).toBe(0);

    // Verify notification history records UNAVAILABLE honestly
    const histRes = await request(app)
      .get(`/api/v1/patients/me/contacts/${contactId}/consent-history`)
      .set('Cookie', patient.cookies);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.verificationStatus).toBe('UNVERIFIED');
    expect(histRes.body.data.notifications.length).toBe(1);
    expect(histRes.body.data.notifications[0].delivery_status).toBe('UNAVAILABLE');

    // 6. Patient issues & revokes hashed family share link
    const linkRes = await request(app)
      .post(`/api/v1/patients/me/missions/${mission!.id}/share-link`)
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ ttlHours: 12 });
    expect(linkRes.status).toBe(201);
    const rawToken = String(linkRes.body.data.shareToken);
    const tokenId = String(linkRes.body.data.tokenId);

    // Valid token reads limited public family status
    const pubOk = await request(app).get('/api/v1/public/family/status').query({ token: rawToken });
    expect(pubOk.status).toBe(200);
    expect(pubOk.body.data.missionCode).toBe(mission!.mission_code);

    // Revoking token immediately blocks access (401)
    const revLink = await request(app)
      .post(`/api/v1/patients/me/share-links/${tokenId}/revoke`)
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({});
    expect(revLink.status).toBe(200);

    const pubRevoked = await request(app)
      .get('/api/v1/public/family/status')
      .query({ token: rawToken });
    expect(pubRevoked.status).toBe(401);

    // Invalid / guessed token fails (401)
    const pubGuess = await request(app)
      .get('/api/v1/public/family/status')
      .query({ token: 'lg_fam_not_a_real_token_guess' });
    expect(pubGuess.status).toBe(401);

    // 7. Communication preferences read & update with honest channel availability
    const prefGet = await request(app)
      .get('/api/v1/patients/me/notification-preferences')
      .set('Cookie', patient.cookies);
    expect(prefGet.status).toBe(200);
    expect(prefGet.body.data.channels.inApp).toBe('AVAILABLE');
    expect(prefGet.body.data.channels.sms).toBe('UNAVAILABLE');

    const prefPatch = await request(app)
      .patch('/api/v1/patients/me/notification-preferences')
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ preferredLanguage: 'hi', inAppEnabled: true });
    expect(prefPatch.status).toBe(200);
    expect(prefPatch.body.data.preferences.preferred_language).toBe('hi');

    // 8. Dispatcher cannot read or modify patient's private contact consent endpoint
    const dispConsent = await request(app)
      .get(`/api/v1/patients/me/contacts/${contactId}/consent-history`)
      .set('Cookie', dispatcher.cookies);
    expect(dispConsent.status).toBe(403);
  });
});
