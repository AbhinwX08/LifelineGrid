import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';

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

describe('Clinician Workspace API (/api/v1/clinicians/*)', () => {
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

  it('denies unauthenticated and non-clinician roles from /clinicians/me/overview', async () => {
    expect((await request(app).get('/api/v1/clinicians/me/overview')).status).toBe(401);

    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/clinicians/me/overview').set('Cookie', pat.cookies)).status
    ).toBe(403);

    const hosp = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/clinicians/me/overview').set('Cookie', hosp.cookies)).status
    ).toBe(403);
  });

  it('returns clinician overview, packet detail, deterministic check, and enforces CSRF + version guard', async () => {
    const clin = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');

    const ov = await request(app)
      .get('/api/v1/clinicians/me/overview')
      .set('Cookie', clin.cookies);
    expect(ov.status).toBe(200);
    expect(ov.body.data.clinician.display_name).toContain('Sanjay');
    expect(ov.body.data.permissionSummary.canReview).toBe(true);
    expect(ov.body.data.integrations.aiAssistantConfigured).toBe(false);
    expect(ov.body.data.integrations.vitalsTelemetryConfigured).toBe(false);
    expect(ov.body.data.packets.length).toBeGreaterThan(0);

    const referralId = ov.body.data.packets[0].id as string;
    const currentVersion = ov.body.data.packets[0].version_number as number;

    // Fetch detailed packet
    const det = await request(app)
      .get(`/api/v1/clinicians/packets/${referralId}`)
      .set('Cookie', clin.cookies);
    expect(det.status).toBe(200);
    expect(det.body.data.packet.id).toBe(referralId);
    expect(det.body.data.deterministicSummary.aiProviderConfigured).toBe(false);
    expect(det.body.data.versions.length).toBeGreaterThan(0);

    // Missing CSRF on note must fail 403
    const noCsrfNote = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/notes`)
      .set('Cookie', clin.cookies)
      .send({ body: 'Attempted note without CSRF token.' });
    expect(noCsrfNote.status).toBe(403);

    // Append care-team note succeeds
    const noteOk = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/notes`)
      .set('Cookie', clin.cookies)
      .set('X-CSRF-Token', clin.csrf)
      .send({ body: 'Synthetic clinician coordination check complete.' });
    expect(noteOk.status).toBe(201);
    expect(noteOk.body.data.note.visibility_scope).toBe('CARE_TEAM');

    // Request clarification succeeds
    const clarOk = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/clarification`)
      .set('Cookie', clin.cookies)
      .set('X-CSRF-Token', clin.csrf)
      .send({ question: 'Please confirm escort handover point before arrival.' });
    expect(clarOk.status).toBe(201);
    expect(clarOk.body.data.clarification.status).toBe('OPEN');

    // Version conflict returns 409
    const conflict = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/review`)
      .set('Cookie', clin.cookies)
      .set('X-CSRF-Token', clin.csrf)
      .send({
        outcome: 'APPROVED',
        reviewNote: 'Attempting stale version review.',
        expectedReferralVersion: currentVersion + 99,
      });
    expect(conflict.status).toBe(409);

    // Valid review succeeds and records explicit non-auto-accept notice
    const revOk = await request(app)
      .post(`/api/v1/clinicians/packets/${referralId}/review`)
      .set('Cookie', clin.cookies)
      .set('X-CSRF-Token', clin.csrf)
      .send({
        outcome: 'APPROVED',
        reviewNote: 'Packet structure verified; awaiting explicit hospital acceptance.',
      });
    expect(revOk.status).toBe(201);
    expect(revOk.body.data.review.review_outcome).toBe('APPROVED');
    expect(revOk.body.data.notice).toContain('does not automatically accept');
  });

  it('prevents unknown referral ID probing (returns 404)', async () => {
    const clin = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const missing = await request(app)
      .get('/api/v1/clinicians/packets/00000000-0000-0000-0000-000000000000')
      .set('Cookie', clin.cookies);
    expect(missing.status).toBe(404);
  });
});
