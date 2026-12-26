import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { WORKSPACE_ROUTES, type WorkspaceType } from '../src/common/types/roles.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import {
  AUTHORITATIVE_DEMO_ACCOUNTS,
  DEFAULT_DEMO_SEED_PASSWORD,
} from '../src/db/demo-accounts.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';

function getSetCookies(res: request.Response): string[] {
  const header = res.headers['set-cookie'];
  if (Array.isArray(header)) return header;
  if (typeof header === 'string') return [header];
  return [];
}

describe('Six-Workspace Login Repair & Demo Account Parity Matrix', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) {
      throw new Error('Expected test database client.');
    }
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('keeps authoritative demo account catalog 1-to-1 aligned with seeded users and roles', async () => {
    const db = await getDatabaseClient();
    const res = await db!.query<{
      email: string;
      status: string;
      role_code: string;
    }>(
      `SELECT u.email, u.status, r.code AS role_code
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE u.email LIKE '%@demo.lifeline.test'
       ORDER BY u.email ASC, r.code ASC`
    );

    const byEmail = new Map<string, { status: string; roles: string[] }>();
    for (const row of res.rows) {
      const existing = byEmail.get(row.email) ?? { status: row.status, roles: [] };
      existing.roles.push(row.role_code);
      byEmail.set(row.email, existing);
    }

    for (const acct of AUTHORITATIVE_DEMO_ACCOUNTS) {
      const dbUser = byEmail.get(acct.email);
      expect(dbUser, `Missing seeded user for ${acct.email}`).toBeDefined();
      expect(dbUser?.status).toBe(acct.status);
      expect(dbUser?.roles).toContain(acct.primaryRole);
    }
    expect(byEmail.size).toBe(AUTHORITATIVE_DEMO_ACCOUNTS.length);
  });

  it('logs in every active demo account cleanly and grants authorized workspace overview', async () => {
    const activeAccounts = AUTHORITATIVE_DEMO_ACCOUNTS.filter((a) => a.status === 'ACTIVE');
    expect(activeAccounts.length).toBe(19);

    for (const acct of activeAccounts) {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: acct.email,
        password: DEFAULT_DEMO_SEED_PASSWORD,
      });

      expect(loginRes.status, `Login failed for ${acct.email}`).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.data.user.email).toBe(acct.email);

      const cookies = getSetCookies(loginRes);
      const targetWorkspace = acct.workspaces[0]!;
      const overviewRes = await request(app)
        .get(`/api/v1/workspaces/${targetWorkspace}/overview`)
        .set('Cookie', cookies);

      expect(overviewRes.status, `Overview failed for ${acct.email}`).toBe(200);
      expect(overviewRes.body.data.workspaceType).toBe(targetWorkspace);
    }
  });

  it('accepts leading/trailing whitespace and mixed casing in email during login', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: '  Crew.C3@Demo.Lifeline.Test  ',
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe('crew.c3@demo.lifeline.test');
    expect(res.body.data.redirectTo).toBe('/ambulance');

    const cookies = getSetCookies(res);
    const crewWorkspaceRes = await request(app)
      .get('/api/v1/fleet/me/workspace')
      .set('Cookie', cookies);
    expect(crewWorkspaceRes.status).toBe(200);
  });

  it('supports multi-role workspace switching and enforces server RBAC on unauthorized dashboards', async () => {
    const multiLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'multi.role@demo.lifeline.test',
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });
    expect(multiLogin.status).toBe(200);
    expect(multiLogin.body.data.requiresWorkspaceSelection).toBe(true);
    expect(multiLogin.body.data.redirectTo).toBe('/select-workspace');

    const cookies = getSetCookies(multiLogin);
    const csrfToken = multiLogin.body.data.csrfToken as string;

    // Switch session to CLINICIAN workspace cleanly
    const switchRes = await request(app)
      .post('/api/v1/workspaces/select')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrfToken)
      .send({ workspaceType: 'CLINICIAN' });
    expect(switchRes.status).toBe(200);
    expect(switchRes.body.data.workspace.workspaceType).toBe('CLINICIAN');
    expect(switchRes.body.data.workspace.route).toBe('/clinician');

    const updatedCookies = getSetCookies(switchRes);
    const clinicianOverview = await request(app)
      .get('/api/v1/clinicians/me/overview')
      .set('Cookie', updatedCookies);
    expect(clinicianOverview.status).toBe(200);

    // Multi-role dispatcher+clinician user still cannot escalate into ADMIN
    const deniedAdmin = await request(app)
      .post('/api/v1/workspaces/select')
      .set('Cookie', updatedCookies)
      .set('X-CSRF-Token', csrfToken)
      .send({ workspaceType: 'ADMIN' });
    expect(deniedAdmin.status).toBe(403);
  });

  it('rejects negative authentication and cross-dashboard unauthorized requests', async () => {
    // Wrong password
    const badPass = await request(app).post('/api/v1/auth/login').send({
      email: 'dispatch.maya@demo.lifeline.test',
      password: 'WrongPassword!123',
    });
    expect(badPass.status).toBe(401);

    // Unknown user
    const unknownUser = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@demo.lifeline.test',
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });
    expect(unknownUser.status).toBe(401);

    // Missing credentials
    const missingFields = await request(app).post('/api/v1/auth/login').send({
      email: '',
      password: '',
    });
    expect(missingFields.status).toBe(400);

    // Pending & Suspended accounts
    const pendingRes = await request(app).post('/api/v1/auth/login').send({
      email: 'pending.user@demo.lifeline.test',
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });
    expect(pendingRes.status).toBe(403);
    expect(pendingRes.body.error.code).toBe('ACCOUNT_PENDING_APPROVAL');

    const suspendedRes = await request(app).post('/api/v1/auth/login').send({
      email: 'suspended.user@demo.lifeline.test',
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });
    expect(suspendedRes.status).toBe(403);
    expect(suspendedRes.body.error.code).toBe('ACCOUNT_SUSPENDED');

    // Cross-dashboard authorization checks & logout invalidation
    const patientLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'patient.kiran@demo.lifeline.test',
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });
    expect(patientLogin.status).toBe(200);
    const patientCookies = getSetCookies(patientLogin);
    const csrf = patientLogin.body.data.csrfToken as string;

    for (const forbiddenWs of [
      'DISPATCHER',
      'AMBULANCE',
      'HOSPITAL',
      'CLINICIAN',
      'ADMIN',
    ] as WorkspaceType[]) {
      const denied = await request(app)
        .get(`/api/v1/workspaces/${forbiddenWs}/overview`)
        .set('Cookie', patientCookies);
      expect(denied.status).toBe(403);
      expect(WORKSPACE_ROUTES[forbiddenWs]).toBeTruthy();
    }

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', patientCookies)
      .set('X-CSRF-Token', csrf);
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', patientCookies);
    expect(afterLogoutMe.status).toBe(401);
  });
});
