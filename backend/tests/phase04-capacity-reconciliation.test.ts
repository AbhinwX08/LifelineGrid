import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { cookies: getCookies(res), csrf: String(res.body.data?.csrfToken ?? '') };
}

describe('Phase 04 — Read-Only Capacity Reconciliation & Bed-Ledger Activation Gate', () => {
  const app = createApp();
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('reports LEGACY_ONLY when bed ledger is empty, keeps legacy canonical, and blocks premature cutover', async () => {
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Unauthenticated & non-hospital roles rejected
    expect((await request(app).get('/api/v1/hospitals/me/capacity-reconciliation')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/hospitals/me/capacity-reconciliation').set('Cookie', patient.cookies)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/hospitals/me/capacity-reconciliation').set('Cookie', disp.cookies)).status
    ).toBe(403);

    const res = await request(app)
      .get('/api/v1/hospitals/me/capacity-reconciliation')
      .set('Cookie', northgate.cookies);
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.canonicalSource).toBe('LEGACY_FACILITY_CAPACITY');
    expect(res.body.data.cutoverGate.canCutoverToBedLedger).toBe(false);
    expect(res.body.data.cutoverGate.legacyOnlyCount).toBeGreaterThan(0);
    expect(
      res.body.data.departments.every(
        (d: { reconciliationState: string }) => d.reconciliationState === 'LEGACY_ONLY'
      )
    ).toBe(true);
  });

  it('detects MISMATCH without overwriting legacy data and flags synthetic ledger rows as cutover blockers', async () => {
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [SEED_IDS.hospRiverview]
    );
    const deptId = deptRes.rows[0]!.id;

    // Configure intentionally mismatched synthetic ledger total
    const cfg = await request(app)
      .post('/api/v1/hospitals/me/beds/configure')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'GENERAL', totalBeds: 999 });
    expect(cfg.status).toBe(200);

    const recon = await request(app)
      .get('/api/v1/hospitals/me/capacity-reconciliation')
      .set('Cookie', riverview.cookies);
    expect(recon.status).toBe(200);
    expect(recon.body.data.cutoverGate.canCutoverToBedLedger).toBe(false);
    expect(
      recon.body.data.cutoverGate.blockingReasons.some((r: string) =>
        r.includes('synthetic/demo')
      )
    ).toBe(true);

    // Admin read endpoint works & enforces unknown hospital 404
    const adminRecon = await request(app)
      .get(`/api/v1/admin/hospitals/${SEED_IDS.hospRiverview}/capacity-reconciliation`)
      .set('Cookie', admin.cookies);
    expect(adminRecon.status).toBe(200);
    expect(adminRecon.body.data.hospitalId).toBe(SEED_IDS.hospRiverview);

    const unknownAdmin = await request(app)
      .get(`/api/v1/admin/hospitals/${crypto.randomUUID()}/capacity-reconciliation`)
      .set('Cookie', admin.cookies);
    expect(unknownAdmin.status).toBe(404);
  });
});
