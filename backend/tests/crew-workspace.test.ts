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

describe('Ambulance Crew Workspace API (/api/v1/fleet/me/*)', () => {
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

  it('rejects unauthenticated and non-crew roles from /fleet/me/workspace', async () => {
    expect((await request(app).get('/api/v1/fleet/me/workspace')).status).toBe(401);

    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/fleet/me/workspace').set('Cookie', pat.cookies)).status
    ).toBe(403);

    const clin = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/fleet/me/workspace').set('Cookie', clin.cookies)).status
    ).toBe(403);
  });

  it('returns crew vehicle, team, TRUSTNET readiness, honest integration flags, and enforces CSRF on messages', async () => {
    const crew = await loginAs(app, 'crew.c3@demo.lifeline.test');

    const res = await request(app)
      .get('/api/v1/fleet/me/workspace')
      .set('Cookie', crew.cookies);
    expect(res.status).toBe(200);
    expect(res.body.data.vehicle.vehicleCode).toBe('AMB-C3');
    expect(res.body.data.integrations.liveGpsConfigured).toBe(false);
    expect(res.body.data.integrations.liveVitalsConfigured).toBe(false);
    expect(res.body.data.integrations.weatherProviderConfigured).toBe(false);
    expect(res.body.data.integrations.externalMessagingConfigured).toBe(false);
    expect(res.body.data.activeMission).not.toBeNull();

    const missionId = res.body.data.activeMission.id as string;

    // Missing CSRF must fail 403
    const noCsrf = await request(app)
      .post(`/api/v1/fleet/me/missions/${missionId}/notes`)
      .set('Cookie', crew.cookies)
      .send({ body: 'Requesting dispatch update', kind: 'CONTROL_MESSAGE' });
    expect(noCsrf.status).toBe(403);

    // Valid in-app control message succeeds with honest delivery status
    const ok = await request(app)
      .post(`/api/v1/fleet/me/missions/${missionId}/notes`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({ body: 'Unit requesting route clearance confirmation.', kind: 'SUPPORT_REQUEST' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.deliveryStatus).toBe('IN_APP_RECORDED');
    expect(ok.body.data.externalDelivery).toBe('UNAVAILABLE_NOT_CONFIGURED');

    // Unassigned mission ID rejected 403
    const foreign = await request(app)
      .post('/api/v1/fleet/me/missions/00000000-0000-0000-0000-000000000000/notes')
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({ body: 'Probing foreign mission', kind: 'CONTROL_MESSAGE' });
    expect(foreign.status).toBe(403);
  });
});
