import crypto from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';
import { LifecycleSweepScheduler } from '../src/modules/events/lifecycle-sweep.scheduler.js';
import { sweepExpiredReferrals } from '../src/modules/referrals/referral.service.js';

const RUN_PG = process.env['RUN_PG_CONCURRENCY_TESTS'] === '1';
const DATABASE_URL = process.env['DATABASE_URL'] || '';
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
  return {
    cookies: getCookies(res),
    csrf: res.body.data.csrfToken as string,
    userId: res.body.data.user.id as string,
  };
}

async function makeUnitEligible(db: DatabaseClient, ambId: string, crewCode: string) {
  const nowIso = new Date().toISOString();
  const futureIso = new Date(Date.now() + 3 * 3_600_000).toISOString();
  await db.query(
    `UPDATE ambulances
     SET operational_status = 'AVAILABLE', readiness_state = 'VERIFIED_CURRENT', updated_at = $2
     WHERE id = $1`,
    [ambId, nowIso]
  );
  await db.query(
    `UPDATE trustnet_passports
     SET verification_status = 'VERIFIED_CURRENT',
         verification_timestamp = $2,
         expiry_timestamp = $3,
         next_check_timestamp = $3
     WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
    [ambId, nowIso, futureIso]
  );
  await db.query(
    `UPDATE crew_shift_records
     SET shift_status = 'ACTIVE',
         duty_status = 'ON_DUTY',
         checkin_status = 'ACKNOWLEDGED',
         last_checkin_at = $2,
         next_checkin_due = $3
     WHERE id = $1`,
    [deterministicUuid(`shift:${crewCode}`), nowIso, futureIso]
  );
  await db.query(
    `UPDATE crew_members cm
     SET certification_verified_state = 'VERIFIED_CURRENT',
         certification_expires_at = $2
     FROM ambulance_crews ac
     WHERE cm.crew_id = ac.id AND ac.ambulance_id = $1`,
    [ambId, futureIso]
  );
  await db.query(
    `UPDATE ambulance_equipment
     SET operational_condition = 'OPERATIONAL',
         expiry_date = CURRENT_DATE + INTERVAL '365 days'
     WHERE ambulance_id = $1`,
    [ambId]
  );
}

describe.skipIf(!RUN_PG || !DATABASE_URL)(
  'Prompt 4.5 Native PostgreSQL 16: Automated Lifecycle Sweep Scheduler & Race Safety',
  () => {
    const app = createApp();
    let db: DatabaseClient;
    let kiran: Awaited<ReturnType<typeof loginAs>>;
    let maya: Awaited<ReturnType<typeof loginAs>>;
    let crewM4: Awaited<ReturnType<typeof loginAs>>;
    let northgate: Awaited<ReturnType<typeof loginAs>>;
    let admin: Awaited<ReturnType<typeof loginAs>>;

    beforeAll(async () => {
      const client = await getDatabaseClient();
      if (!client || client.engine !== 'postgres') {
        throw new Error('Expected live PostgreSQL 16 database.');
      }
      db = client;
      kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
      crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
      northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
      admin = await loginAs(app, 'admin@demo.lifeline.test');
    }, 30_000);

    afterAll(async () => {
      await closeDatabasePool();
    });

    it('1. expires timed-out assignment offers and unaccepted referrals atomically with audit & domain events', async () => {
      await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');

      const mRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send({
          categoryCode: 'MEDICAL_EMERGENCY',
          source: 'PATIENT_PORTAL',
          location: {
            locationLabel: 'P45 Scheduler Expiry Mission',
            landmarkDescription: 'Near Demo Fountain',
            latitude: 30.741,
            longitude: 76.768,
            locationConfidence: 'HIGH',
            locationSource: 'DEVICE_GPS',
          },
          idempotencyKey: `p45-sched-m-${crypto.randomUUID().slice(0, 6)}`,
        });
      expect(mRes.status).toBe(201);
      const missionId = mRes.body.data.mission.id as string;

      const evRes = await request(app)
        .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] });
      const recId = evRes.body.data.recommendation.recommendationId as string;

      const assignRes = await request(app)
        .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'P45 automated expiry test' });
      expect(assignRes.status).toBe(201);
      const assignId = assignRes.body.data.assignment.id as string;

      const refRes = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
      expect(refRes.status).toBe(201);
      const referralId = refRes.body.data.referral.id as string;

      // Controlled future clock past BOTH referral TTL (15m) and assignment timeout (120s)!
      const futureNow = new Date(Date.now() + 20 * 60_000);
      const scheduler = new LifecycleSweepScheduler({ intervalMs: 60_000 });
      const sweep = await scheduler.runOnce(db, {
        now: futureNow,
        assignmentTimeoutSeconds: 120,
      });
      expect(sweep.ran).toBe(true);
      expect(sweep.assignmentsTimedOut).toBeGreaterThanOrEqual(1);
      expect(sweep.referralsExpired).toBeGreaterThanOrEqual(1);

      // Expired assignment cannot be accepted afterward!
      const postExpiryAck = await request(app)
        .post(`/api/v1/missions/${missionId}/acknowledge`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ note: 'Too late ack' });
      expect(postExpiryAck.status).toBe(403);

      // Expired referral cannot be accepted afterward!
      const postExpiryAccept = await request(app)
        .post(`/api/v1/referrals/${referralId}/accept`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({});
      expect(postExpiryAccept.status).toBe(409);

      // Verify DB records, audit_events, and domain_outbox_events!
      const aCheck = await db.query<{ assignment_status: string }>(
        `SELECT assignment_status FROM ambulance_assignments WHERE id = $1`,
        [assignId]
      );
      expect(aCheck.rows[0]!.assignment_status).toBe('CANCELLED');

      const rCheck = await db.query<{ status: string }>(
        `SELECT status FROM referral_requests WHERE id = $1`,
        [referralId]
      );
      expect(rCheck.rows[0]!.status).toBe('EXPIRED');

      const auditRef = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM audit_events WHERE entity_type = 'referral_requests' AND entity_id = $1 AND action = 'REFERRAL_EXPIRED'`,
        [referralId]
      );
      expect(Number(auditRef.rows[0]!.cnt)).toBe(1);

      const evRef = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events WHERE care_mission_id = $1 AND event_type = 'referral.expired'`,
        [missionId]
      );
      expect(Number(evRef.rows[0]!.cnt)).toBe(1);

      // Repeat sweep is safe & idempotent (0 newly expired rows)!
      const sweepRepeat = await scheduler.runOnce(db, {
        now: futureNow,
        assignmentTimeoutSeconds: 120,
      });
      expect(sweepRepeat.ran).toBe(true);
      expect(sweepRepeat.assignmentsTimedOut).toBe(0);
      expect(sweepRepeat.referralsExpired).toBe(0);
    });

    it('2. coordinates cross-instance execution using PostgreSQL advisory lock (second instance skips cleanly)', async () => {
      const lockHolder = new pg.Client({ connectionString: DATABASE_URL });
      await lockHolder.connect();
      try {
        await lockHolder.query('BEGIN');
        const held = await lockHolder.query<{ locked: boolean }>(
          `SELECT pg_try_advisory_xact_lock(hashtextextended('lifeline:lifecycle_sweep:v1', 0)) AS locked`
        );
        expect(held.rows[0]!.locked).toBe(true);

        const secondInstance = new LifecycleSweepScheduler();
        const skipped = await secondInstance.runOnce(db);
        expect(skipped.ran).toBe(false);
        expect(skipped.skippedLockHeld).toBe(true);
        expect(secondInstance.getHealth().totalLockSkips).toBe(1);

        // Release lock (simulating instance 1 finishing / crashing) -> instance 2 runs cleanly!
        await lockHolder.query('ROLLBACK');
        const recovered = await secondInstance.runOnce(db);
        expect(recovered.ran).toBe(true);
        expect(recovered.skippedLockHeld).toBe(false);
      } finally {
        await lockHolder.end();
      }
    });

    it('3. preserves ACCEPTED referrals (expiry sweep never overwrites hospital acceptance) and exposes scheduler health on /events/health', async () => {
      const mRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send({
          categoryCode: 'MEDICAL_EMERGENCY',
          source: 'PATIENT_PORTAL',
          location: {
            locationLabel: 'P45 Accepted Safe Mission',
            landmarkDescription: 'Near Demo Plaza',
            latitude: 30.741,
            longitude: 76.768,
            locationConfidence: 'HIGH',
            locationSource: 'DEVICE_GPS',
          },
          idempotencyKey: `p45-acc-m-${crypto.randomUUID().slice(0, 6)}`,
        });
      const missionId = mRes.body.data.mission.id as string;

      const refRes = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
      const referralId = refRes.body.data.referral.id as string;

      // Hospital accepts BEFORE expiry sweep fires
      const acc = await request(app)
        .post(`/api/v1/referrals/${referralId}/accept`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({});
      expect(acc.status).toBe(200);

      // Even way past original TTL, sweepExpiredReferrals MUST NOT overwrite ACCEPTED!
      await sweepExpiredReferrals(db, SEED_IDS.tenantDemo, undefined, {
        now: new Date(Date.now() + 2 * 3_600_000),
      });
      const rCheck = await db.query<{ status: string }>(
        `SELECT status FROM referral_requests WHERE id = $1`,
        [referralId]
      );
      expect(rCheck.rows[0]!.status).toBe('ACCEPTED');

      // /api/v1/events/health exposes lifecycleSweep metadata
      const health = await request(app)
        .get('/api/v1/events/health')
        .set('Cookie', admin.cookies);
      expect(health.status).toBe(200);
      expect(health.body.data.lifecycleSweep).toMatchObject({
        coordination: 'postgres_advisory_xact_lock',
        assignmentTimeoutSeconds: 120,
        referralDefaultTtlMinutes: 15,
      });
    });
  }
);
