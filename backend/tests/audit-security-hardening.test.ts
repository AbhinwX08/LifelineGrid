import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';

const DEMO_PASSWORD = process.env['DEMO_PASSWORD'] || 'LifelineDemo!2026';

function extractCookieValue(res: request.Response, cookieName: string): string | null {
  const header = res.headers['set-cookie'];
  const list = Array.isArray(header) ? header : header ? [header] : [];
  for (const entry of list) {
    if (entry.startsWith(`${cookieName}=`)) {
      return entry.split(';')[0]!.slice(cookieName.length + 1);
    }
  }
  return null;
}

describe('Master Audit Security & Integrity Regressions (LG-AUD-001..003)', () => {
  let db: DatabaseClient;
  const app = createApp();

  beforeAll(async () => {
    process.env['DATABASE_ENGINE'] = 'pglite';
    process.env['PGLITE_DATA_DIR'] = 'memory://';
    process.env['DEMO_CLOCK_MODE'] = 'fixed';
    process.env['RATE_LIMIT_MAX_REQUESTS'] = '1000';
    db = (await getDatabaseClient())!;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('enforces CSRF protection on /routing/calculate, /simulation/runs, /simulation/runs/:id/control, and /tracking/ambulances/:id/location', async () => {
    const admin = request.agent(app);
    const loginRes = await admin
      .post('/api/v1/auth/login')
      .send({ email: 'admin@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(loginRes.status).toBe(200);
    const csrf = extractCookieValue(loginRes, 'lg_csrf');
    expect(csrf).toBeTruthy();

    const ambRes = await db.query<{ id: string }>(`SELECT id FROM ambulances LIMIT 1`);
    const ambId = ambRes.rows[0]!.id;

    // Missing X-CSRF-Token must be rejected with 403
    expect(
      (
        await admin.post('/api/v1/routing/calculate').send({
          originLat: 30.7333,
          originLng: 76.7794,
          destLat: 30.7649,
          destLng: 76.7749,
        })
      ).status
    ).toBe(403);

    expect(
      (await admin.post('/api/v1/simulation/runs').send({ scenarioCode: 'stable' })).status
    ).toBe(403);

    expect(
      (
        await admin
          .post(`/api/v1/simulation/runs/${ambId}/control`)
          .send({ action: 'pause' })
      ).status
    ).toBe(403);

    expect(
      (
        await admin
          .post(`/api/v1/tracking/ambulances/${ambId}/location`)
          .send({ latitude: 30.74, longitude: 76.78 })
      ).status
    ).toBe(403);

    // Valid X-CSRF-Token succeeds on /routing/calculate (Haversine fallback, zero external calls)
    const okRoute = await admin
      .post('/api/v1/routing/calculate')
      .set('X-CSRF-Token', csrf!)
      .send({
        originLat: 30.7333,
        originLng: 76.7794,
        destLat: 30.7649,
        destLng: 76.7749,
      });
    expect(okRoute.status).toBe(200);
  });

  it('blocks AMBULANCE_CREW from spoofing another ambulance location and rejects stale out-of-order GPS updates', async () => {
    const crew = request.agent(app);
    const crewLogin = await crew
      .post('/api/v1/auth/login')
      .send({ email: 'crew.c3@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(crewLogin.status).toBe(200);
    const crewCsrf = extractCookieValue(crewLogin, 'lg_csrf')!;

    // Find an ambulance NOT assigned to crew.c3
    const otherAmb = await db.query<{ id: string }>(
      `SELECT a.id FROM ambulances a
       WHERE a.id NOT IN (
         SELECT ac.ambulance_id
         FROM crew_members cm
         JOIN users u ON u.id = cm.user_id
         JOIN ambulance_crews ac ON ac.id = cm.crew_id
         WHERE u.email = 'crew.c3@demo.lifeline.test' AND ac.ambulance_id IS NOT NULL
       )
       LIMIT 1`
    );
    expect(otherAmb.rows[0]?.id).toBeTruthy();

    const spoofRes = await crew
      .post(`/api/v1/tracking/ambulances/${otherAmb.rows[0]!.id}/location`)
      .set('X-CSRF-Token', crewCsrf)
      .send({ latitude: 30.75, longitude: 76.79 });
    expect(spoofRes.status).toBe(403);

    // Admin updates with newer timestamp, then stale timestamp must return 409
    const admin = request.agent(app);
    const adminLogin = await admin
      .post('/api/v1/auth/login')
      .send({ email: 'admin@demo.lifeline.test', password: DEMO_PASSWORD });
    const adminCsrf = extractCookieValue(adminLogin, 'lg_csrf')!;

    const newerTs = new Date(Date.now() + 60_000).toISOString();
    const olderTs = new Date(Date.now() - 60_000).toISOString();
    const targetId = otherAmb.rows[0]!.id;

    const first = await admin
      .post(`/api/v1/tracking/ambulances/${targetId}/location`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ latitude: 30.7511, longitude: 76.7911, recordedAt: newerTs });
    expect(first.status).toBe(200);

    const stale = await admin
      .post(`/api/v1/tracking/ambulances/${targetId}/location`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ latitude: 30.1111, longitude: 76.1111, recordedAt: olderTs });
    expect(stale.status).toBe(409);
    expect(stale.body?.error?.code).toBe('STALE_LOCATION_UPDATE');

    // Confirm newer coordinates were preserved
    const check = await db.query<{ current_latitude: string | number }>(
      `SELECT current_latitude FROM ambulances WHERE id = $1`,
      [targetId]
    );
    expect(Number(check.rows[0]?.current_latitude)).toBeCloseTo(30.7511, 3);
  });

  it('debounces repeated anonymous POST /api/v1/public-stats/refresh requests', async () => {
    const first = await request(app).post('/api/v1/public-stats/refresh').send({});
    expect(first.status).toBe(200);
    // Immediate retry must be served from cooldown without re-fetching upstream providers
    const second = await request(app).post('/api/v1/public-stats/refresh').send({});
    expect(second.status).toBe(200);
    expect(second.body?.data?.refreshed).toBe(false);
    expect(second.body?.data?.reason).toBe('COOLDOWN_ACTIVE');
    expect(second.body?.data?.retryAfterSeconds).toBeGreaterThan(0);
  });
});
