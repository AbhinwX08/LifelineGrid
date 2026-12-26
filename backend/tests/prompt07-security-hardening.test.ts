import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { LOG_REDACT_PATHS } from '../src/config/logger.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { generateOpaqueToken, hashOpaqueToken } from '../src/modules/auth/auth.tokens.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const TENANT_B_ID = '88888888-8888-4888-8888-888888888001';
const TENANT_B_CODE = 'tenant-b-sec04';
const TENANT_B_JURISDICTION = 'IN-SEC04-02';
const TENANT_B_ORG_ID = '88888888-8888-4888-8888-888888888002';
const TENANT_B_ZONE_ID = '88888888-8888-4888-8888-888888888003';
const TENANT_INACTIVE_ID = '88888888-8888-4888-8888-888888888004';
const TENANT_INACTIVE_CODE = 'tenant-inactive-sec04';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

async function loginAs(app: ReturnType<typeof createApp>, email: string, password = DEMO_PASSWORD) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return { status: res.status, body: res.body, cookies: getCookies(res), csrf: res.body?.data?.csrfToken as string };
}

describe('Prompt 7 Security Hardening: SEC-04, SEC-06 & Log Redaction', () => {
  const app = createApp();
  let db: DatabaseClient;
  const origTenantCode = process.env['DEFAULT_PUBLIC_TENANT_CODE'];
  const origJurisdiction = process.env['DEFAULT_PUBLIC_JURISDICTION_CODE'];
  const origNodeEnv = process.env['NODE_ENV'];

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);

    // Provision a second isolated active tenant and an inactive tenant
    await db.query(
      `INSERT INTO tenants (id, tenant_code, name, jurisdiction_code, status, is_demo)
       VALUES ($1, $2, 'Tenant B Sec04 Network', $3, 'ACTIVE', FALSE)
       ON CONFLICT (id) DO NOTHING`,
      [TENANT_B_ID, TENANT_B_CODE, TENANT_B_JURISDICTION]
    );
    await db.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status)
       VALUES ($1, $2, 'ORG-TB-HOSP', 'Tenant B General Hospital', 'HOSPITAL', $3, 'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [TENANT_B_ORG_ID, TENANT_B_ID, TENANT_B_JURISDICTION]
    );
    await db.query(
      `INSERT INTO ambulance_service_zones (id, tenant_id, zone_code, name, zone_type, jurisdiction_code, min_recommended_active_units)
       VALUES ($1, $2, 'ZONE-TB-CENTRAL', 'Tenant B Central Zone', 'URBAN', $3, 1)
       ON CONFLICT (id) DO NOTHING`,
      [TENANT_B_ZONE_ID, TENANT_B_ID, TENANT_B_JURISDICTION]
    );
    await db.query(
      `INSERT INTO tenants (id, tenant_code, name, jurisdiction_code, status, is_demo)
       VALUES ($1, $2, 'Inactive Tenant Sec04', 'IN-INACT-01', 'SUSPENDED', FALSE)
       ON CONFLICT (id) DO NOTHING`,
      [TENANT_INACTIVE_ID, TENANT_INACTIVE_CODE]
    );
  });

  beforeEach(() => {
    if (origTenantCode === undefined) delete process.env['DEFAULT_PUBLIC_TENANT_CODE'];
    else process.env['DEFAULT_PUBLIC_TENANT_CODE'] = origTenantCode;
    if (origJurisdiction === undefined) delete process.env['DEFAULT_PUBLIC_JURISDICTION_CODE'];
    else process.env['DEFAULT_PUBLIC_JURISDICTION_CODE'] = origJurisdiction;
    if (origNodeEnv === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = origNodeEnv;
  });

  afterAll(async () => {
    if (origTenantCode === undefined) delete process.env['DEFAULT_PUBLIC_TENANT_CODE'];
    else process.env['DEFAULT_PUBLIC_TENANT_CODE'] = origTenantCode;
    if (origJurisdiction === undefined) delete process.env['DEFAULT_PUBLIC_JURISDICTION_CODE'];
    else process.env['DEFAULT_PUBLIC_JURISDICTION_CODE'] = origJurisdiction;
    if (origNodeEnv === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = origNodeEnv;
    await closeDatabasePool();
  });

  describe('SEC-04: Explicit, fail-closed public tenant resolution', () => {
    it('keeps public intake working without client tenant ID and leaks zero internal tenant data', async () => {
      const res = await request(app).post('/api/v1/public/intake').send({
        categoryCode: 'MEDICAL_EMERGENCY',
        location: { locationLabel: 'Public Plaza [SEC04]', landmarkDescription: 'Main Gate' },
        idempotencyKey: 'sec04-valid-public-intake-1',
      });
      expect(res.status).toBe(201);
      expect(res.body.data.tenantId).toBeUndefined();
      expect(res.body.data.tenantCode).toBeUndefined();
      expect(res.body.data.tenant_id).toBeUndefined();

      const stats = await request(app).get('/api/v1/public/stats');
      expect(stats.status).toBe(200);
      expect(stats.body.data.tenantId).toBeUndefined();
      expect(stats.body.data.tenantCode).toBeUndefined();
    });

    it('rejects forged client-supplied tenant identifiers via header, query, or body', async () => {
      const viaHeader = await request(app)
        .post('/api/v1/public/intake')
        .set('x-tenant-id', TENANT_B_ID)
        .send({
          categoryCode: 'MEDICAL_EMERGENCY',
          location: { locationLabel: 'Spoof Header', landmarkDescription: 'Gate A' },
        });
      expect(viaHeader.status).toBe(400);
      expect(viaHeader.body.error.code).toBe('CLIENT_TENANT_NOT_ALLOWED');

      const viaBody = await request(app).post('/api/v1/public/intake').send({
        categoryCode: 'MEDICAL_EMERGENCY',
        tenantId: TENANT_B_ID,
        location: { locationLabel: 'Spoof Body', landmarkDescription: 'Gate B' },
      });
      expect(viaBody.status).toBe(400);
      expect(viaBody.body.error.code).toBe('CLIENT_TENANT_NOT_ALLOWED');

      const viaQuery = await request(app).get(`/api/v1/public/stats?tenantCode=${TENANT_B_CODE}`);
      expect(viaQuery.status).toBe(400);
      expect(viaQuery.body.error.code).toBe('CLIENT_TENANT_NOT_ALLOWED');
    });

    it('fails closed in production when unset, and fails closed for inactive/unknown configured tenant codes', async () => {
      delete process.env['DEFAULT_PUBLIC_TENANT_CODE'];
      process.env['NODE_ENV'] = 'production';
      const prodUnset = await request(app).get('/api/v1/public/stats');
      expect(prodUnset.status).toBe(503);
      expect(prodUnset.body.error.code).toBe('PUBLIC_TENANT_NOT_CONFIGURED');

      process.env['NODE_ENV'] = 'test';
      process.env['DEFAULT_PUBLIC_TENANT_CODE'] = TENANT_INACTIVE_CODE;
      const inactive = await request(app).post('/api/v1/public/intake').send({
        categoryCode: 'MEDICAL_EMERGENCY',
        location: { locationLabel: 'Inactive Test', landmarkDescription: 'Gate C' },
      });
      expect(inactive.status).toBe(503);
      expect(inactive.body.error.code).toBe('PUBLIC_TENANT_NOT_CONFIGURED');

      process.env['DEFAULT_PUBLIC_TENANT_CODE'] = 'nonexistent-tenant-code';
      const missing = await request(app).get('/api/v1/public/stats');
      expect(missing.status).toBe(503);
      expect(missing.body.error.code).toBe('PUBLIC_TENANT_NOT_CONFIGURED');
    });

    it('routes public intake strictly to explicitly configured active tenant', async () => {
      process.env['DEFAULT_PUBLIC_TENANT_CODE'] = TENANT_B_CODE;
      const res = await request(app).post('/api/v1/public/intake').send({
        categoryCode: 'MEDICAL_EMERGENCY',
        location: { locationLabel: 'Tenant B Site [SEC04]', landmarkDescription: 'Tower B' },
        idempotencyKey: 'sec04-tenant-b-intake-1',
      });
      expect(res.status).toBe(201);
      const missionRow = await db.query<{ tenant_id: string; jurisdiction_code: string }>(
        `SELECT tenant_id, jurisdiction_code FROM care_missions WHERE mission_code = $1`,
        [res.body.data.missionCode]
      );
      expect(missionRow.rows[0]?.tenant_id).toBe(TENANT_B_ID);
      expect(missionRow.rows[0]?.jurisdiction_code).toBe(TENANT_B_JURISDICTION);

      // Demo dispatcher (different tenant) MUST NOT see Tenant B's mission!
      const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
      expect(disp.status).toBe(200);
      const list = await request(app).get('/api/v1/missions').set('Cookie', disp.cookies);
      expect(list.status).toBe(200);
      const codes = (list.body.data.missions as Array<{ mission_code: string }>).map(
        (m) => m.mission_code
      );
      expect(codes).not.toContain(res.body.data.missionCode);
    });

    it('enforces authenticated tenant/workspace boundaries including multi-membership accounts', async () => {
      const hosp = await loginAs(app, 'ed.northgate@demo.lifeline.test');
      expect(hosp.status).toBe(200);
      expect(
        (
          await request(app)
            .get(`/api/v1/organizations/${SEED_IDS.orgHospNorthgate}/context`)
            .set('Cookie', hosp.cookies)
        ).status
      ).toBe(200);
      expect(
        (
          await request(app)
            .get(`/api/v1/organizations/${TENANT_B_ORG_ID}/context`)
            .set('Cookie', hosp.cookies)
        ).status
      ).toBe(403);

      const multi = await loginAs(app, 'multi.role@demo.lifeline.test');
      expect(multi.status).toBe(200);
      expect(
        (
          await request(app)
            .post('/api/v1/workspaces/select')
            .set('Cookie', multi.cookies)
            .set('X-CSRF-Token', multi.csrf)
            .send({ workspaceType: 'CLINICIAN', organizationId: TENANT_B_ORG_ID })
        ).status
      ).toBe(403);
    });
  });

  describe('SEC-06: Password reset confirmation & invitation acceptance', () => {
    it('returns identical anti-enumeration responses on password-reset with honest UNAVAILABLE email status', async () => {
      const existing = await request(app)
        .post('/api/v1/auth/password-reset')
        .send({ email: 'patient.kiran@demo.lifeline.test' });
      const unknown = await request(app)
        .post('/api/v1/auth/password-reset')
        .send({ email: 'nobody.here@demo.lifeline.test' });

      expect(existing.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(existing.body.data.devResetToken).toBeUndefined();
      expect(unknown.body.data.devResetToken).toBeUndefined();
      expect(existing.body.data.message).toBe(unknown.body.data.message);
      expect(existing.body.data.emailDelivery).toMatchObject({
        status: 'UNAVAILABLE',
        providerName: 'NONE_CONFIGURED',
        emailSent: false,
      });
      expect(unknown.body.data.emailDelivery).toEqual(existing.body.data.emailDelivery);
    });

    it('enforces single-use, expiry, concurrency safety, session revocation & audit redaction on password-reset/confirm', async () => {
      const userId = SEED_IDS.userPatient2;
      const beforeLogin = await loginAs(app, 'patient.meera@demo.lifeline.test');
      expect(beforeLogin.status).toBe(200);

      // Invalid token fails uniformly
      const invalidRes = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: 'x'.repeat(32), newPassword: 'NewStrongPassword!2026' });
      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN');

      // Expired token fails uniformly
      const expiredToken = generateOpaqueToken(32);
      await db.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4)`,
        [
          userId,
          hashOpaqueToken(expiredToken),
          new Date(Date.now() - 60_000).toISOString(),
          new Date(Date.now() - 3_600_000).toISOString(),
        ]
      );
      const expiredRes = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: expiredToken, newPassword: 'NewStrongPassword!2026' });
      expect(expiredRes.status).toBe(400);
      expect(expiredRes.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN');

      // Valid token: fire two simultaneous requests — exactly ONE must succeed!
      const validToken = generateOpaqueToken(32);
      await db.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [userId, hashOpaqueToken(validToken), new Date(Date.now() + 30 * 60_000).toISOString()]
      );
      const newPwd = 'RotatedSecurePwd!2026';
      const [c1, c2] = await Promise.all([
        request(app)
          .post('/api/v1/auth/password-reset/confirm')
          .send({ token: validToken, newPassword: newPwd }),
        request(app)
          .post('/api/v1/auth/password-reset/confirm')
          .send({ token: validToken, newPassword: newPwd }),
      ]);
      const statuses = [c1.status, c2.status].sort();
      expect(statuses).toEqual([200, 400]);

      // Replay MUST fail
      const replay = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: validToken, newPassword: 'AnotherPassword!2026' });
      expect(replay.status).toBe(400);

      // Extra privilege-escalation fields rejected (.strict())
      const strictReject = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: validToken, newPassword: 'AnotherPassword!2026', roleCode: 'ADMIN' });
      expect(strictReject.status).toBe(400);

      // Prior active session revoked
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', beforeLogin.cookies)).status).toBe(401);

      // Old password fails; new password works and keeps PATIENT role only
      expect((await loginAs(app, 'patient.meera@demo.lifeline.test', DEMO_PASSWORD)).status).toBe(401);
      const afterLogin = await loginAs(app, 'patient.meera@demo.lifeline.test', newPwd);
      expect(afterLogin.status).toBe(200);
      expect(afterLogin.body.data.user.activeRole).toBe('PATIENT');
      expect(afterLogin.body.data.user.tenantId).toBe(SEED_IDS.tenantDemo);

      // Audit record exists and contains neither raw token nor hash
      const auditRes = await db.query<{ reason: string | null }>(
        `SELECT reason FROM audit_events WHERE entity_id = $1 AND action = 'AUTH_PASSWORD_RESET_COMPLETED'`,
        [userId]
      );
      expect(auditRes.rows.length).toBeGreaterThanOrEqual(1);
      expect(String(auditRes.rows[0]?.reason ?? '')).not.toContain(validToken);
      expect(String(auditRes.rows[0]?.reason ?? '')).not.toContain(hashOpaqueToken(validToken));
    });

    it('protects invitation creation & acceptance against replay, concurrency, wrong recipient/tenant, and role tampering', async () => {
      const admin = await loginAs(app, 'admin@demo.lifeline.test');
      expect(admin.status).toBe(200);

      // Invitation creation reports honest UNAVAILABLE email delivery & never leaks raw token
      const invCreate = await request(app)
        .post('/api/v1/admin/users/invitations')
        .set('Cookie', admin.cookies)
        .set('X-CSRF-Token', admin.csrf)
        .send({
          email: 'created.invite@demo.lifeline.test',
          roleCode: 'HOSPITAL',
          organizationId: SEED_IDS.orgHospRiverview,
        });
      expect(invCreate.status).toBe(201);
      expect(invCreate.body.data.emailDelivery).toMatchObject({
        status: 'UNAVAILABLE',
        providerName: 'NONE_CONFIGURED',
        emailSent: false,
      });
      expect(JSON.stringify(invCreate.body)).not.toContain('rawToken');

      // Seed expired & revoked invitations -> rejected uniformly
      const expiredInv = generateOpaqueToken(32);
      const revokedInv = generateOpaqueToken(32);
      await db.query(
        `INSERT INTO user_invitations (tenant_id, organization_id, email, role_code, token_hash, invited_by_user_id, status, expires_at)
         VALUES ($1,$2,'exp.inv@demo.lifeline.test','HOSPITAL',$3,$4,'PENDING',$5)`,
        [SEED_IDS.tenantDemo, SEED_IDS.orgHospRiverview, hashOpaqueToken(expiredInv), SEED_IDS.userAdmin, new Date(Date.now() - 60_000).toISOString()]
      );
      await db.query(
        `INSERT INTO user_invitations (tenant_id, organization_id, email, role_code, token_hash, invited_by_user_id, status, expires_at)
         VALUES ($1,$2,'rev.inv@demo.lifeline.test','HOSPITAL',$3,$4,'REVOKED',$5)`,
        [SEED_IDS.tenantDemo, SEED_IDS.orgHospRiverview, hashOpaqueToken(revokedInv), SEED_IDS.userAdmin, new Date(Date.now() + 3_600_000).toISOString()]
      );
      expect(
        (await request(app).post('/api/v1/auth/invitations/accept').send({ token: expiredInv, password: 'InviteStrongPassword!1', displayName: 'Exp User' })).status
      ).toBe(400);
      expect(
        (await request(app).post('/api/v1/auth/invitations/accept').send({ token: revokedInv, password: 'InviteStrongPassword!1', displayName: 'Rev User' })).status
      ).toBe(400);

      // Valid invitation: role/org tampering rejected (.strict())
      const validInv = generateOpaqueToken(32);
      await db.query(
        `INSERT INTO user_invitations (tenant_id, organization_id, email, role_code, jurisdiction_codes, token_hash, invited_by_user_id, status, expires_at)
         VALUES ($1,$2,'new.hosp.coord@demo.lifeline.test','HOSPITAL',ARRAY['IN-DEMO-01'],$3,$4,'PENDING',$5)`,
        [SEED_IDS.tenantDemo, SEED_IDS.orgHospRiverview, hashOpaqueToken(validInv), SEED_IDS.userAdmin, new Date(Date.now() + 3_600_000).toISOString()]
      );
      const tamper = await request(app).post('/api/v1/auth/invitations/accept').send({
        token: validInv,
        password: 'InviteStrongPassword!1',
        displayName: 'Tamper Try',
        roleCode: 'ADMIN',
        organizationId: TENANT_B_ORG_ID,
      });
      expect(tamper.status).toBe(400);

      // Authenticated wrong recipient cannot steal/burn the invitation
      const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      const wrongRecipient = await request(app)
        .post('/api/v1/auth/invitations/accept')
        .set('Cookie', patient.cookies)
        .send({ token: validInv, password: 'InviteStrongPassword!1', displayName: 'Wrong Acct' });
      expect(wrongRecipient.status).toBe(403);
      expect(wrongRecipient.body.error.code).toBe('INVITATION_RECIPIENT_MISMATCH');

      // Cross-tenant invitation cannot be accepted by demo-tenant user
      const foreignInv = generateOpaqueToken(32);
      await db.query(
        `INSERT INTO user_invitations (tenant_id, organization_id, email, role_code, token_hash, invited_by_user_id, status, expires_at)
         VALUES ($1,$2,'patient.kiran@demo.lifeline.test','HOSPITAL',$3,$4,'PENDING',$5)`,
        [TENANT_B_ID, TENANT_B_ORG_ID, hashOpaqueToken(foreignInv), SEED_IDS.userAdmin, new Date(Date.now() + 3_600_000).toISOString()]
      );
      const crossTenantAccept = await request(app)
        .post('/api/v1/auth/invitations/accept')
        .set('Cookie', patient.cookies)
        .send({ token: foreignInv, password: 'InviteStrongPassword!1', displayName: 'Cross Tenant' });
      expect(crossTenantAccept.status).toBe(403);
      expect(crossTenantAccept.body.error.code).toBe('INVITATION_TENANT_MISMATCH');

      // Two simultaneous concurrent accepts -> EXACTLY 1 succeeds (201), 1 fails (400)!
      const [a1, a2] = await Promise.all([
        request(app).post('/api/v1/auth/invitations/accept').send({
          token: validInv,
          password: 'InviteStrongPassword!1',
          displayName: 'Riverview Coord New',
        }),
        request(app).post('/api/v1/auth/invitations/accept').send({
          token: validInv,
          password: 'InviteStrongPassword!1',
          displayName: 'Riverview Coord New',
        }),
      ]);
      expect([a1.status, a2.status].sort()).toEqual([201, 400]);

      // Replay fails
      expect(
        (await request(app).post('/api/v1/auth/invitations/accept').send({
          token: validInv,
          password: 'InviteStrongPassword!1',
          displayName: 'Replay',
        })).status
      ).toBe(400);

      // Provisioned user logs in cleanly with EXACT invited role & org
      const newLogin = await loginAs(app, 'new.hosp.coord@demo.lifeline.test', 'InviteStrongPassword!1');
      expect(newLogin.status).toBe(200);
      expect(newLogin.body.data.user.activeRole).toBe('HOSPITAL');
      expect(newLogin.body.data.user.activeOrganizationId).toBe(SEED_IDS.orgHospRiverview);
      expect(newLogin.body.data.user.tenantId).toBe(SEED_IDS.tenantDemo);
    });

    it('redacts sensitive token and password fields in Pino logger config', () => {
      for (const path of [
        '*.password',
        '*.currentPassword',
        '*.newPassword',
        '*.resetToken',
        '*.inviteToken',
        '*.invitationToken',
        '*.devResetToken',
        'req.body.token',
        'req.query.token',
      ]) {
        expect(LOG_REDACT_PATHS).toContain(path);
      }
    });
  });
});
