import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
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

describe('LG-001: Admin audit CSV export endpoint & security', () => {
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

  it('rejects unauthenticated requests with 401 JSON', async () => {
    const res = await request(app).get('/api/v1/admin/audit/export');
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.success).toBe(false);
  });

  it('rejects non-admin authenticated roles with 403', async () => {
    for (const email of [
      'patient.kiran@demo.lifeline.test',
      'dispatch.maya@demo.lifeline.test',
      'ed.riverview@demo.lifeline.test',
    ]) {
      const sess = await loginAs(app, email);
      const res = await request(app).get('/api/v1/admin/audit/export').set('Cookie', sess.cookies);
      expect(res.status).toBe(403);
      expect(res.headers['content-type']).toContain('application/json');
    }
  });

  it('exports redacted CSV with expected headers, filename, CORS exposed header, and audit trail', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const res = await request(app)
      .get('/api/v1/admin/audit/export')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', admin.cookies);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe('attachment; filename="lifeline-audit-redacted.csv"');
    expect(res.headers['access-control-expose-headers']).toContain('Content-Disposition');

    const lines = res.text.trim().split('\n');
    expect(lines[0]).toBe(
      'id,event_timestamp,action,entity_type,entity_id,actor_role,organization_name,source,reason'
    );
    expect(res.text).not.toContain('password_hash');

    const auditCheck = await db.query(
      `SELECT action FROM audit_events WHERE action = 'AUDIT_CSV_EXPORTED'`
    );
    expect(auditCheck.rows.length).toBeGreaterThanOrEqual(1);
  });

  it('supports action and entityId filters without leaking unrelated rows', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const res = await request(app)
      .get('/api/v1/admin/audit/export?action=AUDIT_CSV_EXPORTED')
      .set('Cookie', admin.cookies);

    expect(res.status).toBe(200);
    const lines = res.text.trim().split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const row of lines.slice(1)) {
      expect(row).toContain('AUDIT_CSV_EXPORTED');
    }

    const emptyFilter = await request(app)
      .get('/api/v1/admin/audit/export?action=__NO_SUCH_AUDIT_ACTION_LG001__')
      .set('Cookie', admin.cookies);
    expect(emptyFilter.status).toBe(200);
    expect(emptyFilter.text.trim().split('\n')).toHaveLength(1);
  });

  it('enforces tenant isolation on exported audit rows', async () => {
    const otherTenantId = '00000000-0000-4000-8000-00000000f001';
    const markerAction = 'TENANT_ISOLATION_PROBE_LG001';

    await db.query(
      `INSERT INTO tenants (id, tenant_code, name, jurisdiction_code, status)
       VALUES ($1, 'lg001-other-tenant', 'LG001 Isolated Tenant', 'IN-OTHER', 'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [otherTenantId]
    );
    await db.query(
      `INSERT INTO audit_events (tenant_id, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1, $2, 'system', 'probe-1', 'Must not leak across tenants.', 'TEST', CURRENT_TIMESTAMP)`,
      [otherTenantId, markerAction]
    );

    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const res = await request(app)
      .get(`/api/v1/admin/audit/export?action=${markerAction}`)
      .set('Cookie', admin.cookies);

    expect(res.status).toBe(200);
    expect(res.text).not.toContain(markerAction);
    expect(res.text.trim().split('\n')).toHaveLength(1);
  });
});
