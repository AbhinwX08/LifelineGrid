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

describe('Admin Ecosystem API (/api/v1/admin/ecosystem/*)', () => {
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

  it('denies unauthenticated and non-admin roles', async () => {
    expect((await request(app).get('/api/v1/admin/ecosystem/summary')).status).toBe(401);

    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/admin/ecosystem/summary').set('Cookie', pat.cookies)).status
    ).toBe(403);

    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/admin/ecosystem/users').set('Cookie', disp.cookies)).status
    ).toBe(403);
  });

  it('returns distinct database counts, zero secrets in users, minimized patient services, and RBAC matrix', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    const sum = await request(app)
      .get('/api/v1/admin/ecosystem/summary')
      .set('Cookie', admin.cookies);
    expect(sum.status).toBe(200);
    expect(sum.body.data.deploymentScope).toBe('TRICITY_REGIONAL_DEMO');
    expect(sum.body.data.counts.hospitals).toBeGreaterThan(0);
    expect(sum.body.data.counts.organizations).toBeGreaterThanOrEqual(sum.body.data.counts.hospitals);
    expect(sum.body.data.network.locationProvenance).toBe('SYNTHETIC_STORED_COORDINATES');

    const users = await request(app)
      .get('/api/v1/admin/ecosystem/users')
      .set('Cookie', admin.cookies);
    expect(users.status).toBe(200);
    expect(users.body.data.users.length).toBeGreaterThan(0);
    expect(users.body.data.users[0]).not.toHaveProperty('password_hash');

    const roles = await request(app)
      .get('/api/v1/admin/ecosystem/roles-matrix')
      .set('Cookie', admin.cookies);
    expect(roles.status).toBe(200);
    expect(roles.body.data.roles.length).toBeGreaterThanOrEqual(6);

    const [hosps, ambs, clins, disps, pats, search] = await Promise.all([
      request(app).get('/api/v1/admin/ecosystem/hospitals').set('Cookie', admin.cookies),
      request(app).get('/api/v1/admin/ecosystem/ambulances').set('Cookie', admin.cookies),
      request(app).get('/api/v1/admin/ecosystem/clinicians').set('Cookie', admin.cookies),
      request(app).get('/api/v1/admin/ecosystem/dispatchers').set('Cookie', admin.cookies),
      request(app).get('/api/v1/admin/ecosystem/patient-services').set('Cookie', admin.cookies),
      request(app).get('/api/v1/admin/ecosystem/search?q=AMB').set('Cookie', admin.cookies),
    ]);
    expect(hosps.status).toBe(200);
    expect(ambs.status).toBe(200);
    expect(clins.status).toBe(200);
    expect(disps.status).toBe(200);
    expect(pats.status).toBe(200);
    expect(pats.body.data.dataMinimizationNotice).toContain('Aggregated operational counts only');
    expect(search.status).toBe(200);
  });
});
