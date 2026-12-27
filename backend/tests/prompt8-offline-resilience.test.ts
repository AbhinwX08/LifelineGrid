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

describe('Prompt 8 — Offline Sync Reconciliation, Stale GPS Guard & Online-Only Enforcement', () => {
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

  it('reconciles bounded batches idempotently, rejects online-only replays, protects newer GPS from stale updates & emits canonical events', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');

    // Patient blocked (403) from submitting offline sync batches
    expect(
      (
        await request(app)
          .post('/api/v1/offline-sync/batches')
          .set('Cookie', patient.cookies)
          .set('X-CSRF-Token', patient.csrf)
          .send({
            deviceReference: 'pat-dev-1',
            events: [
              {
                clientEventId: 'e-1',
                idempotencyKey: 'pat-idem-1',
                eventType: 'OPERATIONAL_NOTE',
                occurredAt: new Date().toISOString(),
                payload: { note: 'Unauthorized' },
              },
            ],
          })
      ).status
    ).toBe(403);

    const ambRes = await db.query<{ id: string }>(
      `SELECT id FROM ambulances WHERE tenant_id = $1 ORDER BY vehicle_code ASC LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    const ambId = ambRes.rows[0]!.id;
    const newerTs = new Date(Date.now() - 60_000).toISOString();
    const olderTs = new Date(Date.now() - 30 * 60_000).toISOString();

    await db.query(
      `UPDATE ambulances SET current_latitude = 12.9712, current_longitude = 77.5905, last_location_at = $2 WHERE id = $1`,
      [ambId, newerTs]
    );

    const batchRes = await request(app)
      .post('/api/v1/offline-sync/batches')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        deviceReference: 'rural-tablet-01',
        ambulanceId: ambId,
        events: [
          {
            clientEventId: 'ev-online-only',
            idempotencyKey: 'p8-idem-online-only',
            eventType: 'ACCEPT_REFERRAL',
            occurredAt: new Date().toISOString(),
            payload: { attempt: 'offline-accept' },
          },
          {
            clientEventId: 'ev-stale-gps',
            idempotencyKey: 'p8-idem-stale-gps',
            eventType: 'LOCATION_UPDATE',
            occurredAt: olderTs,
            payload: { latitude: 12.1111, longitude: 77.1111 },
          },
          {
            clientEventId: 'ev-phone-note',
            idempotencyKey: 'p8-idem-phone-note',
            eventType: 'PHONE_ASSISTED_INTAKE_DRAFT',
            occurredAt: new Date().toISOString(),
            payload: { source: 'PHONE_REPORTED', landmark: 'Near village water tower' },
          },
          {
            clientEventId: 'ev-cross-tenant',
            idempotencyKey: 'p8-idem-cross-tenant',
            eventType: 'OPERATIONAL_NOTE',
            careMissionId: crypto.randomUUID(),
            occurredAt: new Date().toISOString(),
            payload: { note: 'Invalid mission ref' },
          },
        ],
      });

    expect(batchRes.status).toBe(200);
    expect(batchRes.body.data.batchStatus).toBe('PARTIAL_CONFLICT');
    const byId = new Map<string, string>(
      (batchRes.body.data.outcomes as Array<{ clientEventId: string; syncState: string }>).map((o) => [
        o.clientEventId,
        o.syncState,
      ])
    );
    expect(byId.get('ev-online-only')).toBe('REJECTED');
    expect(byId.get('ev-stale-gps')).toBe('CONFLICT');
    expect(byId.get('ev-phone-note')).toBe('APPLIED');
    expect(byId.get('ev-cross-tenant')).toBe('REJECTED');

    // Verify stale GPS did NOT overwrite newer server coordinates!
    const ambAfter = await db.query<{ current_latitude: number; current_longitude: number }>(
      `SELECT current_latitude, current_longitude FROM ambulances WHERE id = $1`,
      [ambId]
    );
    expect(Number(ambAfter.rows[0]!.current_latitude)).toBeCloseTo(12.9712, 4);
    expect(Number(ambAfter.rows[0]!.current_longitude)).toBeCloseTo(77.5905, 4);

    // Re-submitting same idempotencyKey deduplicates safely!
    const retryRes = await request(app)
      .post('/api/v1/offline-sync/batches')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        deviceReference: 'rural-tablet-01',
        events: [
          {
            clientEventId: 'ev-phone-note-retry',
            idempotencyKey: 'p8-idem-phone-note',
            eventType: 'PHONE_ASSISTED_INTAKE_DRAFT',
            occurredAt: new Date().toISOString(),
            payload: { source: 'PHONE_REPORTED', landmark: 'Near village water tower' },
          },
        ],
      });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.counts.deduplicated).toBe(1);

    // Reconciliation lookup confirms previous operation landed server-side
    const recRes = await request(app)
      .get('/api/v1/offline-sync/reconcile/p8-idem-phone-note')
      .set('Cookie', disp.cookies);
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.found).toBe(true);
    expect(recRes.body.data.record.sync_state).toBe('APPLIED');

    // Canonical offline.operation.* event written with real monotonic sequence ID
    const evs = await db.query<{ event_type: string; id: string }>(
      `SELECT event_type, id::text FROM domain_outbox_events
       WHERE event_type LIKE 'offline.operation.%'
       ORDER BY id ASC`
    );
    expect(evs.rows.length).toBeGreaterThanOrEqual(2);
    expect(BigInt(evs.rows[0]!.id)).toBeGreaterThan(0n);
  });
});
