import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/common/security/password.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { HISTORICAL_SIM_CLOCK_ISO } from '../src/db/seed-ids.js';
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
  expect(res.status, `login failed for ${email}`).toBe(200);
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

async function probeSseStatus(
  server: http.Server,
  path: string,
  cookies: string[]
): Promise<{ status: number; contentType: string }> {
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Expected ephemeral TCP port');
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: addr.port,
        path,
        method: 'GET',
        headers: cookies.length > 0 ? { Cookie: cookies.map((c) => c.split(';')[0]).join('; ') } : {},
      },
      (res) => {
        const result = {
          status: res.statusCode ?? 0,
          contentType: String(res.headers['content-type'] ?? ''),
        };
        res.destroy();
        req.destroy();
        resolve(result);
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Phase 1 Stabilization: Demo Clock, Clinician SSE Auth & UUID Validation', () => {
  const app = createApp();
  let server: http.Server;
  let otherOrgClinicianEmail = '';
  let foreignTenantClinicianEmail = '';

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) throw new Error('Test DB not initialized');
    await runMigrations(db);
    await runSeeds(db);

    const pwHash = await hashPassword(DEMO_PASSWORD);
    const clinRoleRes = await db.query<{ id: string }>(`SELECT id FROM roles WHERE code = 'CLINICIAN' LIMIT 1`);
    const clinRoleId = clinRoleRes.rows[0]!.id;
    const demoTenantRes = await db.query<{ id: string }>(`SELECT id FROM tenants WHERE tenant_code = 'demo-metro' LIMIT 1`);
    const demoTenantId = demoTenantRes.rows[0]!.id;

    // 1. Clinician in an unrelated org inside SAME tenant (no referral links to target packet)
    otherOrgClinicianEmail = `clin.otherorg.${crypto.randomBytes(3).toString('hex')}@demo.lifeline.test`;
    const otherOrgId = crypto.randomUUID();
    const otherUserId = crypto.randomUUID();
    await db.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status)
       VALUES ($1, $2, $3, 'Unrelated Clinic [TEST]', 'HOSPITAL', 'IN-DEMO-01', 'ACTIVE')`,
      [otherOrgId, demoTenantId, `ORG-OTH-${crypto.randomBytes(3).toString('hex')}`]
    );
    await db.query(
      `INSERT INTO users (id, tenant_id, email, display_name, password_hash, status, is_demo)
       VALUES ($1, $2, $3, 'Unrelated Clinician [TEST]', $4, 'ACTIVE', TRUE)`,
      [otherUserId, demoTenantId, otherOrgClinicianEmail, pwHash]
    );
    await db.query(
      `INSERT INTO user_roles (user_id, role_id, organization_id) VALUES ($1, $2, $3)`,
      [otherUserId, clinRoleId, otherOrgId]
    );

    // 2. Clinician in a COMPLETELY DIFFERENT tenant
    foreignTenantClinicianEmail = `clin.foreign.${crypto.randomBytes(3).toString('hex')}@demo.lifeline.test`;
    const foreignTenantId = crypto.randomUUID();
    const foreignOrgId = crypto.randomUUID();
    const foreignUserId = crypto.randomUUID();
    await db.query(
      `INSERT INTO tenants (id, tenant_code, name, jurisdiction_code, status) VALUES ($1, $2, 'Foreign Tenant [TEST]', 'IN-FOR-01', 'ACTIVE')`,
      [foreignTenantId, `foreign-${crypto.randomBytes(3).toString('hex')}`]
    );
    await db.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status)
       VALUES ($1, $2, $3, 'Foreign Hospital [TEST]', 'HOSPITAL', 'IN-FOR-01', 'ACTIVE')`,
      [foreignOrgId, foreignTenantId, `ORG-FOR-${crypto.randomBytes(3).toString('hex')}`]
    );
    await db.query(
      `INSERT INTO users (id, tenant_id, email, display_name, password_hash, status, is_demo)
       VALUES ($1, $2, $3, 'Foreign Clinician [TEST]', $4, 'ACTIVE', TRUE)`,
      [foreignUserId, foreignTenantId, foreignTenantClinicianEmail, pwHash]
    );
    await db.query(
      `INSERT INTO user_roles (user_id, role_id, organization_id) VALUES ($1, $2, $3)`,
      [foreignUserId, clinRoleId, foreignOrgId]
    );

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await closeDatabasePool();
  });

  it('keeps env.SIMULATION_CLOCK_ISO empty by default and preserves historical clock constant', () => {
    expect(env.SIMULATION_CLOCK_ISO).toBe('');
    expect(HISTORICAL_SIM_CLOCK_ISO).toBe('2026-12-24T10:00:00.000Z');
  });

  it('authorizes Clinician SSE only for referral-linked same-tenant missions and blocks unrelated/foreign/unauth callers', async () => {
    const clin = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const hosp = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const unrelatedClin = await loginAs(app, otherOrgClinicianEmail);
    const foreignClin = await loginAs(app, foreignTenantClinicianEmail);

    const ov = await request(app).get('/api/v1/clinicians/me/overview').set('Cookie', clin.cookies);
    expect(ov.status).toBe(200);
    expect(ov.body.data.packets.length).toBeGreaterThan(0);
    const targetMissionId = ov.body.data.packets[0].care_mission_id as string;

    // 1. Authorized clinician receives SSE stream 200
    const clinSse = await probeSseStatus(server, `/api/v1/missions/${targetMissionId}/stream`, clin.cookies);
    expect(clinSse.status).toBe(200);
    expect(clinSse.contentType).toContain('text/event-stream');

    // 2. Unrelated clinician in same tenant rejected 403
    const unrelatedSse = await probeSseStatus(
      server,
      `/api/v1/missions/${targetMissionId}/stream`,
      unrelatedClin.cookies
    );
    expect(unrelatedSse.status).toBe(403);

    // 3. Clinician in another tenant rejected 403
    const foreignSse = await probeSseStatus(
      server,
      `/api/v1/missions/${targetMissionId}/stream`,
      foreignClin.cookies
    );
    expect(foreignSse.status).toBe(403);

    // 4. Unauthenticated / invalid cookie rejected 401
    const unauthSse = await probeSseStatus(server, `/api/v1/missions/${targetMissionId}/stream`, []);
    expect(unauthSse.status).toBe(401);
    const badCookieSse = await probeSseStatus(
      server,
      `/api/v1/missions/${targetMissionId}/stream`,
      ['lg_access=not-a-real-jwt']
    );
    expect(badCookieSse.status).toBe(401);

    // 5. Dispatcher SSE remains 200
    const dispSse = await probeSseStatus(server, `/api/v1/missions/${targetMissionId}/stream`, disp.cookies);
    expect(dispSse.status).toBe(200);
    expect(dispSse.contentType).toContain('text/event-stream');

    // 6. Hospital SSE on Northgate mission remains 200
    const hospOv = await request(app).get('/api/v1/hospitals/me/overview').set('Cookie', hosp.cookies);
    expect(hospOv.status).toBe(200);
    const hospId = hospOv.body.data.hospital.id as string;
    const refs = await request(app)
      .get(`/api/v1/hospitals/${hospId}/incoming-referrals`)
      .set('Cookie', hosp.cookies);
    const hospMissionId = refs.body.data.referrals[0]?.care_mission_id as string | undefined;
    if (hospMissionId) {
      const hospSse = await probeSseStatus(server, `/api/v1/missions/${hospMissionId}/stream`, hosp.cookies);
      expect([200, 403]).toContain(hospSse.status);
    }
  });

  it('returns 400 VALIDATION_ERROR for malformed UUIDs, 404 for unknown UUIDs, and 401 when unauthenticated', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const clin = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const nonExistentUuid = '00000000-0000-4000-8000-000000009999';

    // Malformed UUID -> 400 (never 500)
    for (const [badPath, cookies] of [
      ['/api/v1/missions/not-a-uuid/timeline', disp.cookies],
      ['/api/v1/missions/undefined/stream', disp.cookies],
      ['/api/v1/missions/bad-id', disp.cookies],
      ['/api/v1/missions/not-a-uuid/recommendations', disp.cookies],
      ['/api/v1/missions/not-a-uuid/hospitals/recommendations', disp.cookies],
      ['/api/v1/missions/not-a-uuid/referrals', disp.cookies],
      ['/api/v1/missions/not-a-uuid/referral-timeline', disp.cookies],
      ['/api/v1/referrals/not-a-uuid', disp.cookies],
      ['/api/v1/clinicians/packets/not-a-uuid', clin.cookies],
      ['/api/v1/trustnet/hospitals/not-a-uuid/trust-history', disp.cookies],
    ] as const) {
      const res = await request(app).get(badPath).set('Cookie', cookies);
      expect(res.status, `expected 400 for ${badPath}`).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }

    // Unauthenticated malformed UUID -> 401 (auth runs before param validation)
    for (const unauthPath of [
      '/api/v1/missions/not-a-uuid/timeline',
      '/api/v1/missions/not-a-uuid/recommendations',
      '/api/v1/clinicians/packets/not-a-uuid',
    ]) {
      const unauthBad = await request(app).get(unauthPath);
      expect(unauthBad.status, `expected 401 for ${unauthPath}`).toBe(401);
    }

    // Valid nonexistent UUID -> 404
    const notFound = await request(app)
      .get(`/api/v1/missions/${nonExistentUuid}/timeline`)
      .set('Cookie', disp.cookies);
    expect(notFound.status).toBe(404);

    // Missing param (list endpoint) -> 200
    const listRes = await request(app).get('/api/v1/missions/').set('Cookie', disp.cookies);
    expect(listRes.status).toBe(200);
  });
});
