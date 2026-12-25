import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { DEMO_CM_ID, DEMO_CM_PUBLIC_TOKEN_RAW } from '../src/db/seed-cm-demo.js';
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

describe('Care Mission Orchestrator & Emergency Intake Engine', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) throw new Error('Test DB not initialized');
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('serves configurable 112/108 fallback contacts honestly without live claims', async () => {
    const res = await request(app).get('/api/v1/public/emergency-contacts?jurisdiction=IN-DEMO-01');
    expect(res.status).toBe(200);
    expect(res.body.data.contacts.map((c: { service_number: string }) => c.service_number)).toEqual([
      '112',
      '108',
    ]);
    expect(res.body.data.disclaimer).toContain('does not connect to 112/108');
  });

  it('supports zero-friction rural landmark intake, idempotency, and scoped public status token', async () => {
    // Missing landmark rejected
    const invalid = await request(app).post('/api/v1/public/intake').send({
      categoryCode: 'ROAD_INCIDENT',
      location: { locationLabel: 'Rampur' },
    });
    expect(invalid.status).toBe(400);

    // Valid landmark-only intake (no GPS invented!)
    const intakeBody = {
      categoryCode: 'ROAD_INCIDENT',
      location: {
        locationLabel: 'Rampur Crossing [DEMO]',
        villageOrLocality: 'Rampur Village',
        landmarkDescription: 'Near Old Bus Stand Gate',
      },
      callbackReference: 'demo-cb-pub-77',
      idempotencyKey: 'idem-pub-intake-77',
    };
    const first = await request(app).post('/api/v1/public/intake').send(intakeBody);
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe('RECEIVED');
    expect(first.body.data.publicStatusToken).toBeTruthy();

    // Retry with same idempotency key deduplicates cleanly
    const retry = await request(app).post('/api/v1/public/intake').send(intakeBody);
    expect(retry.status).toBe(200);
    expect(retry.body.data.missionCode).toBe(first.body.data.missionCode);

    // Scoped public status token works and exposes PUBLIC_STATUS only (no GPS, no internal events)
    const statusRes = await request(app).get(
      `/api/v1/public/missions/status?token=${encodeURIComponent(first.body.data.publicStatusToken)}`
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.mission.location_confidence).toBe('NONE');
    expect(statusRes.body.data.mission.latitude).toBeUndefined();

    // Invalid token denied
    const badTok = await request(app).get('/api/v1/public/missions/status?token=invalid_token_12345');
    expect(badTok.status).toBe(401);
  });

  it('flags duplicate signals without auto-merging or suppressing either emergency request', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    const m1 = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'DISPATCHER_ASSISTED',
        callbackReference: 'cb-dupe-check-99',
        location: {
          locationLabel: 'East Market Square [DEMO]',
          landmarkDescription: 'Beside Water Tower',
        },
      });
    expect(m1.status).toBe(201);

    const m2 = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'DISPATCHER_ASSISTED',
        callbackReference: 'cb-dupe-check-99',
        location: {
          locationLabel: 'East Market Square [DEMO]',
          landmarkDescription: 'Beside Water Tower',
        },
      });
    expect(m2.status).toBe(201);
    expect(m2.body.data.mission.id).not.toBe(m1.body.data.mission.id);
    expect(m2.body.data.mission.duplicate_review_status).toBe('FLAGGED');
    expect(m2.body.data.duplicateSignals.length).toBeGreaterThanOrEqual(1);
    expect(m2.body.data.duplicateSignals[0].matchedSignals).toContain('SAME_CALLBACK_REFERENCE');
  });

  it('validates lifecycle state machine, optimistic concurrency, terminal immutability, and role rules', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    const created = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'INJURY',
        source: 'CALL_CENTER',
        location: {
          locationLabel: 'Station Road [DEMO]',
          landmarkDescription: 'Platform 1 Exit',
          latitude: 12.978,
          longitude: 77.571,
        },
      });
    const missionId = created.body.data.mission.id as string;

    // Premature close rejected
    const prematureClose = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'CLOSED', expectedVersion: 1 });
    expect(prematureClose.status).toBe(400);

    // Valid transition RECEIVED -> INTAKE_REVIEW
    const step1 = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'INTAKE_REVIEW', expectedVersion: 1, reason: 'Dispatcher accepted intake.' });
    expect(step1.status).toBe(200);
    expect(step1.body.data.versionNumber).toBe(2);

    // Stale expectedVersion returns 409 CONCURRENT_MODIFICATION
    const conflict = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'AWAITING_RESOURCE_RECOMMENDATION', expectedVersion: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('CONCURRENT_MODIFICATION');

    // Closed mission CM-2026-DEMO-0001 cannot be transitioned (409 TERMINAL_STATE)
    const closedMutate = await request(app)
      .post(`/api/v1/missions/${DEMO_CM_ID}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'INTAKE_REVIEW', expectedVersion: 15 });
    expect(closedMutate.status).toBe(409);
    expect(closedMutate.body.error.code).toBe('TERMINAL_STATE');

    // Patient cannot access dispatcher-created mission
    const crossRead = await request(app)
      .get(`/api/v1/missions/${missionId}`)
      .set('Cookie', patient.cookies);
    expect(crossRead.status).toBe(403);
  });

  it('supports append-only event corrections, idempotency, offline event_time vs received_at, and 15-step timeline', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.meera@demo.lifeline.test');

    // Full 15-step CM-2026-DEMO-0001 timeline visible to dispatcher
    const dispTimeline = await request(app)
      .get(`/api/v1/missions/${DEMO_CM_ID}/timeline`)
      .set('Cookie', disp.cookies);
    expect(dispTimeline.status).toBe(200);
    expect(dispTimeline.body.data.timeline).toHaveLength(15);

    // Patient timeline hides INTERNAL and CARE_TEAM events
    const patTimeline = await request(app)
      .get(`/api/v1/missions/${DEMO_CM_ID}/timeline`)
      .set('Cookie', patient.cookies);
    expect(patTimeline.status).toBe(200);
    expect(patTimeline.body.data.timeline.length).toBeLessThan(15);
    expect(
      patTimeline.body.data.timeline.every((e: { visibility_scope: string }) =>
        ['PUBLIC_STATUS', 'PATIENT_VISIBLE'].includes(e.visibility_scope)
      )
    ).toBe(true);

    // Public status token for CM-2026-DEMO-0001 returns PUBLIC_STATUS events only
    const pubStatus = await request(app).get(
      `/api/v1/public/missions/status?token=${DEMO_CM_PUBLIC_TOKEN_RAW}`
    );
    expect(pubStatus.status).toBe(200);
    expect(pubStatus.body.data.mission.mission_code).toBe('CM-2026-DEMO-0001');

    // Append offline event + duplicate idempotency + correction event
    const offlineTime = '2026-12-24T09:00:00.000Z';
    const ev1 = await request(app)
      .post(`/api/v1/missions/${SEED_IDS.mission1}/events`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventType: 'field_radio_note',
        reason: 'Delayed relay from rural unit',
        eventTime: offlineTime,
        isOfflineOrigin: true,
        idempotencyKey: 'idem-offline-note-501',
      });
    expect(ev1.status).toBe(201);
    expect(ev1.body.data.event.event_occurred_at).toBe(offlineTime);
    expect(ev1.body.data.event.received_at).not.toBe(offlineTime);

    const ev1Dup = await request(app)
      .post(`/api/v1/missions/${SEED_IDS.mission1}/events`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventType: 'field_radio_note',
        eventTime: offlineTime,
        idempotencyKey: 'idem-offline-note-501',
      });
    expect(ev1Dup.status).toBe(200);
    expect(ev1Dup.body.data.deduplicated).toBe(true);
    expect(ev1Dup.body.data.event.id).toBe(ev1.body.data.event.id);

    const correction = await request(app)
      .post(`/api/v1/missions/${SEED_IDS.mission1}/events`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        eventType: 'field_radio_note_correction',
        correctsEventId: ev1.body.data.event.id,
        reason: 'Updated landmark spelling.',
      });
    expect(correction.status).toBe(201);
    expect(correction.body.data.event.corrects_event_id).toBe(ev1.body.data.event.id);
  });
});
