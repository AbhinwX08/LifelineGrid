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

describe('Hospital Operations API (/api/v1/hospitals/me/*)', () => {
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

  it('denies unauthenticated and non-hospital roles from /hospitals/me/overview', async () => {
    expect((await request(app).get('/api/v1/hospitals/me/overview')).status).toBe(401);

    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    expect(
      (await request(app).get('/api/v1/hospitals/me/overview').set('Cookie', pat.cookies)).status
    ).toBe(403);
  });

  it('returns scoped hospital overview and records append-only validated capacity snapshot', async () => {
    const hosp = await loginAs(app, 'ed.northgate@demo.lifeline.test');

    const ov = await request(app)
      .get('/api/v1/hospitals/me/overview')
      .set('Cookie', hosp.cookies);
    expect(ov.status).toBe(200);
    expect(ov.body.data.hospital.name).toContain('Northgate');
    expect(ov.body.data.departments.length).toBeGreaterThan(0);

    const deptId = ov.body.data.departments[0].department_id as string;

    // Missing CSRF must fail
    const noCsrf = await request(app)
      .post('/api/v1/hospitals/me/capacity')
      .set('Cookie', hosp.cookies)
      .send({
        departmentId: deptId,
        totalBeds: 20,
        availableBeds: 6,
        criticalCareBedsAvailable: 2,
        capacityStatus: 'OPEN',
      });
    expect(noCsrf.status).toBe(403);

    // Invalid availableBeds > totalBeds must fail 400
    const badBeds = await request(app)
      .post('/api/v1/hospitals/me/capacity')
      .set('Cookie', hosp.cookies)
      .set('X-CSRF-Token', hosp.csrf)
      .send({
        departmentId: deptId,
        totalBeds: 10,
        availableBeds: 12,
        criticalCareBedsAvailable: 1,
        capacityStatus: 'OPEN',
      });
    expect(badBeds.status).toBe(400);

    // Valid snapshot inserts cleanly
    const ok = await request(app)
      .post('/api/v1/hospitals/me/capacity')
      .set('Cookie', hosp.cookies)
      .set('X-CSRF-Token', hosp.csrf)
      .send({
        departmentId: deptId,
        totalBeds: 24,
        availableBeds: 8,
        criticalCareBedsAvailable: 3,
        capacityStatus: 'OPEN',
      });
    expect(ok.status).toBe(201);
    expect(ok.body.data.capacityRecord.available_beds).toBe(8);
    expect(ok.body.data.capacityRecord.verification_state).toBe('REPORTED');
  });
});
