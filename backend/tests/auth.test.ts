import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function getSetCookies(res: request.Response): string[] {
  const header = res.headers['set-cookie'];
  if (Array.isArray(header)) return header;
  if (typeof header === 'string') return [header];
  return [];
}

function extractCookieValue(setCookies: string[], name: string): string | null {
  for (const header of setCookies) {
    const match = header.match(new RegExp(`^${name}=([^;]+)`));
    if (match?.[1]) return match[1];
  }
  return null;
}

describe('Authentication, sessions, CSRF, workspace routing & tenant isolation', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) {
      throw new Error('Expected test database client (PGlite memory://).');
    }
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('logs in patient with HttpOnly cookies, CSRF token, and strictly scoped own missions', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'patient.kiran@demo.lifeline.test', password: DEMO_PASSWORD });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.redirectTo).toBe('/patient');
    expect(loginRes.body.data.requiresWorkspaceSelection).toBe(false);

    const setCookies = getSetCookies(loginRes);
    const accessCookie = setCookies.find((c) => c.startsWith('lg_access='));
    expect(accessCookie).toContain('HttpOnly');
    expect(accessCookie).toContain('SameSite=Lax');

    const csrfToken = loginRes.body.data.csrfToken;
    expect(typeof csrfToken).toBe('string');

    // Can read own overview
    const ownOverview = await request(app)
      .get('/api/v1/workspaces/PATIENT/overview')
      .set('Cookie', setCookies!);
    expect(ownOverview.status).toBe(200);
    expect(ownOverview.body.data.records.map((r: { mission_code: string }) => r.mission_code)).toEqual([
      'MSN-DEMO-001',
    ]);

    // Denied Dispatcher, Admin, and RBAC admin endpoints (URL manipulation / escalation blocked)
    const deniedDisp = await request(app)
      .get('/api/v1/workspaces/DISPATCHER/overview')
      .set('Cookie', setCookies!);
    expect(deniedDisp.status).toBe(403);

    const deniedAdmin = await request(app)
      .get('/api/v1/admin/roles')
      .set('Cookie', setCookies!);
    expect(deniedAdmin.status).toBe(403);

    // State-changing logout WITHOUT CSRF header must fail 403
    const csrfBlocked = await request(app).post('/api/v1/auth/logout').set('Cookie', setCookies!);
    expect(csrfBlocked.status).toBe(403);

    // Logout WITH valid CSRF header succeeds and revokes session immediately
    const loggedOut = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', setCookies!)
      .set('X-CSRF-Token', csrfToken);
    expect(loggedOut.status).toBe(200);

    const afterLogout = await request(app).get('/api/v1/auth/me').set('Cookie', setCookies!);
    expect(afterLogout.status).toBe(401);
  });

  it('rejects wrong password, pending approval, and suspended accounts properly', async () => {
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'patient.kiran@demo.lifeline.test', password: 'WrongPassword!123' });
    expect(wrong.status).toBe(401);

    const pending = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'pending.user@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(pending.status).toBe(403);
    expect(pending.body.error.code).toBe('ACCOUNT_PENDING_APPROVAL');

    const suspended = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'suspended.user@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('throttles repeated failed login attempts with HTTP 429', async () => {
    const targetEmail = 'throttle.test@demo.lifeline.test';
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: targetEmail, password: 'wrong' });
    }
    const locked = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: 'wrong' });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('TOO_MANY_LOGIN_ATTEMPTS');
  });

  it('rotates refresh tokens and revokes entire session family on replay attack', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'dispatch.maya@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(loginRes.status).toBe(200);
    const initialCookies = getSetCookies(loginRes);
    const oldRefresh = extractCookieValue(initialCookies, 'lg_refresh');
    expect(oldRefresh).toBeTruthy();

    // Rotate once -> succeeds
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`lg_refresh=${oldRefresh}`]);
    expect(rotated.status).toBe(200);
    const rotatedCookies = getSetCookies(rotated);
    const newAccess = extractCookieValue(rotatedCookies, 'lg_access');
    expect(newAccess).toBeTruthy();

    // Replay OLD refresh token -> MUST fail AND revoke the rotated session family!
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`lg_refresh=${oldRefresh}`]);
    expect(replay.status).toBe(401);

    const meWithRotated = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`lg_access=${newAccess}`]);
    expect(meWithRotated.status).toBe(401);
  });

  it('supports multi-workspace selection for multi-role accounts', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'multi.role@demo.lifeline.test', password: DEMO_PASSWORD });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.requiresWorkspaceSelection).toBe(true);
    expect(loginRes.body.data.redirectTo).toBe('/select-workspace');

    const cookies = getSetCookies(loginRes);
    const csrf = loginRes.body.data.csrfToken;

    const switched = await request(app)
      .post('/api/v1/workspaces/select')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ workspaceType: 'CLINICIAN', organizationId: SEED_IDS.orgHospCity });
    expect(switched.status).toBe(200);
    expect(switched.body.data.workspace.route).toBe('/clinician');

    // Cannot switch into unowned ADMIN workspace
    const escalation = await request(app)
      .post('/api/v1/workspaces/select')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ workspaceType: 'ADMIN' });
    expect(escalation.status).toBe(403);
  });

  it('enforces cross-organization isolation between hospitals and scopes admin away from default clinical access', async () => {
    // Northgate Hospital cannot inspect Riverview's organization context
    const hospLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ed.northgate@demo.lifeline.test', password: DEMO_PASSWORD });
    const hospCookies = getSetCookies(hospLogin);

    const ownOrg = await request(app)
      .get(`/api/v1/organizations/${SEED_IDS.orgHospNorthgate}/context`)
      .set('Cookie', hospCookies);
    expect(ownOrg.status).toBe(200);

    const otherOrg = await request(app)
      .get(`/api/v1/organizations/${SEED_IDS.orgHospRiverview}/context`)
      .set('Cookie', hospCookies);
    expect(otherOrg.status).toBe(403);

    // Admin can read roles & permissions but does NOT hold referral.read.authorized by default
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(adminLogin.status).toBe(200);
    const adminPerms: string[] = adminLogin.body.data.user.permissions;
    expect(adminPerms).toContain('audit.read');
    expect(adminPerms).toContain('organizations.manage');
    expect(adminPerms).not.toContain('referral.read.authorized');

    const rolesRes = await request(app)
      .get('/api/v1/admin/roles')
      .set('Cookie', getSetCookies(adminLogin));
    expect(rolesRes.status).toBe(200);
    expect(rolesRes.body.data.roles).toHaveLength(6);
  });
});
