import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { seedDemoUrbanCapacity } from '../src/db/seed-demo-urban-capacity.js';
import { renewDemoReadiness } from '../src/db/renew-demo-readiness.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { sweepTimedOutAssignments } from '../src/modules/allocation/allocation-fallback.service.js';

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
    tenantId: res.body.data.user.tenantId as string,
  };
}

describe('RELAY Crew Readiness Check-In & Allocation Timeout Consistency', () => {
  const app = createApp();
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    await db.withTransaction((tx) => seedDemoUrbanCapacity(tx));
    await db.withTransaction((tx) => renewDemoReadiness(tx, { validityMinutes: 240 }));
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('keeps a valid OFFERED assignment intact when crew clicks YES — Ready (no auto-ack, no NO_ELIGIBLE_RESOURCE)', async () => {
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const maya = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const m4Crew = await loginAs(app, 'crew.m4@demo.lifeline.test');

    // 1. Create fresh mission & assign AMB-M4
    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        source: 'PATIENT_PORTAL',
        location: {
          locationLabel: 'Readiness Check Test Zone',
          landmarkDescription: 'Gate 7',
          locationConfidence: 'LOW',
          locationSource: 'LANDMARK_ONLY',
        },
        idempotencyKey: `ready-check-${Date.now()}`,
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({});
    expect(evalRes.status).toBe(201);
    const rec = evalRes.body.data.recommendation;
    const m4 = rec.candidates.find((c: { vehicleCode: string }) => c.vehicleCode === 'AMB-M4');
    expect(m4?.isEligible).toBe(true);

    const assignRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${rec.recommendationId}/accept`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: m4.ambulanceId });
    expect(assignRes.status).toBe(201);

    // 2. Load RELAY workspace and click YES — Ready
    const wsBefore = await request(app)
      .get('/api/v1/fleet/me/workspace')
      .set('Cookie', m4Crew.cookies);
    expect(wsBefore.status).toBe(200);
    expect(wsBefore.body.data.activeMission.id).toBe(missionId);
    expect(wsBefore.body.data.activeMission.isActive).toBe(true);
    expect(wsBefore.body.data.activeMission.assignmentStatus).toBe('OFFERED');
    const shiftId = wsBefore.body.data.activeShift.shift_id as string;

    const checkInRes = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftId}/check-in`)
      .set('Cookie', m4Crew.cookies)
      .set('X-CSRF-Token', m4Crew.csrf)
      .send({ idempotencyKey: `ci-${Date.now()}`, validityMinutes: 120 });
    expect(checkInRes.status).toBe(201);

    // 3. Reload RELAY workspace: assignment MUST stay OFFERED & isActive (NOT auto-acked, NOT NO_ELIGIBLE_RESOURCE)
    const wsAfter = await request(app)
      .get('/api/v1/fleet/me/workspace')
      .set('Cookie', m4Crew.cookies);
    expect(wsAfter.status).toBe(200);
    expect(wsAfter.body.data.activeMission.id).toBe(missionId);
    expect(wsAfter.body.data.activeMission.isActive).toBe(true);
    expect(wsAfter.body.data.activeMission.assignmentStatus).toBe('OFFERED');
    expect(wsAfter.body.data.activeMission.currentState).toBe('ASSIGNMENT_PENDING');
    expect(wsAfter.body.data.activeMission.canonicalStage).not.toBe('NO_ELIGIBLE_RESOURCE');
    expect(wsAfter.body.data.trustnet.verification_status).toBe('VERIFIED_CURRENT');

    // 4. Simulate 120s timeout sweep: AMB-M4 offer cancelled -> RELAY marks isActive: false with ALLOCATION_TIMEOUT
    //    and emits ORG-scoped event for the timed-out operator org.
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const future = new Date(Date.now() + 180_000);
    const sweepRes = await sweepTimedOutAssignments(
      db,
      {
        userId: admin.userId,
        sessionId: '00000000-0000-0000-0000-000000000000',
        tenantId: SEED_IDS.tenantDemo,
        email: 'admin@demo.lifeline.test',
        displayName: 'System Sweep',
        role: 'ADMIN',
        roles: ['ADMIN'],
        cityCodes: [],
        workspaceType: 'ADMIN',
        organizationId: SEED_IDS.orgAdmin,
        permissions: [],
        jurisdictionCodes: [],
        memberships: [],
      },
      { missionId, now: future, timeoutSeconds: 120 }
    );
    expect(sweepRes.timedOutCount).toBe(1);

    const outboxOrg = await db.query<{ target_org_id: string | null }>(
      `SELECT target_org_id
       FROM domain_outbox_events
       WHERE care_mission_id = $1 AND event_type = 'ambulance.status.changed'
       ORDER BY id DESC LIMIT 1`,
      [missionId]
    );
    expect(outboxOrg.rows[0]?.target_org_id).toBe(SEED_IDS.orgOpMetro);

    const wsAfterTimeout = await request(app)
      .get('/api/v1/fleet/me/workspace')
      .set('Cookie', m4Crew.cookies);
    expect(wsAfterTimeout.status).toBe(200);
    expect(wsAfterTimeout.body.data.activeMission.assignmentStatus).toBe('CANCELLED');
    expect(wsAfterTimeout.body.data.activeMission.declineNote).toBe('ALLOCATION_TIMEOUT');
    expect(wsAfterTimeout.body.data.activeMission.isActive).toBe(false);

    // 5. Simulate exhausted fallback (all offers CANCELLED, mission ESCALATED_NO_ELIGIBLE_RESOURCE)
    //    and prove dispatcher can resume via evaluate + accept (matching CM-2027-SYN-7512A8).
    await db.query(
      `UPDATE ambulance_assignments SET assignment_status = 'CANCELLED', decline_note = 'ALLOCATION_TIMEOUT'
       WHERE care_mission_id = $1 AND assignment_status = 'OFFERED'`,
      [missionId]
    );
    await db.query(
      `UPDATE care_missions SET current_state = 'ESCALATED_NO_ELIGIBLE_RESOURCE' WHERE id = $1`,
      [missionId]
    );
    const reEval = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({});
    expect(reEval.status).toBe(201);
    const m4Re = reEval.body.data.recommendation.candidates.find(
      (c: { vehicleCode: string }) => c.vehicleCode === 'AMB-M4'
    );
    expect(m4Re?.isEligible).toBe(true);

    const reAssign = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${reEval.body.data.recommendation.recommendationId}/accept`)
      .set('Cookie', maya.cookies)
      .set('X-CSRF-Token', maya.csrf)
      .send({ ambulanceId: m4Re.ambulanceId });
    expect(reAssign.status).toBe(201);

    const mAfterResume = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [missionId]
    );
    expect(mAfterResume.rows[0]?.current_state).toBe('ASSIGNMENT_PENDING');

    // Prior cancelled assignment record MUST remain preserved for auditability
    const assignHist = await db.query<{ assignment_status: string }>(
      `SELECT assignment_status FROM ambulance_assignments WHERE care_mission_id = $1 AND ambulance_id = $2 ORDER BY assigned_at ASC`,
      [missionId, m4Re.ambulanceId]
    );
    expect(assignHist.rows.map((r) => r.assignment_status)).toEqual(['CANCELLED', 'OFFERED']);
  });
});
