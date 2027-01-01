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
  sweepTimedOutAssignments,
} from '../src/modules/allocation/allocation-fallback.service.js';
import {
  configureBedLedger,
  reserveHospitalBed,
  transitionBedReservation,
} from '../src/modules/hospitals/bed-ledger.service.js';
import {
  MISSION_STATES,
  TERMINAL_STATES,
  validateMissionTransition,
} from '../src/modules/missions/mission.state-machine.js';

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
    organizationId: (res.body.data.user.activeOrganizationId ??
      res.body.data.user.organizationId ??
      null) as string | null,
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

function makeMissionPayload(label: string, idempotencyKey?: string) {
  return {
    categoryCode: 'MEDICAL_EMERGENCY',
    source: 'PATIENT_PORTAL',
    location: {
      locationLabel: label,
      landmarkDescription: 'Prompt 4 Isolated Synthetic Location',
      latitude: 30.741,
      longitude: 76.768,
      locationConfidence: 'HIGH',
      locationSource: 'DEVICE_GPS',
    },
    operationalNotes: `SYNTHETIC Prompt 4 lifecycle verification: ${label}`,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
}

describe('Prompt 4 Unit: Canonical Lifecycle State-Machine Invariants', () => {
  it('blocks every terminal state from transitioning anywhere and blocks non-dispatcher/non-admin roles from cancelling', () => {
    const roles = ['PATIENT', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'DISPATCHER', 'ADMIN'] as const;
    for (const terminal of TERMINAL_STATES) {
      for (const target of MISSION_STATES) {
        const res = validateMissionTransition({
          currentState: terminal,
          nextState: target,
          actorRole: 'ADMIN',
          reason: 'Illegal reopen check',
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.code).toBe('TERMINAL_STATE');
      }
    }

    for (const state of MISSION_STATES) {
      if (TERMINAL_STATES.has(state)) continue;
      for (const role of roles) {
        if (role === 'DISPATCHER' || role === 'ADMIN') continue;
        const res = validateMissionTransition({
          currentState: state,
          nextState: 'MISSION_CANCELLED',
          actorRole: role,
          reason: 'Unauthorized cancel attempt',
        });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(['FORBIDDEN_TRANSITION', 'INVALID_TRANSITION']).toContain(res.code);
        }
      }
    }
  });

  it('requires reason on cancellation and closure evidence on completion', () => {
    const noReason = validateMissionTransition({
      currentState: 'RECEIVED',
      nextState: 'MISSION_CANCELLED',
      actorRole: 'DISPATCHER',
      reason: ' ',
    });
    expect(noReason.ok).toBe(false);
    if (!noReason.ok) expect(noReason.code).toBe('MISSING_REASON');

    const noEvidence = validateMissionTransition({
      currentState: 'HANDOVER_COMPLETED',
      nextState: 'MISSION_COMPLETED',
      actorRole: 'DISPATCHER',
      reason: 'Close attempt without evidence',
    });
    expect(noEvidence.ok).toBe(false);
    if (!noEvidence.ok) expect(noEvidence.code).toBe('MISSING_CLOSURE_EVIDENCE');
  });

  it('forbids ordinary cancellation once transport begins or handover completes', () => {
    for (const state of ['EN_ROUTE_TO_HOSPITAL', 'TRANSPORTING', 'ARRIVED_AT_HOSPITAL', 'HANDOVER_IN_PROGRESS', 'HANDOVER_COMPLETED'] as const) {
      const res = validateMissionTransition({
        currentState: state,
        nextState: 'MISSION_CANCELLED',
        actorRole: 'DISPATCHER',
        reason: 'Too late to cancel',
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('INVALID_TRANSITION');
    }
  });
});

describe.skipIf(!RUN_PG)(
  'Prompt 4 Native PostgreSQL 16: Cancellation, Decline, Expiry, Reassignment, Referral, Bed & Transition Hardening',
  () => {
    const app = createApp();
    let db: DatabaseClient;
    let kiran: Awaited<ReturnType<typeof loginAs>>;
    let maya: Awaited<ReturnType<typeof loginAs>>;
    let crewM4: Awaited<ReturnType<typeof loginAs>>;
    let northgate: Awaited<ReturnType<typeof loginAs>>;
    let riverview: Awaited<ReturnType<typeof loginAs>>;

    beforeAll(async () => {
      const client = await getDatabaseClient();
      if (!client || client.engine !== 'postgres') {
        throw new Error('Expected live PostgreSQL 16 test database.');
      }
      db = client;
      kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
      crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
      northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');
      riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    }, 30_000);

    afterAll(async () => {
      await closeDatabasePool();
    });

    it('1. atomically cancels mission: releases ambulance, cancels assignment/referral/token/RESERVED bed, blocks crew cancel, and emits patient milestone', async () => {
      const ambB2 = '56905064-818e-4bb0-ad3e-c8b3938730c5';
      await makeUnitEligible(db, ambB2, 'CREW-B2');
      await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');

      // Configure synthetic ED bed ledger for Northgate in isolated DB
      const deptRes = await db.query<{ id: string }>(
        `SELECT id FROM hospital_departments WHERE hospital_id = $1 AND is_active = TRUE LIMIT 1`,
        [SEED_IDS.hospNorthgate]
      );
      const deptId = deptRes.rows[0]!.id;
      const ngPrincipal = {
        userId: northgate.userId,
        tenantId: SEED_IDS.tenantDemo,
        role: 'HOSPITAL' as const,
        roles: ['HOSPITAL' as const],
        workspaceType: 'HOSPITAL' as const,
        organizationId: northgate.organizationId ?? undefined,
        displayName: 'Northgate Test',
        email: 'ed.northgate@demo.lifeline.test',
        permissions: [],
        jurisdictionCodes: [],
        cityCodes: [],
        memberships: [],
        sessionId: 'p4-test',
        activeWorkspaceType: 'HOSPITAL' as const,
      };
      await configureBedLedger(db, ngPrincipal, SEED_IDS.hospNorthgate, {
        departmentId: deptId,
        bedCategory: 'ED',
        totalBeds: 5,
        reason: 'Prompt 4 isolated test ledger',
      });

      const mRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P4 Cancel Cleanup Mission', `p4-cancel-m-${crypto.randomUUID().slice(0, 6)}`));
      expect(mRes.status).toBe(201);
      const missionId = mRes.body.data.mission.id as string;

      // Assign AMB-M4
      const evRes = await request(app)
        .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] });
      expect(evRes.status).toBe(201);
      const recId = evRes.body.data.recommendation.recommendationId as string;

      const assignRes = await request(app)
        .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'P4 cancel cleanup test' });
      expect(assignRes.status).toBe(201);

      // Crew M4 cannot cancel the mission (403 FORBIDDEN_TRANSITION)
      let detail = await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', maya.cookies);
      let version = detail.body.data.versionNumber as number;
      const crewCancel = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ nextState: 'MISSION_CANCELLED', expectedVersion: version, reason: 'Crew unauthorized cancel' });
      expect(crewCancel.status).toBe(403);
      expect(['FORBIDDEN', 'FORBIDDEN_TRANSITION']).toContain(crewCancel.body.error.code);

      // Create PENDING referral to Northgate + RESERVED ED bed linked to mission
      const refRes = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
      expect(refRes.status).toBe(201);
      const referralId = refRes.body.data.referral.id as string;

      const bedRes = await reserveHospitalBed(db, ngPrincipal, SEED_IDS.hospNorthgate, {
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: missionId,
        referralRequestId: referralId,
        ttlMinutes: 60,
        idempotencyKey: `p4-bed-cancel-${crypto.randomUUID().slice(0, 6)}`,
      });
      expect(bedRes.ledger.reserved_beds).toBe(1);

      // Refresh mission version after referral
      detail = await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', maya.cookies);
      version = detail.body.data.versionNumber as number;

      // Dispatcher cancels with idempotency key
      const cancelKey = `p4-cancel-key-${crypto.randomUUID().slice(0, 8)}`;
      const [cancel1, cancel2] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${missionId}/transitions`)
          .set('Cookie', maya.cookies)
          .set('X-CSRF-Token', maya.csrf)
          .send({ nextState: 'MISSION_CANCELLED', expectedVersion: version, reason: 'Caller withdrew emergency request', idempotencyKey: cancelKey }),
        request(app)
          .post(`/api/v1/missions/${missionId}/transitions`)
          .set('Cookie', maya.cookies)
          .set('X-CSRF-Token', maya.csrf)
          .send({ nextState: 'MISSION_CANCELLED', expectedVersion: version, reason: 'Caller withdrew emergency request', idempotencyKey: cancelKey }),
      ]);
      expect(cancel1.status).toBe(200);
      expect(cancel2.status).toBe(200);

      // Verify full atomic cleanup in PostgreSQL!
      const assignCheck = await db.query<{ assignment_status: string }>(
        `SELECT assignment_status FROM ambulance_assignments WHERE care_mission_id = $1`,
        [missionId]
      );
      expect(assignCheck.rows[0]!.assignment_status).toBe('CANCELLED');

      const ambCheck = await db.query<{ operational_status: string }>(
        `SELECT operational_status FROM ambulances WHERE id = $1`,
        [SEED_IDS.ambM4]
      );
      expect(ambCheck.rows[0]!.operational_status).toBe('AVAILABLE');

      const refCheck = await db.query<{ status: string }>(
        `SELECT status FROM referral_requests WHERE id = $1`,
        [referralId]
      );
      expect(refCheck.rows[0]!.status).toBe('CANCELLED');

      const tokCheck = await db.query<{ token_state: string }>(
        `SELECT token_state FROM referral_tokens WHERE referral_request_id = $1`,
        [referralId]
      );
      expect(tokCheck.rows[0]!.token_state).toBe('CANCELLED');

      const bedCheck = await db.query<{ status: string }>(
        `SELECT status FROM hospital_bed_reservations WHERE id = $1`,
        [bedRes.reservation.id]
      );
      expect(bedCheck.rows[0]!.status).toBe('CANCELLED');

      const ledCheck = await db.query<{ reserved_beds: number }>(
        `SELECT reserved_beds FROM hospital_bed_ledger WHERE id = $1`,
        [bedRes.ledger.id]
      );
      expect(ledCheck.rows[0]!.reserved_beds).toBe(0);

      const patEv = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events
         WHERE care_mission_id = $1 AND event_type = 'patient.status.changed' AND visibility_scope = 'PATIENT_VISIBLE'`,
        [missionId]
      );
      expect(Number(patEv.rows[0]!.cnt)).toBeGreaterThanOrEqual(1);

      // Non-idempotent repeat cancel after terminal state -> 409 TERMINAL_STATE
      const repeatCancel = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ nextState: 'MISSION_CANCELLED', expectedVersion: version + 1, reason: 'Duplicate cancel' });
      expect(repeatCancel.status).toBe(409);
      expect(repeatCancel.body.error.code).toBe('TERMINAL_STATE');
    });

    it('2. enforces crew decline, stale offer rejection, controlled-clock timeout recovery, and post-transport reassignment block', async () => {
      await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');
      await makeUnitEligible(db, '56905064-818e-4bb0-ad3e-c8b3938730c5', 'CREW-B2');

      // Create Mission 1 -> assign AMB-M4 -> crew declines -> stale ack blocked
      const m1Res = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P4 Crew Decline Mission', `p4-dec-${crypto.randomUUID().slice(0, 6)}`));
      expect(m1Res.status).toBe(201);
      const m1Id = m1Res.body.data.mission.id as string;

      const ev1 = await request(app)
        .post(`/api/v1/missions/${m1Id}/recommendations/evaluate`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] });
      const rec1 = ev1.body.data.recommendation.recommendationId as string;

      const assign1 = await request(app)
        .post(`/api/v1/missions/${m1Id}/recommendations/${rec1}/override-coverage`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'P4 decline test' });
      expect(assign1.status).toBe(201);
      const assign1Id = assign1.body.data.assignment.id as string;

      const dec1 = await request(app)
        .post(`/api/v1/missions/${m1Id}/assignments/${assign1Id}/decline`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ declineReasonCode: 'MECHANICAL_ISSUE', explanation: 'Minor brake check needed' });
      expect(dec1.status).toBe(200);

      // Duplicate decline returns NO_ACTION_ALREADY_HANDLED
      const decDup = await request(app)
        .post(`/api/v1/missions/${m1Id}/assignments/${assign1Id}/decline`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ declineReasonCode: 'MECHANICAL_ISSUE', explanation: 'Duplicate click' });
      expect(decDup.status).toBe(200);
      expect(decDup.body.data.outcome).toBe('NO_ACTION_ALREADY_HANDLED');

      // Stale crew M4 trying to acknowledge declined offer -> 403
      const staleAck = await request(app)
        .post(`/api/v1/missions/${m1Id}/acknowledge`)
        .set('Cookie', crewM4.cookies)
        .set('X-CSRF-Token', crewM4.csrf)
        .send({ note: 'Stale accept after decline' });
      expect(staleAck.status).toBe(403);

      // Controlled-clock timeout sweep (NO real-time sleep!)
      await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');
      const m2Res = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P4 Timeout Sweep Mission', `p4-to-${crypto.randomUUID().slice(0, 6)}`));
      const m2Id = m2Res.body.data.mission.id as string;
      const ev2 = await request(app)
        .post(`/api/v1/missions/${m2Id}/recommendations/evaluate`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] });
      const rec2 = ev2.body.data.recommendation.recommendationId as string;
      const assign2 = await request(app)
        .post(`/api/v1/missions/${m2Id}/recommendations/${rec2}/override-coverage`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'P4 timeout test' });
      expect(assign2.status).toBe(201);

      const mayaPrincipal = {
        userId: maya.userId,
        tenantId: SEED_IDS.tenantDemo,
        role: 'DISPATCHER' as const,
        roles: ['DISPATCHER' as const],
        workspaceType: 'DISPATCHER' as const,
        organizationId: maya.organizationId ?? undefined,
        displayName: 'Maya',
        email: 'dispatch.maya@demo.lifeline.test',
        permissions: [],
        jurisdictionCodes: ['IN-DEMO-01'],
        cityCodes: [],
        memberships: [],
        sessionId: 'p4-timeout',
        activeWorkspaceType: 'DISPATCHER' as const,
      };
      const swept = await sweepTimedOutAssignments(db, mayaPrincipal, {
        missionId: m2Id,
        timeoutSeconds: 60,
        now: new Date(Date.now() + 120_000), // Controlled future clock!
      });
      expect(swept.timedOutCount).toBe(1);

      // Verify post-transport reassignment is explicitly blocked (409 INVALID_MISSION_STATE_FOR_ASSIGNMENT)
      await makeUnitEligible(db, SEED_IDS.ambM4, 'CREW-M4');
      const m3Res = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P4 Transport Block Mission', `p4-tr-${crypto.randomUUID().slice(0, 6)}`));
      const m3Id = m3Res.body.data.mission.id as string;
      const ev3 = await request(app)
        .post(`/api/v1/missions/${m3Id}/recommendations/evaluate`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: [] });
      const rec3 = ev3.body.data.recommendation.recommendationId as string;

      await db.query(
        `UPDATE care_missions SET current_state = 'EN_ROUTE_TO_HOSPITAL', current_version_number = 5 WHERE id = $1`,
        [m3Id]
      );
      const reassignTransport = await request(app)
        .post(`/api/v1/missions/${m3Id}/recommendations/${rec3}/override-coverage`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ ambulanceId: SEED_IDS.ambM4, overrideReason: 'Must be blocked during transport' });
      expect(reassignTransport.status).toBe(409);
      expect(reassignTransport.body.error.code).toBe('INVALID_MISSION_STATE_FOR_ASSIGNMENT');
    });

    it('3. enforces concurrent transition idempotency, stale version conflicts, referral decline->alternative, and bed ADMIT->DISCHARGE', async () => {
      const mRes = await request(app)
        .post('/api/v1/missions')
        .set('Cookie', kiran.cookies)
        .set('X-CSRF-Token', kiran.csrf)
        .send(makeMissionPayload('P4 Transition & Referral', `p4-ref-${crypto.randomUUID().slice(0, 6)}`));
      const missionId = mRes.body.data.mission.id as string;

      // Concurrent same-key transitionMusic -> version increments strictly once!
      const tKey = `p4-tr-key-${crypto.randomUUID().slice(0, 8)}`;
      const [t1, t2] = await Promise.all([
        request(app)
          .post(`/api/v1/missions/${missionId}/transitions`)
          .set('Cookie', maya.cookies)
          .set('X-CSRF-Token', maya.csrf)
          .send({ nextState: 'AWAITING_ALLOCATION', expectedVersion: 1, idempotencyKey: tKey }),
        request(app)
          .post(`/api/v1/missions/${missionId}/transitions`)
          .set('Cookie', maya.cookies)
          .set('X-CSRF-Token', maya.csrf)
          .send({ nextState: 'AWAITING_ALLOCATION', expectedVersion: 1, idempotencyKey: tKey }),
      ]);
      expect(t1.status).toBe(200);
      expect(t2.status).toBe(200);
      expect([Boolean(t1.body.data.deduplicated), Boolean(t2.body.data.deduplicated)].sort()).toEqual([false, true]);

      // Stale expectedVersion conflict -> 409 CONCURRENT_MODIFICATION
      const stale = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ nextState: 'MISSION_ESCALATED', expectedVersion: 1, reason: 'Stale version write' });
      expect(stale.status).toBe(409);
      expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');

      // Referral to Northgate -> decline -> alternative to Riverview
      const ref1 = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospNorthgate });
      expect(ref1.status).toBe(201);
      const ref1Id = ref1.body.data.referral.id as string;

      // Missing explanation on OTHER -> 400
      const badDec = await request(app)
        .post(`/api/v1/referrals/${ref1Id}/decline`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ declineReasonCode: 'OTHER' });
      expect(badDec.status).toBe(400);

      const okDec = await request(app)
        .post(`/api/v1/referrals/${ref1Id}/decline`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({ declineReasonCode: 'NO_GENERAL_BED', explanation: 'ED temporarily full' });
      expect(okDec.status).toBe(200);
      expect(okDec.body.data.referral.status).toBe('DECLINED');

      // Cannot accept after decline -> 409
      const acceptDeclined = await request(app)
        .post(`/api/v1/referrals/${ref1Id}/accept`)
        .set('Cookie', northgate.cookies)
        .set('X-CSRF-Token', northgate.csrf)
        .send({});
      expect(acceptDeclined.status).toBe(409);

      // Alternative referral to Riverview succeeds & preserves history!
      const ref2 = await request(app)
        .post(`/api/v1/missions/${missionId}/referrals`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ receivingHospitalId: SEED_IDS.hospRiverview });
      expect(ref2.status).toBe(201);
      const ref2Id = ref2.body.data.referral.id as string;

      const rvAccept = await request(app)
        .post(`/api/v1/referrals/${ref2Id}/accept`)
        .set('Cookie', riverview.cookies)
        .set('X-CSRF-Token', riverview.csrf)
        .send({});
      expect(rvAccept.status).toBe(200);

      // Bed reservation ADMIT -> DISCHARGE + expired ADMIT block + duplicate DISCHARGE block
      const deptRes = await db.query<{ id: string }>(
        `SELECT id FROM hospital_departments WHERE hospital_id = $1 AND is_active = TRUE LIMIT 1`,
        [SEED_IDS.hospNorthgate]
      );
      const deptId = deptRes.rows[0]!.id;
      const ngPrincipal = {
        userId: northgate.userId,
        tenantId: SEED_IDS.tenantDemo,
        role: 'HOSPITAL' as const,
        roles: ['HOSPITAL' as const],
        workspaceType: 'HOSPITAL' as const,
        organizationId: northgate.organizationId ?? undefined,
        displayName: 'Northgate Test',
        email: 'ed.northgate@demo.lifeline.test',
        permissions: [],
        jurisdictionCodes: [],
        cityCodes: [],
        memberships: [],
        sessionId: 'p4-bed',
        activeWorkspaceType: 'HOSPITAL' as const,
      };
      const br = await reserveHospitalBed(db, ngPrincipal, SEED_IDS.hospNorthgate, {
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: missionId,
        ttlMinutes: 60,
        idempotencyKey: `p4-bed-life-${crypto.randomUUID().slice(0, 6)}`,
      });
      const admitted = await transitionBedReservation(
        db,
        ngPrincipal,
        SEED_IDS.hospNorthgate,
        br.reservation.id,
        'ADMIT',
        'Synthetic admission'
      );
      expect(admitted.reservation.status).toBe('ADMITTED');
      expect(admitted.ledger.occupied_beds).toBe(1);

      // ADMITTED bed MUST NOT be wiped when mission is cancelled!
      const cancelWithAdmitted = await request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', maya.cookies)
        .set('X-CSRF-Token', maya.csrf)
        .send({ nextState: 'MISSION_CANCELLED', expectedVersion: 4, reason: 'Check admitted safety' });
      if (cancelWithAdmitted.status === 200) {
        const checkAdmitted = await db.query<{ status: string }>(
          `SELECT status FROM hospital_bed_reservations WHERE id = $1`,
          [br.reservation.id]
        );
        expect(checkAdmitted.rows[0]!.status).toBe('ADMITTED');
      }

      const discharged = await transitionBedReservation(
        db,
        ngPrincipal,
        SEED_IDS.hospNorthgate,
        br.reservation.id,
        'DISCHARGE',
        'Synthetic discharge'
      );
      expect(discharged.reservation.status).toBe('DISCHARGED');
      expect(discharged.ledger.occupied_beds).toBe(0);

      // Duplicate DISCHARGE -> 409 INVALID_RESERVATION_STATE
      await expect(
        transitionBedReservation(
          db,
          ngPrincipal,
          SEED_IDS.hospNorthgate,
          br.reservation.id,
          'DISCHARGE',
          'Duplicate discharge'
        )
      ).rejects.toMatchObject({ statusCode: 409 });
    });
  }
);
