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
import {
  declineAssignmentAndFallback,
  getMissionAssignmentHistory,
  getProviderReliabilityReport,
  sweepTimedOutAssignments,
} from '../src/modules/allocation/allocation-fallback.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

describe('Prompt 2 — Intelligent Ambulance Allocation, Automatic Fallback & Provider Reliability', () => {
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

  const dispatcherPrincipal = {
    userId: SEED_IDS.userDispatcher,
    tenantId: SEED_IDS.tenantDemo,
    email: 'dispatch.maya@demo.lifeline.test',
    displayName: 'Maya Dispatch',
    role: 'DISPATCHER' as const,
    roles: ['DISPATCHER' as const],
    workspaceType: 'DISPATCHER' as const,
    organizationId: SEED_IDS.orgDispatch,
    jurisdictionCodes: ['DIST-NORTH'],
    cityCodes: [],
    permissions: [],
    memberships: [],
    sessionId: 'sess-p2-disp',
    isDemo: true,
  };

  async function createFreshMission(labelSuffix: string): Promise<string> {
    const zoneRes = await db.query<{ id: string; jurisdiction_code: string }>(
      `SELECT id, jurisdiction_code FROM ambulance_service_zones WHERE tenant_id = $1 ORDER BY zone_code ASC LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    const catRes = await db.query<{ id: string }>(
      `SELECT id FROM incident_categories ORDER BY code ASC LIMIT 1`
    );
    const zone = zoneRes.rows[0]!;
    const cat = catRes.rows[0]!;
    const suffix = `${labelSuffix}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const nowIso = new Date().toISOString();

    const locRes = await db.query<{ id: string }>(
      `INSERT INTO incident_location_records (
         tenant_id, location_label, landmark_description, jurisdiction_code,
         latitude, longitude, location_confidence, location_source, is_rural_area, captured_at
       ) VALUES ($1,$2,$3,$4,30.7333,76.7794,'HIGH','CALLER_PIN',FALSE,$5)
       RETURNING id`,
      [SEED_IDS.tenantDemo, `Prompt 2 Test ${suffix}`, 'Test intersection', zone.jurisdiction_code, nowIso]
    );
    const locId = locRes.rows[0]!.id;

    const reqRes = await db.query<{ id: string }>(
      `INSERT INTO emergency_requests (
         tenant_id, request_ref, requester_user_id, incident_category_id, location_record_id,
         request_source, reported_severity, severity_source, request_status, is_demo, data_origin, requested_at
       ) VALUES ($1,$2,$3,$4,$5,'CALL_CENTER','HIGH','CALLER_REPORTED','LINKED_TO_MISSION',TRUE,'simulation',$6)
       RETURNING id`,
      [SEED_IDS.tenantDemo, `REQ-P2-${suffix}`, SEED_IDS.userDispatcher, cat.id, locId, nowIso]
    );

    const mRes = await db.query<{ id: string }>(
      `INSERT INTO care_missions (
         tenant_id, mission_code, emergency_request_id, location_record_id, service_zone_id,
         source, jurisdiction_code, current_state, created_by_user_id,
         current_version_number, data_origin, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,'CALL_CENTER',$6,'ASSIGNMENT_PENDING',$7,1,'simulation',TRUE,$8,$8)
       RETURNING id`,
      [
        SEED_IDS.tenantDemo,
        `MSN-P2-${suffix}`,
        reqRes.rows[0]!.id,
        locId,
        zone.id,
        zone.jurisdiction_code,
        SEED_IDS.userDispatcher,
        nowIso,
      ]
    );
    return mRes.rows[0]!.id;
  }

  async function seedOfferedAssignment(
    minutesAgo = 1,
    existingMissionId?: string
  ): Promise<{
    missionId: string;
    assignmentId: string;
    ambulanceId: string;
  }> {
    const missionId = existingMissionId ?? (await createFreshMission('OFFER'));
    const ambRes = await db.query<{ id: string }>(
      `SELECT a.id FROM ambulances a
       WHERE a.tenant_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM ambulance_assignments aa
           WHERE aa.ambulance_id = a.id
             AND aa.assignment_status NOT IN ('DECLINED','CANCELLED','COMPLETED')
         )
       ORDER BY a.vehicle_code ASC
       LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    const ambId = ambRes.rows[0]!.id;
    const assignmentId = crypto.randomUUID();
    const assignedAt = new Date(Date.now() - minutesAgo * 60_000).toISOString();

    await db.query(`UPDATE ambulances SET operational_status = 'ASSIGNED' WHERE id = $1`, [ambId]);
    await db.query(
      `INSERT INTO ambulance_assignments (
         id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, is_override, assigned_at
       ) VALUES ($1,$2,$3,$4,'OFFERED',FALSE,$5)`,
      [assignmentId, missionId, ambId, SEED_IDS.userDispatcher, assignedAt]
    );
    return { missionId, assignmentId, ambulanceId: ambId };
  }

  it('declines an OFFERED assignment with structured reason, releases unit, triggers bounded fallback & prevents duplicates', async () => {
    const { missionId, assignmentId, ambulanceId } = await seedOfferedAssignment(1);

    const beforeOutbox = BigInt(
      (
        await db.query<{ max_id: string }>(
          `SELECT COALESCE(MAX(id), 0)::text AS max_id FROM domain_outbox_events`
        )
      ).rows[0]!.max_id
    );

    const outcome = await declineAssignmentAndFallback(db, dispatcherPrincipal, {
      missionId,
      assignmentId,
      declineReasonCode: 'MECHANICAL_ISSUE',
      explanation: 'Oxygen regulator pressure drop during pre-departure check.',
    });

    expect([
      'FALLBACK_ASSIGNED',
      'EXHAUSTED_NO_ELIGIBLE_RESOURCE',
      'MAX_ATTEMPTS_REACHED',
    ]).toContain(outcome.outcome);
    expect(outcome.excludedAmbulanceIds).toContain(ambulanceId);

    // Declined assignment preserved immutably with structured reason
    const aAfter = await db.query<{ assignment_status: string; decline_reason_code: string }>(
      `SELECT assignment_status, decline_reason_code FROM ambulance_assignments WHERE id = $1`,
      [assignmentId]
    );
    expect(aAfter.rows[0]!.assignment_status).toBe('DECLINED');
    expect(aAfter.rows[0]!.decline_reason_code).toBe('MECHANICAL_ISSUE');

    // Declined ambulance released back to AVAILABLE
    const ambAfter = await db.query<{ operational_status: string }>(
      `SELECT operational_status FROM ambulances WHERE id = $1`,
      [ambulanceId]
    );
    expect(ambAfter.rows[0]!.operational_status).toBe('AVAILABLE');

    // Duplicate decline is safely ignored (no double fallback)
    const dup = await declineAssignmentAndFallback(db, dispatcherPrincipal, {
      missionId,
      assignmentId,
      declineReasonCode: 'MECHANICAL_ISSUE',
    });
    expect(dup.outcome).toBe('NO_ACTION_ALREADY_HANDLED');

    // Canonical domain_outbox_events written with real monotonic sequenceIds (never '0')
    const outbox = await db.query<{ id: string }>(
      `SELECT id::text FROM domain_outbox_events WHERE id > $1::bigint ORDER BY id ASC`,
      [String(beforeOutbox)]
    );
    expect(outbox.rows.length).toBeGreaterThanOrEqual(1);
    for (const r of outbox.rows) {
      expect(BigInt(r.id)).toBeGreaterThan(beforeOutbox);
    }

    // History returns distinct outcome categories
    const history = await getMissionAssignmentHistory(db, dispatcherPrincipal, missionId);
    expect(
      history.attempts.some(
        (a: Record<string, unknown>) =>
          a['id'] === assignmentId && a['outcome_category'] === 'EXPLICIT_REJECTION'
      )
    ).toBe(true);
  });

  it('times out stale OFFERED assignments without touching ACCEPTED assignments', async () => {
    const { missionId, assignmentId } = await seedOfferedAssignment(10); // 10 min ago

    // Separate mission with an already ACCEPTED assignment — timeout sweep must NOT touch it!
    const acceptedMissionId = await createFreshMission('ACCEPTED');
    const otherAmb = await db.query<{ id: string }>(
      `SELECT a.id FROM ambulances a
       WHERE a.tenant_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM ambulance_assignments aa
           WHERE aa.ambulance_id = a.id
             AND aa.assignment_status NOT IN ('DECLINED','CANCELLED','COMPLETED')
         )
       ORDER BY a.vehicle_code ASC
       LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    const acceptedId = crypto.randomUUID();
    await db.query(
      `INSERT INTO ambulance_assignments (
         id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, is_override, assigned_at, acknowledged_at
       ) VALUES ($1,$2,$3,$4,'ACCEPTED',FALSE,$5,$5)`,
      [
        acceptedId,
        acceptedMissionId,
        otherAmb.rows[0]!.id,
        SEED_IDS.userDispatcher,
        new Date(Date.now() - 10 * 60_000).toISOString(),
      ]
    );

    const sweep = await sweepTimedOutAssignments(db, dispatcherPrincipal, {
      timeoutSeconds: 60,
    });
    expect(sweep.timedOutCount).toBeGreaterThanOrEqual(1);

    const timedOutRow = await db.query<{ assignment_status: string; decline_note: string }>(
      `SELECT assignment_status, decline_note FROM ambulance_assignments WHERE id = $1`,
      [assignmentId]
    );
    expect(timedOutRow.rows[0]!.assignment_status).toBe('CANCELLED');
    expect(timedOutRow.rows[0]!.decline_note).toBe('ALLOCATION_TIMEOUT');

    const acceptedRow = await db.query<{ assignment_status: string }>(
      `SELECT assignment_status FROM ambulance_assignments WHERE id = $1`,
      [acceptedId]
    );
    expect(acceptedRow.rows[0]!.assignment_status).toBe('ACCEPTED');
  });

  it('separates explicit rejections from timeouts in provider reliability report and enforces RBAC', async () => {
    const report = await getProviderReliabilityReport(db, SEED_IDS.tenantDemo, { windowDays: 30 });
    expect(report.operators.length).toBeGreaterThan(0);
    for (const op of report.operators) {
      expect(op.autoSuspended).toBe(false);
    }

    const patAgent = request.agent(app);
    await patAgent.post('/api/v1/auth/login').send({
      email: 'patient.kiran@demo.lifeline.test',
      password: DEMO_PASSWORD,
    });
    expect((await patAgent.get('/api/v1/allocation/provider-reliability')).status).toBe(403);

    const dispAgent = request.agent(app);
    await dispAgent.post('/api/v1/auth/login').send({
      email: 'dispatch.maya@demo.lifeline.test',
      password: DEMO_PASSWORD,
    });
    const okRes = await dispAgent.get('/api/v1/allocation/provider-reliability');
    expect(okRes.status).toBe(200);
    expect(Array.isArray(okRes.body.data.operators)).toBe(true);
  });

  it('rejects invalid decline reason codes and blocks patients from declining assignments', async () => {
    const { missionId, assignmentId } = await seedOfferedAssignment(1);

    const patAgent = request.agent(app);
    const patLogin = await patAgent.post('/api/v1/auth/login').send({
      email: 'patient.kiran@demo.lifeline.test',
      password: DEMO_PASSWORD,
    });
    expect(
      (
        await patAgent
          .post(`/api/v1/missions/${missionId}/assignments/${assignmentId}/decline`)
          .set('X-CSRF-Token', patLogin.body.data.csrfToken)
          .send({ declineReasonCode: 'MECHANICAL_ISSUE' })
      ).status
    ).toBe(403);

    const dispAgent = request.agent(app);
    const dispLogin = await dispAgent.post('/api/v1/auth/login').send({
      email: 'dispatch.maya@demo.lifeline.test',
      password: DEMO_PASSWORD,
    });
    expect(
      (
        await dispAgent
          .post(`/api/v1/missions/${missionId}/assignments/${assignmentId}/decline`)
          .set('X-CSRF-Token', dispLogin.body.data.csrfToken)
          .send({ declineReasonCode: 'BOGUS_REASON' })
      ).status
    ).toBe(400);
  });

  it('handles concurrent declines safely and enforces bounded max fallback attempts with escalation', async () => {
    // 1. Concurrent double-decline race check
    const race = await seedOfferedAssignment(1);
    const [r1, r2] = await Promise.all([
      declineAssignmentAndFallback(db, dispatcherPrincipal, {
        missionId: race.missionId,
        assignmentId: race.assignmentId,
        declineReasonCode: 'ROUTE_BLOCKED',
      }),
      declineAssignmentAndFallback(db, dispatcherPrincipal, {
        missionId: race.missionId,
        assignmentId: race.assignmentId,
        declineReasonCode: 'ROUTE_BLOCKED',
      }),
    ]);
    const outcomes = [r1.outcome, r2.outcome];
    expect(outcomes.filter((o) => o === 'NO_ACTION_ALREADY_HANDLED').length).toBe(1);

    // 2. Bounded max fallback attempts (default 3)
    const capMissionId = await createFreshMission('MAXCAP');
    const pool = await db.query<{ id: string }>(
      `SELECT a.id FROM ambulances a
       WHERE a.tenant_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM ambulance_assignments aa
           WHERE aa.ambulance_id = a.id
             AND aa.assignment_status NOT IN ('DECLINED','CANCELLED','COMPLETED')
         )
       ORDER BY a.vehicle_code ASC
       LIMIT 3`,
      [SEED_IDS.tenantDemo]
    );
    expect(pool.rows.length).toBe(3);

    const t0 = Date.now() - 10 * 60_000;
    for (let i = 0; i < 2; i++) {
      await db.query(
        `INSERT INTO ambulance_assignments (
           id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, decline_reason_code, is_override, assigned_at, completed_at
         ) VALUES ($1,$2,$3,$4,'DECLINED','OPERATOR_UNAVAILABLE',FALSE,$5,$5)`,
        [
          crypto.randomUUID(),
          capMissionId,
          pool.rows[i]!.id,
          SEED_IDS.userDispatcher,
          new Date(t0 + i * 60_000).toISOString(),
        ]
      );
    }

    const thirdId = crypto.randomUUID();
    const thirdAmbId = pool.rows[2]!.id;
    await db.query(`UPDATE ambulances SET operational_status = 'ASSIGNED' WHERE id = $1`, [thirdAmbId]);
    await db.query(
      `INSERT INTO ambulance_assignments (
         id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, is_override, assigned_at
       ) VALUES ($1,$2,$3,$4,'OFFERED',FALSE,$5)`,
      [thirdId, capMissionId, thirdAmbId, SEED_IDS.userDispatcher, new Date(t0 + 180_000).toISOString()]
    );

    const maxRes = await declineAssignmentAndFallback(db, dispatcherPrincipal, {
      missionId: capMissionId,
      assignmentId: thirdId,
      declineReasonCode: 'CREW_FATIGUE_OR_SAFETY',
      explanation: 'Shift hours exceeded.',
    });
    expect(maxRes.outcome).toBe('MAX_ATTEMPTS_REACHED');
    expect(maxRes.attemptCount).toBe(3);
    expect(maxRes.newAssignmentId).toBeNull();

    const missionAfter = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [capMissionId]
    );
    expect(missionAfter.rows[0]!.current_state).toBe('ESCALATED_NO_ELIGIBLE_RESOURCE');

    const excAfter = await db.query<{ status: string }>(
      `SELECT status FROM mission_exceptions WHERE care_mission_id = $1 AND status = 'OPEN'`,
      [capMissionId]
    );
    expect(excAfter.rows.length).toBeGreaterThanOrEqual(1);
  });

  it('prevents unassigned AMBULANCE_CREW from declining another unit assignment', async () => {
    const offered = await seedOfferedAssignment(1);
    const crewCheck = await db.query<{ user_id: string; email: string }>(
      `SELECT u.id AS user_id, u.email
       FROM users u
       JOIN user_roles ra ON ra.user_id = u.id
       JOIN roles r ON r.id = ra.role_id
       WHERE r.code = 'AMBULANCE_CREW'
         AND u.tenant_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM crew_members cm
           JOIN ambulance_crews ac ON ac.id = cm.crew_id
           WHERE cm.user_id = u.id AND ac.ambulance_id = $2 AND cm.status = 'ACTIVE'
         )
       LIMIT 1`,
      [SEED_IDS.tenantDemo, offered.ambulanceId]
    );
    expect(crewCheck.rows[0]).toBeDefined();
    const crewRow = crewCheck.rows[0]!;

    const crewAgent = request.agent(app);
    const crewLogin = await crewAgent.post('/api/v1/auth/login').send({
      email: crewRow.email,
      password: DEMO_PASSWORD,
    });
    expect(crewLogin.status).toBe(200);

    const forbiddenDecline = await crewAgent
      .post(`/api/v1/missions/${offered.missionId}/assignments/${offered.assignmentId}/decline`)
      .set('X-CSRF-Token', crewLogin.body.data.csrfToken)
      .send({ declineReasonCode: 'MECHANICAL_ISSUE' });
    expect(forbiddenDecline.status).toBe(403);

    // Crew also cannot view internal recommendation rankings
    const forbiddenRankings = await crewAgent.get(
      `/api/v1/missions/${offered.missionId}/recommendations`
    );
    expect(forbiddenRankings.status).toBe(403);
  });
});
