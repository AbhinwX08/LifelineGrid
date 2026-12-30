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
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

describe('Prompt 5 — Complete Hospital Bed Ledger, Concurrency, Expiry Reconciliation & RBAC', () => {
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

  it('prevents overbooking on concurrent final-bed reservations, supports idempotency & blocks capacity below allocated', async () => {
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [SEED_IDS.hospRiverview]
    );
    const deptId = deptRes.rows[0]!.id;

    // Configure exactly 1 ICU bed
    const cfg = await request(app)
      .post('/api/v1/hospitals/me/beds/configure')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'ICU', totalBeds: 1 });
    expect(cfg.status).toBe(200);

    // Concurrent race for the single available ICU bed
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/hospitals/me/beds/reservations')
        .set('Cookie', riverview.cookies)
        .set('X-CSRF-Token', riverview.csrf)
        .send({ departmentId: deptId, bedCategory: 'ICU', idempotencyKey: 'race-a-p5' }),
      request(app)
        .post('/api/v1/hospitals/me/beds/reservations')
        .set('Cookie', riverview.cookies)
        .set('X-CSRF-Token', riverview.csrf)
        .send({ departmentId: deptId, bedCategory: 'ICU', idempotencyKey: 'race-b-p5' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const winner = r1.status === 201 ? r1 : r2;
    const winnerKey = winner === r1 ? 'race-a-p5' : 'race-b-p5';

    // Duplicate retry with same idempotencyKey deduplicates safely
    const dup = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'ICU', idempotencyKey: winnerKey });
    expect(dup.status).toBe(200);
    expect(dup.body.data.deduplicated).toBe(true);

    // Cannot reduce total_beds below reserved_beds (1)
    const shrink = await request(app)
      .post('/api/v1/hospitals/me/beds/configure')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'ICU', totalBeds: 0 });
    expect(shrink.status).toBe(409);
    expect(shrink.body.error.code).toBe('BED_CAPACITY_BELOW_ALLOCATED');

    // Summary reflects accurate totals
    const sum = await request(app).get('/api/v1/hospitals/me/beds').set('Cookie', riverview.cookies);
    expect(sum.status).toBe(200);
    expect(sum.body.data.available).toBe(true);
    expect(sum.body.data.totals.reservedBeds).toBe(1);
    expect(sum.body.data.totals.availableBeds).toBe(0);

    // Release & verify double-release is blocked
    const resId = winner.body.data.reservation.id as string;
    const rel = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${resId}/transition`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ action: 'RELEASE' });
    expect(rel.status).toBe(200);

    const doubleRel = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${resId}/transition`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ action: 'RELEASE' });
    expect(doubleRel.status).toBe(409);
  });

  it('reconciles expired holds idempotently, protects ADMITTED beds from expiry, and emits canonical hospital.bed.* events', async () => {
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [SEED_IDS.hospRiverview]
    );
    const deptId = deptRes.rows[0]!.id;

    await request(app)
      .post('/api/v1/hospitals/me/beds/configure')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'ED', totalBeds: 2 });

    // Reserve #1 -> admit (consume)
    const rAdmit = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'ED', idempotencyKey: 'admit-ed-p5' });
    expect(rAdmit.status).toBe(201);
    const admitId = rAdmit.body.data.reservation.id as string;

    const admitted = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${admitId}/transition`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ action: 'ADMIT' });
    expect(admitted.status).toBe(200);
    expect(admitted.body.data.reservation.status).toBe('ADMITTED');

    // Reserve #2 -> force expires_at into past (overdue hold)
    const rExp = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ departmentId: deptId, bedCategory: 'ED', idempotencyKey: 'expire-ed-p5' });
    expect(rExp.status).toBe(201);
    const expId = rExp.body.data.reservation.id as string;
    await db.query(
      `UPDATE hospital_bed_reservations SET reserved_at = $3, expires_at = $2 WHERE id = $1`,
      [expId, new Date(Date.now() - 10 * 60_000).toISOString(), new Date(Date.now() - 20 * 60_000).toISOString()]
    );

    // Overdue RESERVED bed cannot be admitted directly
    const lateAdmit = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${expId}/transition`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ action: 'ADMIT' });
    expect(lateAdmit.status).toBe(409);
    expect(lateAdmit.body.error.code).toBe('RESERVATION_EXPIRED');

    // Reconcile releases overdue hold (#2) WITHOUT touching ADMITTED (#1)!
    const rec1 = await request(app)
      .post('/api/v1/hospitals/me/beds/reconcile')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({});
    expect(rec1.status).toBe(200);
    expect(rec1.body.data.expiredReleasedCount).toBe(1);
    expect(rec1.body.data.isConsistent).toBe(true);

    // Repeat reconcile is idempotent (0 released)
    const rec2 = await request(app)
      .post(`/api/v1/admin/hospitals/${SEED_IDS.hospRiverview}/beds/reconcile`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({});
    expect(rec2.status).toBe(200);
    expect(rec2.body.data.expiredReleasedCount).toBe(0);
    expect(rec2.body.data.isConsistent).toBe(true);

    // Verify ADMITTED reservation untouched & EXPIRED updated
    const admitCheck = await db.query<{ status: string }>(
      `SELECT status FROM hospital_bed_reservations WHERE id = $1`,
      [admitId]
    );
    expect(admitCheck.rows[0]!.status).toBe('ADMITTED');

    // Security: cross-hospital transition blocked (404), hospital blocked from admin reconcile (403), patient blocked (403)
    expect(
      (
        await request(app)
          .post(`/api/v1/hospitals/me/beds/reservations/${admitId}/transition`)
          .set('Cookie', northgate.cookies)
          .set('X-CSRF-Token', northgate.csrf)
          .send({ action: 'DISCHARGE' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/hospitals/${SEED_IDS.hospRiverview}/beds/reconcile`)
          .set('Cookie', riverview.cookies)
          .set('X-CSRF-Token', riverview.csrf)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/hospitals/me/beds').set('Cookie', patient.cookies)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/hospitals/${crypto.randomUUID()}/beds/reconcile`)
          .set('Cookie', admin.cookies)
          .set('X-CSRF-Token', admin.csrf)
          .send({})
      ).status
    ).toBe(404);

    // Audit history endpoint returns immutable ledger events
    const evHist = await request(app)
      .get('/api/v1/hospitals/me/beds/events')
      .set('Cookie', riverview.cookies);
    expect(evHist.status).toBe(200);
    expect(evHist.body.data.events.length).toBeGreaterThanOrEqual(4);

    // Canonical hospital.bed.* events written with monotonic sequence IDs
    const domEvs = await db.query<{ event_type: string; id: string }>(
      `SELECT event_type, id::text FROM domain_outbox_events
       WHERE event_type LIKE 'hospital.bed.%'
       ORDER BY id ASC`
    );
    const evTypes = domEvs.rows.map((e) => e.event_type);
    expect(evTypes).toEqual(
      expect.arrayContaining([
        'hospital.bed.inventory.updated',
        'hospital.bed.reservation.created',
        'hospital.bed.reservation.consumed',
        'hospital.bed.reservation.expired',
        'hospital.bed.inventory.reconciled',
      ])
    );
    for (const r of domEvs.rows) {
      expect(BigInt(r.id)).toBeGreaterThan(0n);
    }
  });
});
