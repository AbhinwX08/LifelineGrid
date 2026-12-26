import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { deterministicUuid } from '../src/db/seed-ids.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const MIGRATION_0014_PATH = path.resolve(
  process.cwd(),
  '..',
  'database',
  'migrations',
  '0014_normalize_referral_review_permission.sql'
);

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

async function createIsolatedPermissionDb() {
  const pg = new PGlite();
  await pg.exec(`
    CREATE TABLE roles (
      id UUID PRIMARY KEY,
      code TEXT NOT NULL UNIQUE
    );
    CREATE TABLE permissions (
      id UUID PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      domain TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE role_permissions (
      role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    );
    INSERT INTO roles (id, code) VALUES
      ('00000000-0000-4000-8000-000000000001', 'CLINICIAN'),
      ('00000000-0000-4000-8000-000000000002', 'ADMIN'),
      ('00000000-0000-4000-8000-000000000003', 'HOSPITAL');
    INSERT INTO permissions (id, code, domain, description) VALUES
      ('10000000-0000-4000-8000-000000000099', 'facility:read', 'hospitals', 'Unrelated permission');
    INSERT INTO role_permissions (role_id, permission_id) VALUES
      ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000099');
  `);
  return pg;
}

describe('LG-004: Permission normalization (referral:review -> referral.review)', () => {
  const migrationSql = fs.readFileSync(MIGRATION_0014_PATH, 'utf8');

  it('migrates legacy-only referral:review to referral.review preserving assignments and unrelated permissions', async () => {
    const pg = await createIsolatedPermissionDb();
    try {
      await pg.exec(`
        INSERT INTO permissions (id, code, domain, description) VALUES
          ('10000000-0000-4000-8000-000000000001', 'referral:review', 'referrals', 'Review referral packets');
        INSERT INTO role_permissions (role_id, permission_id) VALUES
          ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
          ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001');
      `);

      await pg.exec(migrationSql);
      // Re-run to verify idempotency
      await pg.exec(migrationSql);

      const perms = await pg.query<{ code: string }>(`SELECT code FROM permissions ORDER BY code`);
      expect(perms.rows.map((r) => r.code)).toEqual(['facility:read', 'referral.review']);

      const grants = await pg.query<{ role_code: string; perm_code: string }>(
        `SELECT r.code AS role_code, p.code AS perm_code
         FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id
         JOIN permissions p ON p.id = rp.permission_id
         ORDER BY r.code, p.code`
      );
      expect(grants.rows).toEqual([
        { role_code: 'ADMIN', perm_code: 'referral.review' },
        { role_code: 'CLINICIAN', perm_code: 'referral.review' },
        { role_code: 'HOSPITAL', perm_code: 'facility:read' },
      ]);
    } finally {
      await pg.close();
    }
  });

  it('keeps canonical-only referral.review unchanged (safe no-op)', async () => {
    const pg = await createIsolatedPermissionDb();
    try {
      await pg.exec(`
        INSERT INTO permissions (id, code, domain, description) VALUES
          ('10000000-0000-4000-8000-000000000002', 'referral.review', 'clinician', 'Review referral packets');
        INSERT INTO role_permissions (role_id, permission_id) VALUES
          ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002');
      `);

      await pg.exec(migrationSql);

      const perms = await pg.query<{ code: string }>(`SELECT code FROM permissions ORDER BY code`);
      expect(perms.rows.map((r) => r.code)).toEqual(['facility:read', 'referral.review']);

      const grants = await pg.query<{ role_code: string; perm_code: string }>(
        `SELECT r.code AS role_code, p.code AS perm_code
         FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id
         JOIN permissions p ON p.id = rp.permission_id
         ORDER BY r.code, p.code`
      );
      expect(grants.rows).toEqual([
        { role_code: 'CLINICIAN', perm_code: 'referral.review' },
        { role_code: 'HOSPITAL', perm_code: 'facility:read' },
      ]);
    } finally {
      await pg.close();
    }
  });

  it('merges overlapping and distinct role assignments when BOTH records exist without duplicates', async () => {
    const pg = await createIsolatedPermissionDb();
    try {
      await pg.exec(`
        INSERT INTO permissions (id, code, domain, description) VALUES
          ('10000000-0000-4000-8000-000000000001', 'referral:review', 'referrals', 'Legacy'),
          ('10000000-0000-4000-8000-000000000002', 'referral.review', 'clinician', 'Canonical');
        INSERT INTO role_permissions (role_id, permission_id) VALUES
          ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
          ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001'),
          ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002');
      `);

      await pg.exec(migrationSql);
      await pg.exec(migrationSql);

      const perms = await pg.query<{ code: string }>(`SELECT code FROM permissions ORDER BY code`);
      expect(perms.rows.map((r) => r.code)).toEqual(['facility:read', 'referral.review']);

      const grants = await pg.query<{ role_code: string; perm_code: string }>(
        `SELECT r.code AS role_code, p.code AS perm_code
         FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id
         JOIN permissions p ON p.id = rp.permission_id
         ORDER BY r.code, p.code`
      );
      expect(grants.rows).toEqual([
        { role_code: 'ADMIN', perm_code: 'referral.review' },
        { role_code: 'CLINICIAN', perm_code: 'referral.review' },
        { role_code: 'HOSPITAL', perm_code: 'facility:read' },
      ]);
    } finally {
      await pg.close();
    }
  });

  describe('Live seeded runtime & authorization checks', () => {
    const app = createApp();
    let db: DatabaseClient;

    beforeAll(async () => {
      const client = await getDatabaseClient();
      if (!client) throw new Error('Test DB not initialized');
      db = client;
      await runMigrations(db);
      await runSeeds(db);
      // Re-run seed to confirm idempotency never re-creates referral:review
      await runSeeds(db);
    });

    afterAll(async () => {
      await closeDatabasePool();
    });

    it('contains only canonical referral.review after repeated seeding and reports clean RBAC audit', async () => {
      const permRows = await db.query<{ code: string }>(
        `SELECT code FROM permissions WHERE code IN ('referral:review', 'referral.review') ORDER BY code`
      );
      expect(permRows.rows.map((r) => r.code)).toEqual(['referral.review']);

      const roleRows = await db.query<{ role_code: string }>(
        `SELECT r.code AS role_code
         FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id
         JOIN permissions p ON p.id = rp.permission_id
         WHERE p.code = 'referral.review'
         ORDER BY r.code`
      );
      expect(roleRows.rows.map((r) => r.role_code)).toEqual(['ADMIN', 'CLINICIAN']);

      const admin = await loginAs(app, 'admin@demo.lifeline.test');
      const matrix = await request(app)
        .get('/api/v1/admin/ecosystem/roles-matrix')
        .set('Cookie', admin.cookies);
      expect(matrix.status).toBe(200);
      expect(matrix.body.data.permissionNamingAudit.hasReferralColonReview).toBe(false);
      expect(matrix.body.data.permissionNamingAudit.hasReferralDotReview).toBe(true);
    });

    it('enforces canonical referral.review strictly (rejects legacy alias and unauthorized roles/spoofs)', async () => {
      const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
      const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      const hospital = await loginAs(app, 'ed.northgate@demo.lifeline.test');

      const ov = await request(app)
        .get('/api/v1/clinicians/me/overview')
        .set('Cookie', clinician.cookies);
      expect(ov.status).toBe(200);
      expect(ov.body.data.permissionSummary.canReview).toBe(true);
      const referralId = ov.body.data.packets[0].id as string;

      // Non-clinician roles denied even if sending spoofed permission header/field
      for (const sess of [patient, hospital]) {
        const denied = await request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/review`)
          .set('Cookie', sess.cookies)
          .set('X-CSRF-Token', sess.csrf)
          .set('X-Permissions', 'referral.review')
          .send({
            outcome: 'APPROVED',
            reviewNote: 'Unauthorized spoof attempt.',
            permission: 'referral.review',
          });
        expect(denied.status).toBe(403);
      }

      // Authorized clinician succeeds using canonical referral.review
      const okReview = await request(app)
        .post(`/api/v1/clinicians/packets/${referralId}/review`)
        .set('Cookie', clinician.cookies)
        .set('X-CSRF-Token', clinician.csrf)
        .send({
          outcome: 'APPROVED',
          reviewNote: 'Canonical referral.review verification pass.',
        });
      expect(okReview.status).toBe(201);

      // Temporarily swap clinician grant to legacy-only 'referral:review' to prove alias is removed
      const clinRoleId = deterministicUuid('role:CLINICIAN');
      const canonicalPermId = deterministicUuid('perm:referral.review');
      const legacyPermId = deterministicUuid('perm:referral:review');

      try {
        await db.query(
          `INSERT INTO permissions (id, code, domain, description)
           VALUES ($1, 'referral:review', 'referrals', 'Temporary legacy test row')
           ON CONFLICT (code) DO NOTHING`,
          [legacyPermId]
        );
        await db.query(
          `DELETE FROM role_permissions WHERE role_id = $1 AND permission_id = $2`,
          [clinRoleId, canonicalPermId]
        );
        await db.query(
          `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [clinRoleId, legacyPermId]
        );

        const deniedLegacyOnly = await request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/review`)
          .set('Cookie', clinician.cookies)
          .set('X-CSRF-Token', clinician.csrf)
          .send({
            outcome: 'APPROVED',
            reviewNote: 'Must be denied when only legacy alias exists.',
          });
        expect(deniedLegacyOnly.status).toBe(403);
        expect(deniedLegacyOnly.body.error.code).toBe('CLINICIAN_REVIEW_PERMISSION_DENIED');
      } finally {
        // Restore canonical state cleanly even if assertions fail
        await db.query(`DELETE FROM role_permissions WHERE role_id = $1 AND permission_id = $2`, [
          clinRoleId,
          legacyPermId,
        ]);
        await db.query(
          `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [clinRoleId, canonicalPermId]
        );
        await db.query(`DELETE FROM permissions WHERE code = 'referral:review'`);
      }
    });
  });
});
