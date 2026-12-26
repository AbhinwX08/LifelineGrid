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

describe('Patient Dashboard API (/api/v1/patients)', () => {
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

  it('rejects unauthenticated and non-patient access to patient-owned endpoints', async () => {
    const unauth = await request(app).get('/api/v1/patients/me/contacts');
    expect(unauth.status).toBe(401);

    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const forbidden = await request(app)
      .get('/api/v1/patients/me/contacts')
      .set('Cookie', disp.cookies);
    expect(forbidden.status).toBe(403);
  });

  it('supports patient profile read/update and emergency contact CRUD with CSRF', async () => {
    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    const profileRes = await request(app)
      .get('/api/v1/patients/me/profile')
      .set('Cookie', pat.cookies);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.profile).toBeTruthy();

    const patchRes = await request(app)
      .patch('/api/v1/patients/me/profile')
      .set('Cookie', pat.cookies)
      .set('X-CSRF-Token', pat.csrf)
      .send({ preferredLanguage: 'en', coordinationNotes: 'Synthetic test note' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.profile.coordination_notes).toBe('Synthetic test note');

    // Missing CSRF must fail
    const noCsrf = await request(app)
      .post('/api/v1/patients/me/contacts')
      .set('Cookie', pat.cookies)
      .send({
        contactName: 'No CSRF Contact',
        relationship: 'Sibling',
        contactReference: 'DEMO-99999',
      });
    expect(noCsrf.status).toBe(403);

    // Create contact
    const created = await request(app)
      .post('/api/v1/patients/me/contacts')
      .set('Cookie', pat.cookies)
      .set('X-CSRF-Token', pat.csrf)
      .send({
        contactName: 'Asha Test Contact',
        relationship: 'Sister',
        contactReference: 'DEMO-5551234',
        isPrimary: true,
      });
    expect(created.status).toBe(201);
    const contactId = created.body.data.contact.id as string;
    expect(created.body.data.contact.is_primary).toBe(true);

    // Delete contact
    const deleted = await request(app)
      .delete(`/api/v1/patients/me/contacts/${contactId}`)
      .set('Cookie', pat.cookies)
      .set('X-CSRF-Token', pat.csrf);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.deleted).toBe(true);
  });

  it('returns truthful nearby hospitals with null rating and Haversine-only distance when coords supplied', async () => {
    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    const noLoc = await request(app)
      .get('/api/v1/patients/nearby-hospitals')
      .set('Cookie', pat.cookies);
    expect(noLoc.status).toBe(200);
    expect(noLoc.body.data.locationProvided).toBe(false);
    expect(noLoc.body.data.hospitals.length).toBeGreaterThan(0);
    expect(noLoc.body.data.hospitals[0].rating).toBeNull();
    expect(noLoc.body.data.hospitals[0].distanceKm).toBeNull();

    const withLoc = await request(app)
      .get('/api/v1/patients/nearby-hospitals?lat=30.7333&lng=76.7794')
      .set('Cookie', pat.cookies);
    expect(withLoc.status).toBe(200);
    expect(withLoc.body.data.locationProvided).toBe(true);
    const withDist = withLoc.body.data.hospitals.find(
      (h: { distanceKm: number | null }) => h.distanceKm !== null
    );
    expect(withDist.distanceSource).toBe('HAVERSINE_STRAIGHT_LINE');
    expect(withDist.rating).toBeNull();
  });
});
