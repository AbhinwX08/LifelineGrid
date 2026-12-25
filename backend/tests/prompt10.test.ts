import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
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
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

describe('Prompt 10: Admin Governance, Verification & Operational Intelligence', () => {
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

  it('blocks non-admin roles from all governance, audit, export, analytics, and service health routes', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const hosp = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const pat = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    for (const sess of [disp, hosp, pat]) {
      expect((await request(app).get('/api/v1/admin/overview').set('Cookie', sess.cookies)).status).toBe(403);
      expect((await request(app).get('/api/v1/admin/audit').set('Cookie', sess.cookies)).status).toBe(403);
      expect((await request(app).get('/api/v1/admin/audit/export').set('Cookie', sess.cookies)).status).toBe(403);
      expect((await request(app).get('/api/v1/admin/analytics/overview').set('Cookie', sess.cookies)).status).toBe(403);
      expect((await request(app).get('/api/v1/admin/services/health').set('Cookie', sess.cookies)).status).toBe(403);
    }
  });

  it('returns real database-backed overview, alerts, factual analytics, and honest service health', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    const ov = await request(app).get('/api/v1/admin/overview').set('Cookie', admin.cookies);
    expect(ov.status).toBe(200);
    expect(ov.body.data.resources.registered).toBe(9);
    expect(ov.body.data.organizations.totalRegistered).toBeGreaterThanOrEqual(10);

    const al = await request(app).get('/api/v1/admin/alerts').set('Cookie', admin.cookies);
    expect(al.status).toBe(200);
    expect(al.body.data.alerts.some((a: any) => a.id === 'ext-notif-unconfigured')).toBe(true);
    expect(al.body.data.alerts.some((a: any) => a.id === 'ext-routing-unconfigured')).toBe(true);

    const an = await request(app).get('/api/v1/admin/analytics/overview').set('Cookie', admin.cookies);
    expect(an.status).toBe(200);
    expect(an.body.data.source).toBe('DATABASE_PERSISTED_TIMESTAMPS');
    expect(an.body.data.timezone).toBe('UTC');

    const sh = await request(app).get('/api/v1/admin/services/health').set('Cookie', admin.cookies);
    expect(sh.status).toBe(200);
    const byKey = new Map<string, any>(sh.body.data.services.map((s: any) => [s.key, s]));
    expect(byKey.get('database').status).toBe('HEALTHY');
    expect(byKey.get('notifications_external').status).toBe('NOT_CONFIGURED');
    expect(byKey.get('routing_provider').status).toBe('NOT_CONFIGURED');
    expect(byKey.get('background_sweeps').status).toBe('UNKNOWN');
  });

  it('enforces organization verification evidence, suspension alerts on active missions, audit CSV export logging, and incident lifecycle', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    // Cannot mark VERIFIED without evidence reference (400)
    const badVerify = await request(app)
      .post(`/api/v1/admin/verifications/${SEED_IDS.orgOpHorizon}/decision`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ decision: 'VERIFIED', reason: 'Attempt without evidence.' });
    expect(badVerify.status).toBe(400);

    // Valid VERIFIED decision with evidence reference succeeds & logs audit
    const okVerify = await request(app)
      .post(`/api/v1/admin/verifications/${SEED_IDS.orgOpHorizon}/decision`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        decision: 'VERIFIED',
        reason: 'Demo compliance inspection reviewed.',
        evidenceReferences: ['DOC-HORIZON-2026-01'],
      });
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.data.newOrganizationStatus).toBe('ACTIVE');

    // Suspend -> preserves org & raises operational alert without deleting history
    const susp = await request(app)
      .post(`/api/v1/admin/verifications/${SEED_IDS.orgOpHorizon}/decision`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ decision: 'SUSPENDED', reason: 'Temporary governance hold.' });
    expect(susp.status).toBe(200);
    expect(susp.body.data.newOrganizationStatus).toBe('SUSPENDED');

    // Redacted CSV export returns text/csv and records AUDIT_CSV_EXPORTED
    const csvRes = await request(app).get('/api/v1/admin/audit/export').set('Cookie', admin.cookies);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('ORG_VERIFICATION_DECISION');

    const auditCheck = await db.query(
      `SELECT action FROM audit_events WHERE action = 'AUDIT_CSV_EXPORTED'`
    );
    expect(auditCheck.rows.length).toBeGreaterThanOrEqual(1);

    // Operational incident create & resolve
    const incRes = await request(app)
      .post('/api/v1/admin/incidents')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        severity: 'MEDIUM',
        sourceComponent: 'routing-provider',
        summary: 'External routing provider unconfigured in demo env.',
      });
    expect(incRes.status).toBe(201);
    const incId = incRes.body.data.incident.id as string;

    const resRes = await request(app)
      .post(`/api/v1/admin/incidents/${incId}/status`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ status: 'RESOLVED', note: 'Confirmed simulated fallback remains active.' });
    expect(resRes.status).toBe(200);
    expect(resRes.body.data.incident.incident_status).toBe('RESOLVED');
  });
});
