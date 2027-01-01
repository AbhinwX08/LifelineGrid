import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';
import {
  DomainOutboxRelay,
  enqueueDomainEvent,
} from '../src/modules/events/domain-outbox.service.js';
import type { DomainEventEnvelope } from '../src/modules/events/domain-events.types.js';

const RUN_PG = process.env['RUN_PG_CONCURRENCY_TESTS'] === '1';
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
  const futureIso = new Date(Date.now() + 2 * 3_600_000).toISOString();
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
  // Ensure the isolated test DB unit's active crew has a valid verified certification so
  // TRUSTNET legitimately permits dispatch during the concurrency race (never weakens TRUSTNET).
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

function makeMissionPayload(label: string, idempotencyKey?: string) {
  return {
    categoryCode: 'MEDICAL_EMERGENCY',
    source: 'PATIENT_PORTAL',
    location: {
      locationLabel: label,
      landmarkDescription: 'Prompt 3 Isolated Synthetic Location',
      latitude: 30.741,
      longitude: 76.768,
      locationConfidence: 'HIGH',
      locationSource: 'DEVICE_GPS',
    },
    operationalNotes: `SYNTHETIC Prompt 3 concurrency verification: ${label}`,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
}

async function createSyntheticDispatcher(
  db: DatabaseClient,
  email: string,
  keySeed: string
): Promise<void> {
  const userId = deterministicUuid(`p3:user:${keySeed}`);
  const hashRes = await db.query<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE email = 'dispatch.maya@demo.lifeline.test' LIMIT 1`
  );
  const pwHash = hashRes.rows[0]!.password_hash;
  await db.query(
    `INSERT INTO users (id, tenant_id, email, password_hash, display_name, status)
     VALUES ($1,$2,$3,$4,$5,'ACTIVE')
     ON CONFLICT (id) DO NOTHING`,
    [userId, SEED_IDS.tenantDemo, email, pwHash, `Dispatcher P3 ${keySeed} [SYNTHETIC]`]
  );
  await db.query(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT $1, id FROM roles WHERE code = 'DISPATCHER'
     ON CONFLICT DO NOTHING`,
    [userId]
  );
  await db.query(
    `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, job_title, joined_at)
     VALUES ($1,$2,$3,'ACTIVE','Dispatcher',CURRENT_TIMESTAMP)
     ON CONFLICT (organization_id, user_id) DO NOTHING`,
    [deterministicUuid(`p3:mem:${keySeed}`), SEED_IDS.orgDispatch, userId]
  );
}

async function createSyntheticNorthgateClinician(
  db: DatabaseClient,
  email: string,
  keySeed: string
): Promise<void> {
  const userId = deterministicUuid(`p3:clin:${keySeed}`);
  const profileId = deterministicUuid(`p3:clinprof:${keySeed}`);
  const hashRes = await db.query<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE email = 'clinician.sanjay@demo.lifeline.test' LIMIT 1`
  );
  const pwHash = hashRes.rows[0]!.password_hash;
  await db.query(
    `INSERT INTO users (id, tenant_id, email, password_hash, display_name, status)
     VALUES ($1,$2,$3,$4,$5,'ACTIVE')
     ON CONFLICT (id) DO NOTHING`,
    [userId, SEED_IDS.tenantDemo, email, pwHash, `Clinician P3 ${keySeed} [SYNTHETIC]`]
  );
  await db.query(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT $1, id FROM roles WHERE code = 'CLINICIAN'
     ON CONFLICT DO NOTHING`,
    [userId]
  );
  await db.query(
    `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, job_title, joined_at)
     VALUES ($1,$2,$3,'ACTIVE','Emergency Physician',CURRENT_TIMESTAMP)
     ON CONFLICT (organization_id, user_id) DO NOTHING`,
    [deterministicUuid(`p3:clinmem:${keySeed}`), SEED_IDS.orgHospNorthgate, userId]
  );
  await db.query(
    `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
     VALUES ($1,$2,$3,$4,$5,'Emergency Medicine',$6,'ACTIVE',TRUE,CURRENT_TIMESTAMP)
     ON CONFLICT (license_reference) DO NOTHING`,
    [profileId, SEED_IDS.tenantDemo, userId, SEED_IDS.orgHospNorthgate, `Dr. P3 ${keySeed}`, `P3-LIC-${keySeed}`]
  );
}

describe.skipIf(!RUN_PG)(
  'Prompt 3: Native PostgreSQL 16 Concurrency, Idempotency, Transaction Integrity & Retry Safety',
  () => {
    const app = createApp();
    let db: DatabaseClient;
    let deadlocksBefore = 0;

    let kiran: Awaited<ReturnType<typeof loginAs>>;
    let meera: Awaited<ReturnType<typeof loginAs>>;
    let dispA: Awaited<ReturnType<typeof loginAs>>;
    let dispB: Awaited<ReturnType<typeof loginAs>>;
    let crewM4: Awaited<ReturnType<typeof loginAs>>;
    let northgate: Awaited<ReturnType<typeof loginAs>>;
    let clinA: Awaited<ReturnType<typeof loginAs>>;
    let clinB: Awaited<ReturnType<typeof loginAs>>;

    beforeAll(async () => {
      const client = await getDatabaseClient();
      if (!client) throw new Error('PostgreSQL test client not initialized');
      if (client.engine !== 'postgres') {
        throw new Error(`Expected DATABASE_ENGINE=postgres, got ${client.engine}`);
      }
      db = client;

      const dlRes = await db.query<{ deadlocks: string }>(
        `SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()`
      );
      deadlocksBefore = Number(dlRes.rows[0]?.deadlocks ?? 0);

      await createSyntheticDispatcher(db, 'dispatch.p3a@test.lifeline.local', 'disp-a');
      await createSyntheticDispatcher(db, 'dispatch.p3b@test.lifeline.local', 'disp-b');
      await createSyntheticNorthgateClinician(db, 'clin.p3a@test.lifeline.local', 'clin-a');
      await createSyntheticNorthgateClinician(db, 'clin.p3b@test.lifeline.local', 'clin-b');

      kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      meera = await loginAs(app, 'patient.meera@demo.lifeline.test');
      dispA = await loginAs(app, 'dispatch.p3a@test.lifeline.local');
      dispB = await loginAs(app, 'dispatch.p3b@test.lifeline.local');
      crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
      northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
      clinA = await loginAs(app, 'clin.p3a@test.lifeline.local');
      clinB = await loginAs(app, 'clin.p3b@test.lifeline.local');
    }, 30_000);

    afterAll(async () => {
      if (db) {
        const dlRes = await db.query<{ deadlocks: string }>(
          `SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()`
        );
        const deadlocksAfter = Number(dlRes.rows[0]?.deadlocks ?? 0);
        // eslint-disable-next-line no-console
        console.log(
          JSON.stringify({
            metric: 'pg_deadlocks_summary',
            deadlocksBefore,
            deadlocksAfter,
            delta: deadlocksAfter - deadlocksBefore,
          })
        );
      }
      await closeDatabasePool();
    });

    it('1. enforces mission creation idempotency: concurrent burst, replay, payload conflict (409), cross-user (403), and cross-scope (409)', async () => {
      const idemKey = `p3-mission-burst-${crypto.randomUUID().slice(0, 8)}`;
      const payload = makeMissionPayload('P3 Burst Mission [SYNTHETIC]', idemKey);

      const startedAt = Date.now();
      const burst = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app)
            .post('/api/v1/missions')
            .set('Cookie', kiran.cookies)
            .set('X-CSRF-Token', kiran.csrf)
            .send(payload)
        )
      );
      const elapsedMs = Date.now() - startedAt;

      const statuses = burst.map((r) => r.status).sort();
      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      expect(statuses.filter((s) => s === 200)).toHaveLength(4);
      expect(statuses.filter((s) => s >= 500)).toHaveLength(0);

      const missionIds = new Set(burst.map((r) => r.body.data.mission.id as string));
      expect(missionIds.size).toBe(1);
      const missionId = [...missionIds][0]!;

      const countRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM event_idempotency_records
         WHERE tenant_id = $1 AND idempotency_key = $2`,
        [SEED_IDS.tenantDemo, idemKey]
      );
      expect(Number(countRes.rows[0]!.cnt)).toBe(1);

      // Same key + different payload -> 409 IDEMPOTENCY_KEY_PAYLOAD_CONFLICT
      const mismatchRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('DIFFERENT PAYLOAD [SYNTHETIC]', idemKey));
      expect(mismatchRes.status).toBe(409);
      expect(mismatchRes.body.error.code).toBe('IDEMPOTENCY_KEY_PAYLOAD_CONFLICT');

      // Same key + different authenticated user -> 403 IDEMPOTENCY_KEY_FORBIDDEN
      const crossUserRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', meera.cookies)
        .set('X-CSRF-Token', meera.csrf)
        .send(payload);
      expect(crossUserRes.status).toBe(403);
      expect(crossUserRes.body.error.code).toBe('IDEMPOTENCY_KEY_FORBIDDEN');

      // Cross-scope reuse: try reusing mission idempotency key for a referral creation -> 409 IDEMPOTENCY_KEY_SCOPE_MISMATCH
      const crossScopeRes = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', dispA.cookies)
        .set('X-CSRF-Token', dispA.csrf)
        .send({
          receivingHospitalId: SEED_IDS.hospNorthgate,
          idempotencyKey: idemKey,
        });
      expect(crossScopeRes.status).toBe(409);
      expect(crossScopeRes.body.error.code).toBe('IDEMPOTENCY_KEY_SCOPE_MISMATCH');

      // eslint-disable-next-line no-console
      console.log(
        JSON.stringify({
          metric: 'mission_creation_5x_burst',
          elapsedMs,
          statuses,
          missionId,
        })
      );
    });

    it('2. resolves concurrent ambulance assignment races cleanly across 3 rounds with zero duplicate active assignments', async () => {
      // Create 3 distinct eligible synthetic test ambulances in this isolated DB
      const results: Array<{ round: number; statuses: number[]; winnerMission: string; elapsedMs: number }> = [];

      // Use 3 unassigned AUTHORIZED units inside the isolated lifeline_p3_test DB
      const raceUnits: Array<{ id: string; code: string; crewCode: string; category: string }> = [
        { id: '56905064-818e-4bb0-ad3e-c8b3938730c5', code: 'AMB-B2', crewCode: 'CREW-B2', category: 'BLS' },
        { id: '141473a1-0ff1-46d4-a1a9-88a535f05175', code: 'AMB-C4', crewCode: 'CREW-C4', category: 'BLS' },
        { id: 'bb6d43cc-9c00-428f-a5e6-6efbb25d15e4', code: 'AMB-A1', crewCode: 'CREW-A1', category: 'BLS' },
      ];
      for (const unit of raceUnits) {
        await makeUnitEligible(db, unit.id, unit.crewCode);
      }

      for (let round = 0; round < raceUnits.length; round++) {
        const unit = raceUnits[round]!;
        const mARes = await request(app)
          .post('/api/v1/missions')
          .set('Cookie', kiran.cookies)
          .set('X-CSRF-Token', kiran.csrf)
          .send(makeMissionPayload(`P3 Race R${round + 1} Mission A`, `p3-race-r${round + 1}-a`));
        const mBRes = await request(app)
          .post('/api/v1/missions')
          .set('Cookie', meera.cookies)
          .set('X-CSRF-Token', meera.csrf)
          .send(makeMissionPayload(`P3 Race R${round + 1} Mission B`, `p3-race-r${round + 1}-b`));
        expect(mARes.status).toBe(201);
        expect(mBRes.status).toBe(201);
        const mA = mARes.body.data.mission.id as string;
        const mB = mBRes.body.data.mission.id as string;

        const [evA, evB] = await Promise.all([
          request(app)
            .post(`/api/v1/missions/${mA}/recommendations/evaluate`)
            .set('Cookie', dispA.cookies)
            .set('X-CSRF-Token', dispA.csrf)
            .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] }),
          request(app)
            .post(`/api/v1/missions/${mB}/recommendations/evaluate`)
            .set('Cookie', dispB.cookies)
            .set('X-CSRF-Token', dispB.csrf)
            .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] }),
        ]);
        expect(evA.status).toBe(201);
        expect(evB.status).toBe(201);
        const recA = evA.body.data.recommendation.recommendationId as string;
        const recB = evB.body.data.recommendation.recommendationId as string;

        const t0 = Date.now();
        const [assignA, assignB] = await Promise.all([
          request(app)
            .post(`/api/v1/missions/${mA}/recommendations/${recA}/override-coverage`)
            .set('Cookie', dispA.cookies)
            .set('X-CSRF-Token', dispA.csrf)
            .send({
              ambulanceId: unit.id,
              overrideReason: `Race round ${round + 1} dispatcher A`,
              idempotencyKey: `p3-race-assign-${round + 1}-a`,
            }),
          request(app)
            .post(`/api/v1/missions/${mB}/recommendations/${recB}/override-coverage`)
            .set('Cookie', dispB.cookies)
            .set('X-CSRF-Token', dispB.csrf)
            .send({
              ambulanceId: unit.id,
              overrideReason: `Race round ${round + 1} dispatcher B`,
              idempotencyKey: `p3-race-assign-${round + 1}-b`,
            }),
        ]);
        const elapsedMs = Date.now() - t0;

        const statuses = [assignA.status, assignB.status].sort();
        expect(
          statuses,
          `Round ${round + 1} (${unit.code}) unexpected statuses: A=${assignA.status}:${JSON.stringify(assignA.body.error)} B=${assignB.status}:${JSON.stringify(assignB.body.error)}`
        ).toEqual([201, 409]);

        // Exactly ONE active assignment for this unit in PostgreSQL
        const activeUnitRes = await db.query<{ cnt: string; care_mission_id: string }>(
          `SELECT COUNT(*)::text AS cnt, MIN(care_mission_id::text) AS care_mission_id
           FROM ambulance_assignments
           WHERE ambulance_id = $1
             AND assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')`,
          [unit.id]
        );
        expect(Number(activeUnitRes.rows[0]!.cnt)).toBe(1);
        const winnerMission = activeUnitRes.rows[0]!.care_mission_id;
        const loserMission = winnerMission === mA ? mB : mA;

        // Losing mission must have ZERO active assignments and consistent state
        const loserAssignRes = await db.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt
           FROM ambulance_assignments
           WHERE care_mission_id = $1
             AND assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')`,
          [loserMission]
        );
        expect(Number(loserAssignRes.rows[0]!.cnt)).toBe(0);

        results.push({ round: round + 1, statuses, winnerMission, elapsedMs });
      }

      // Same-mission same-unit concurrent accept with identical idempotency key -> 1x 201, 1x 200 deduplicated
      const ambDupId = '944bf220-8326-4ce0-a0ab-7acae85a19ac'; // AMB-M5 (FIRST_RESPONDER)
      await makeUnitEligible(db, ambDupId, 'CREW-M5');

      const mDupRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P3 Same-Key Assign Test', 'p3-same-key-assign-m'));
      expect(mDupRes.status).toBe(201);
      const mDupId = mDupRes.body.data.mission.id as string;
      const evDup = await request(app)
        .post(`/api/v1/missions/${mDupId}/recommendations/evaluate`)
        .set('Cookie', dispA.cookies)
        .set('X-CSRF-Token', dispA.csrf)
        .send({ requiredVehicleCategory: 'FIRST_RESPONDER', requiredEquipmentCodes: [] });
      const recDup = evDup.body.data.recommendation.recommendationId as string;

      const sameKey = `p3-same-assign-key-${crypto.randomUUID().slice(0, 8)}`;
      const [d1, d2] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${mDupId}/recommendations/${recDup}/override-coverage`)
          .set('Cookie', dispA.cookies)
          .set('X-CSRF-Token', dispA.csrf)
          .send({ ambulanceId: ambDupId, overrideReason: 'Idempotent double click', idempotencyKey: sameKey }),
        request(app)
          .post(`/api/v1/missions/${mDupId}/recommendations/${recDup}/override-coverage`)
          .set('Cookie', dispA.cookies)
          .set('X-CSRF-Token', dispA.csrf)
          .send({ ambulanceId: ambDupId, overrideReason: 'Idempotent double click', idempotencyKey: sameKey }),
      ]);
      expect([d1.status, d2.status].sort()).toEqual([200, 201]);
      expect([d1.body.data.deduplicated, d2.body.data.deduplicated].sort()).toEqual([false, true]);

      // Different payload with same assignment key -> 409
      const badAssignRetry = await request(app)
        .post(`/api/v1/missions/${mDupId}/recommendations/${recDup}/override-coverage`)
        .set('Cookie', dispA.cookies)
        .set('X-CSRF-Token', dispA.csrf)
        .send({ ambulanceId: ambDupId, overrideReason: 'CHANGED REASON', idempotencyKey: sameKey });
      expect(badAssignRetry.status).toBe(409);
      expect(badAssignRetry.body.error.code).toBe('IDEMPOTENCY_KEY_PAYLOAD_CONFLICT');

      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ metric: 'ambulance_assignment_races', results }));
    });

    it('3. enforces referral idempotency, handover uniqueness (409), repeated ack/complete idempotency, and clinical note/review semantics', async () => {
      await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');

      const mRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P3 Full Lifecycle Concurrency', 'p3-lifecycle-m1'));
      expect(mRes.status).toBe(201);
      const missionId = mRes.body.data.mission.id as string;

      const evRes = await request(app)
        .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
        .set('Cookie', dispA.cookies)
        .set('X-CSRF-Token', dispA.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
      expect(evRes.status).toBe(201);
      const recId = evRes.body.data.recommendation.recommendationId as string;

      const assignRes = await request(app)
        .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
        .set('Cookie', dispA.cookies)
        .set('X-CSRF-Token', dispA.csrf)
        .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'P3 lifecycle crew M4 assignment' });
      expect(assignRes.status).toBe(201);

      // Concurrent crew acknowledge retries -> no duplicate assignment transition or 500
      const ackKey = `p3-ack-${crypto.randomUUID().slice(0, 8)}`;
      const [ack1, ack2] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${missionId}/acknowledge`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({ note: 'Crew M4 acknowledging', idempotencyKey: ackKey }),
        request(app)
          .post(`/api/v1/missions/${missionId}/acknowledge`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({ note: 'Crew M4 acknowledging', idempotencyKey: ackKey }),
      ]);
      expect(ack1.status).toBe(200);
      expect(ack2.status).toBe(200);

      // Advance mission to ON_SCENE
      let mDetail = await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', crewM4.cookies);
      let version = mDetail.body.data.versionNumber as number;
      const trEnRoute = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ nextState: 'EN_ROUTE_TO_PATIENT', expectedVersion: version, reason: 'Rolling' });
      expect(trEnRoute.status).toBe(200);
      version = trEnRoute.body.data.versionNumber as number;

      const trOnScene = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ nextState: 'ON_SCENE', expectedVersion: version, reason: 'Arrived on scene' });
      expect(trOnScene.status).toBe(200);
      version = trOnScene.body.data.versionNumber as number;

      // Concurrent stale-vs-valid transition race at ON_SCENE
      const [trContact, trBadTransport] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${missionId}/transitions`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({ nextState: 'PATIENT_CONTACT_CONFIRMED', expectedVersion: version, reason: 'Contact made' }),
        request(app)
          .post(`/api/v1/missions/${missionId}/transitions`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({ nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: version, reason: 'Premature jump' }),
      ]);
      expect(trContact.status).toBe(200);
      expect([400, 409]).toContain(trBadTransport.status);
      version = trContact.body.data.versionNumber as number;

      // Referral creation concurrent burst with same idempotency key
      const refKey = `p3-ref-${crypto.randomUUID().slice(0, 8)}`;
      const [ref1, ref2] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${missionId}/referrals`)
          .set('Cookie', dispA.cookies)
          .set('X-CSRF-Token', dispA.csrf)
          .send({ receivingHospitalId: SEED_IDS.hospNorthgate, idempotencyKey: refKey }),
        request(app)
          .post(`/api/v1/missions/${missionId}/referrals`)
          .set('Cookie', dispA.cookies)
          .set('X-CSRF-Token', dispA.csrf)
          .send({ receivingHospitalId: SEED_IDS.hospNorthgate, idempotencyKey: refKey }),
      ]);
      expect([ref1.status, ref2.status].sort()).toEqual([200, 201]);
      expect(ref1.body.data.referral.id).toBe(ref2.body.data.referral.id);
      const referralId = ref1.body.data.referral.id as string;

      // Referral payload conflict (409) & cross-user key replay (403)
      const refMismatch = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', dispA.cookies)
        .set('X-CSRF-Token', dispA.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview, idempotencyKey: refKey });
      expect(refMismatch.status).toBe(409);
      expect(refMismatch.body.error.code).toBe('IDEMPOTENCY_KEY_PAYLOAD_CONFLICT');

      const refCrossUser = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', dispB.cookies)
        .set('X-CSRF-Token', dispB.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospNorthgate, idempotencyKey: refKey });
      expect(refCrossUser.status).toBe(403);
      expect(refCrossUser.body.error.code).toBe('IDEMPOTENCY_KEY_FORBIDDEN');

      // Hospital accepts referral (refresh version after referral)
      const refDetail = await request(app).get(`/api/v1/referrals/${referralId}`).set('Cookie', northgate.cookies);
      expect(refDetail.status).toBe(200);
      const refAccept = await request(app)
        .post(`/api/v1/referrals/${referralId}/accept`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ expectedVersion: refDetail.body.data.referral.versionNumber });
      expect(refAccept.status).toBe(200);

      // Concurrent duplicate hospital accept -> 409 INVALID_REFERRAL_STATE
      const refAcceptDup = await request(app)
        .post(`/api/v1/referrals/${referralId}/accept`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ receivingInstructions: 'Duplicate attempt' });
      expect(refAcceptDup.status).toBe(409);

      // Clinical note retry idempotency + distinct-key distinct-record check
      const noteKey1 = `p3-note-1-${crypto.randomUUID().slice(0, 8)}`;
      const noteKey2 = `p3-note-2-${crypto.randomUUID().slice(0, 8)}`;
      const [n1a, n1b] = await Promise.all([
        request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/notes`)
          .set('Cookie', clinA.cookies)
          .set('X-CSRF-Token', clinA.csrf)
          .send({ body: 'Synthetic stable assessment note.', idempotencyKey: noteKey1 }),
        request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/notes`)
          .set('Cookie', clinA.cookies)
          .set('X-CSRF-Token', clinA.csrf)
          .send({ body: 'Synthetic stable assessment note.', idempotencyKey: noteKey1 }),
      ]);
      expect([n1a.status, n1b.status].sort()).toEqual([200, 201]);
      expect(n1a.body.data.note.id).toBe(n1b.body.data.note.id);

      // Same note key + different body -> 409
      const noteMismatch = await request(app)
        .post(`/api/v1/clinicians/packets/${referralId}/notes`)
        .set('Cookie', clinA.cookies)
        .set('X-CSRF-Token', clinA.csrf)
        .send({ body: 'Modified conflicting note body.', idempotencyKey: noteKey1 });
      expect(noteMismatch.status).toBe(409);

      // Same note key + different clinician -> 403
      const noteCrossUser = await request(app)
        .post(`/api/v1/clinicians/packets/${referralId}/notes`)
        .set('Cookie', clinB.cookies)
        .set('X-CSRF-Token', clinB.csrf)
        .send({ body: 'Synthetic stable assessment note.', idempotencyKey: noteKey1 });
      expect(noteCrossUser.status).toBe(403);

      // Identical note text with DIFFERENT key MUST create a second distinct record!
      const n2 = await request(app)
        .post(`/api/v1/clinicians/packets/${referralId}/notes`)
        .set('Cookie', clinA.cookies)
        .set('X-CSRF-Token', clinA.csrf)
        .send({ body: 'Synthetic stable assessment note.', idempotencyKey: noteKey2 });
      expect(n2.status).toBe(201);
      expect(n2.body.data.note.id).not.toBe(n1a.body.data.note.id);

      // Review retry idempotency
      const revKey = `p3-rev-${crypto.randomUUID().slice(0, 8)}`;
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/review`)
          .set('Cookie', clinA.cookies)
          .set('X-CSRF-Token', clinA.csrf)
          .send({ outcome: 'APPROVED', reviewNote: 'Packet complete.', idempotencyKey: revKey }),
        request(app)
          .post(`/api/v1/clinicians/packets/${referralId}/review`)
          .set('Cookie', clinA.cookies)
          .set('X-CSRF-Token', clinA.csrf)
          .send({ outcome: 'APPROVED', reviewNote: 'Packet complete.', idempotencyKey: revKey }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 201]);
      expect(r1.body.data.review.id).toBe(r2.body.data.review.id);

      // Advance mission to ARRIVED_AT_HOSPITAL and test concurrent handover initiation
      mDetail = await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', crewM4.cookies);
      version = mDetail.body.data.versionNumber as number;
      const trTransport = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: version, reason: 'Transporting' });
      expect(trTransport.status).toBe(200);

      const arrRes = await request(app)
        .post(`/api/v1/missions/${missionId}/arrival`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ note: 'Arrived bay 2' });
      expect(arrRes.status).toBe(200);

      // Two concurrent handover/initiate calls -> 1x 201, 1x 409 HANDOVER_ALREADY_IN_PROGRESS
      const [hInit1, hInit2] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${missionId}/handover/initiate`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({ handoverNotes: 'P3 concurrent handover init A' }),
        request(app)
          .post(`/api/v1/missions/${missionId}/handover/initiate`)
          .set('Cookie', crewM4.cookies)
          .set('X-CSRF-Token', crewM4.csrf)
          .send({ handoverNotes: 'P3 concurrent handover init B' }),
      ]);
      expect([hInit1.status, hInit2.status].sort()).toEqual([201, 409]);
      const hErr = hInit1.status === 409 ? hInit1 : hInit2;
      expect(['HANDOVER_ALREADY_IN_PROGRESS', 'ARRIVAL_REQUIRED_BEFORE_HANDOVER']).toContain(
        hErr.body.error.code
      );

      // Directly verify PostgreSQL partial unique index uq_one_in_progress_handover_per_mission rejects duplicate row (23505)
      await expect(
        db.query(
          `INSERT INTO referral_handover_records (
             referral_request_id, care_mission_id, sending_ambulance_id, receiving_hospital_id,
             handover_status, initiated_by_user_id, initiated_at, handover_reference
           )
           SELECT referral_request_id, care_mission_id, sending_ambulance_id, receiving_hospital_id,
                  'HANDOVER_IN_PROGRESS', initiated_by_user_id, CURRENT_TIMESTAMP, 'HO-DUP-P3-TEST'
           FROM referral_handover_records
           WHERE care_mission_id = $1 AND handover_status = 'HANDOVER_IN_PROGRESS'
           LIMIT 1`,
          [missionId]
        )
      ).rejects.toMatchObject({ code: '23505' });

      const hoCountRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM referral_handover_records
         WHERE care_mission_id = $1 AND handover_status = 'HANDOVER_IN_PROGRESS'`,
        [missionId]
      );
      expect(Number(hoCountRes.rows[0]!.cnt)).toBe(1);

      // Repeated handover acknowledge -> idempotent success without overwriting acknowledged_at
      const hoAck1 = await request(app)
        .post(`/api/v1/missions/${missionId}/handover/acknowledge`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ note: 'Received bay 2' });
      expect(hoAck1.status).toBe(200);
      const ts1Res = await db.query<{ acknowledged_at: string }>(
        `SELECT acknowledged_at::text FROM referral_handover_records WHERE care_mission_id = $1`,
        [missionId]
      );
      const hoAck2 = await request(app)
        .post(`/api/v1/missions/${missionId}/handover/acknowledge`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ note: 'Duplicate ack retry' });
      expect(hoAck2.status).toBe(200);
      expect(hoAck2.body.data.deduplicated).toBe(true);
      const ts2Res = await db.query<{ acknowledged_at: string }>(
        `SELECT acknowledged_at::text FROM referral_handover_records WHERE care_mission_id = $1`,
        [missionId]
      );
      expect(ts2Res.rows[0]!.acknowledged_at).toBe(ts1Res.rows[0]!.acknowledged_at);

      // Repeated handover complete -> idempotent success
      const hoComp1 = await request(app)
        .post(`/api/v1/missions/${missionId}/handover/complete`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ note: 'Handover done' });
      expect(hoComp1.status).toBe(200);
      const hoComp2 = await request(app)
        .post(`/api/v1/missions/${missionId}/handover/complete`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ note: 'Duplicate complete retry' });
      expect(hoComp2.status).toBe(200);
      expect(hoComp2.body.data.deduplicated).toBe(true);
    });

    it('4. guarantees transaction rollback leaves zero partial rows and zero phantom outbox events', async () => {
      const mRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P3 Rollback Verification', 'p3-rollback-m1'));
      expect(mRes.status).toBe(201);
      const missionId = mRes.body.data.mission.id as string;
      const phantomEventId = crypto.randomUUID();

      await expect(
        db.withTransaction(async (tx) => {
          await tx.query(
            `INSERT INTO mission_notes (care_mission_id, author_user_id, visibility_scope, body, created_at)
             VALUES ($1, $2, 'CARE_TEAM', 'ROLLBACK_PHANTOM_NOTE', CURRENT_TIMESTAMP)`,
            [missionId, kiran.userId]
          );
          await enqueueDomainEvent(tx, {
            eventId: phantomEventId,
            tenantId: SEED_IDS.tenantDemo,
            eventType: 'clinical.note.added',
            channelScope: 'MISSION',
            visibilityScope: 'CARE_TEAM',
            careMissionId: missionId,
            payload: { rollbackCheck: true },
            isSimulated: true,
          });
          throw new Error('SIMULATED_PRE_COMMIT_FAILURE');
        })
      ).rejects.toThrow('SIMULATED_PRE_COMMIT_FAILURE');

      const noteRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM mission_notes WHERE care_mission_id = $1 AND body = 'ROLLBACK_PHANTOM_NOTE'`,
        [missionId]
      );
      const outboxRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events WHERE event_id = $1`,
        [phantomEventId]
      );
      expect(Number(noteRes.rows[0]!.cnt)).toBe(0);
      expect(Number(outboxRes.rows[0]!.cnt)).toBe(0);
    });

    it('5. coordinates concurrent DomainOutboxRelay workers via FOR UPDATE SKIP LOCKED with zero duplicate broadcasts and restart recovery', async () => {
      // Flush any earlier unpublished events first so we measure only our controlled batch
      const drained: string[] = [];
      const drainWorker = new DomainOutboxRelay({
        batchSize: 500,
        publishFn: (ev) => {
          drained.push(ev.eventId);
          return true;
        },
      });
      while ((await drainWorker.flushOnce(db)) > 0) {
        // keep draining
      }

      const batchIds: string[] = [];
      await db.withTransaction(async (tx) => {
        for (let i = 0; i < 12; i++) {
          const id = crypto.randomUUID();
          batchIds.push(id);
          await enqueueDomainEvent(tx, {
            eventId: id,
            tenantId: SEED_IDS.tenantDemo,
            eventType: 'mission.event.recorded',
            channelScope: 'TENANT',
            visibilityScope: 'INTERNAL',
            payload: { seq: i, tag: 'p3-skip-locked' },
            isSimulated: true,
          });
        }
      });

      const deliveredA: string[] = [];
      const deliveredB: string[] = [];
      const relayA = new DomainOutboxRelay({
        batchSize: 6,
        publishFn: (ev: DomainEventEnvelope) => {
          deliveredA.push(ev.eventId);
          return true;
        },
      });
      const relayB = new DomainOutboxRelay({
        batchSize: 6,
        publishFn: (ev: DomainEventEnvelope) => {
          deliveredB.push(ev.eventId);
          return true;
        },
      });

      await Promise.all([relayA.flushOnce(db), relayB.flushOnce(db)]);

      const combined = [...deliveredA, ...deliveredB];
      const uniqueDelivered = new Set(combined);
      expect(combined.length).toBe(batchIds.length);
      expect(uniqueDelivered.size).toBe(batchIds.length);
      for (const id of batchIds) {
        expect(uniqueDelivered.has(id)).toBe(true);
      }

      // Simulated crash/restart recovery: insert an unpublished row, verify a brand-new relay instance picks it up
      const recoveryEventId = crypto.randomUUID();
      await db.withTransaction(async (tx) => {
        await enqueueDomainEvent(tx, {
          eventId: recoveryEventId,
          tenantId: SEED_IDS.tenantDemo,
          eventType: 'mission.event.recorded',
          channelScope: 'TENANT',
          visibilityScope: 'INTERNAL',
          payload: { recovery: true },
          isSimulated: true,
        });
      });
      const recovered: string[] = [];
      const restartedRelay = new DomainOutboxRelay({
        batchSize: 10,
        publishFn: (ev) => {
          recovered.push(ev.eventId);
          return true;
        },
      });
      await restartedRelay.flushOnce(db);
      expect(recovered).toContain(recoveryEventId);

      // eslint-disable-next-line no-console
      console.log(
        JSON.stringify({
          metric: 'outbox_skip_locked_workers',
          workerAClaimed: deliveredA.length,
          workerBClaimed: deliveredB.length,
          uniqueTotal: uniqueDelivered.size,
          expected: batchIds.length,
        })
      );
    });
  }
);
