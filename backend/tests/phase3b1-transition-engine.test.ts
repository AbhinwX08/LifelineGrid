import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';
import { missionOutboxBus } from '../src/modules/missions/mission.outbox.js';
import {
  assertAndApplyMissionTransition,
  assertMissionNotTerminal,
} from '../src/modules/missions/mission-transition.helper.js';
import type { AuthenticatedPrincipal } from '../src/common/types/roles.js';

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

async function createMission(
  app: ReturnType<typeof createApp>,
  disp: { cookies: string[]; csrf: string },
  key: string
) {
  const res = await request(app)
    .post('/api/v1/missions')
    .set('Cookie', disp.cookies)
    .set('X-CSRF-Token', disp.csrf)
    .send({
      categoryCode: 'MEDICAL_EMERGENCY',
      location: {
        locationLabel: 'Sector 22 Market',
        landmarkDescription: 'Near main bus stop',
        locationConfidence: 'LOW',
        locationSource: 'LANDMARK_ONLY',
        isRuralArea: false,
      },
      idempotencyKey: key,
    });
  expect(res.status).toBe(201);
  return res.body.data.mission.id as string;
}

describe('Phase 3B-1: Central Care Mission Transition Engine', () => {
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

  it('validates terminal-state guard and unknown-state rejection', () => {
    for (const term of ['CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED']) {
      expect(() => assertMissionNotTerminal(term)).toThrow(/cannot be modified/i);
    }
    expect(() => assertMissionNotTerminal('COMPLETELY_UNKNOWN_STATE')).toThrow(/Unrecognized/i);
    expect(() => assertMissionNotTerminal('EN_ROUTE_TO_PATIENT')).not.toThrow();
  });

  it('executes valid transitions with exactly-once version increment and rejects invalid jumps, stale versions, and unauthorized roles', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'p3b1-basic-flow');

    const getState = async () =>
      (await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', disp.cookies)).body.data;

    const initial = await getState();
    expect(initial.currentState).toBe('RECEIVED'); // legacy alias preserved
    const v0 = initial.versionNumber as number;

    // Unknown state rejected safely (400)
    const unknownRes = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'NOT_A_REAL_STATE', expectedVersion: v0 });
    expect(unknownRes.status).toBe(400);

    // Invalid jump rejected (400)
    const invalidRes = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'HANDOVER_COMPLETED', expectedVersion: v0 });
    expect(invalidRes.status).toBe(400);

    // Unauthorized role rejected (403)
    const unauthRole = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', patient.cookies)
      .set('X-CSRF-Token', patient.csrf)
      .send({ nextState: 'AWAITING_ALLOCATION', expectedVersion: v0 });
    expect(unauthRole.status).toBe(403);

    // Valid transition from legacy RECEIVED -> canonical AWAITING_ALLOCATION increments version exactly once
    const okRes = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'AWAITING_ALLOCATION', expectedVersion: v0 });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.previousState).toBe('RECEIVED');
    expect(okRes.body.data.currentState).toBe('AWAITING_ALLOCATION');
    expect(okRes.body.data.versionNumber).toBe(v0 + 1);

    // Stale expectedVersion rejected (409 CONCURRENT_MODIFICATION)
    const staleRes = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'RESOURCE_RECOMMENDED', expectedVersion: v0 });
    expect(staleRes.status).toBe(409);
    expect(staleRes.body.error.code).toBe('CONCURRENT_MODIFICATION');

    // Non-state metadata updates (escalation & ETA) do NOT increment current_version_number
    const escRes = await request(app)
      .post(`/api/v1/missions/${missionId}/escalations`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ category: 'OPERATIONAL_DELAY', note: 'Traffic reported near sector plaza.' });
    expect(escRes.status).toBe(201);
    expect((await getState()).versionNumber).toBe(v0 + 1);

    const etaRes = await request(app)
      .post(`/api/v1/missions/${missionId}/eta`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ etaMinSeconds: 300, etaMaxSeconds: 600, etaSource: 'SIMULATED_HAVERSINE_FALLBACK' });
    expect(etaRes.status).toBe(200);
    expect((await getState()).versionNumber).toBe(v0 + 1);
  });

  it('blocks all lifecycle mutations on terminal missions (409 TERMINAL_STATE)', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'p3b1-terminal-guards');

    const v0 = (await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', disp.cookies))
      .body.data.versionNumber as number;

    // Cancel the mission into terminal state
    const cancelRes = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'MISSION_CANCELLED', expectedVersion: v0, reason: 'Caller confirmed false alarm.' });
    expect(cancelRes.status).toBe(200);

    // Every lifecycle endpoint must return 409 TERMINAL_STATE (not silently overwrite!)
    const trAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ nextState: 'AWAITING_ALLOCATION', expectedVersion: v0 + 1 });
    expect(trAfterCancel.status).toBe(409);
    expect(trAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    const escAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/escalations`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ category: 'OTHER', note: 'Should be blocked on terminal mission.' });
    expect(escAfterCancel.status).toBe(409);
    expect(escAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    const etaAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/eta`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ etaMinSeconds: 120, etaMaxSeconds: 240, etaSource: 'MANUAL_CREW_UPDATE' });
    expect(etaAfterCancel.status).toBe(409);
    expect(etaAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    const arrAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/arrival`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(arrAfterCancel.status).toBe(409);
    expect(arrAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    const destAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/destination-change`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ newReceivingHospitalId: SEED_IDS.hospRiverview, reason: 'Blocked terminal change.' });
    expect(destAfterCancel.status).toBe(409);
    expect(destAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    const hoInitAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/initiate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(hoInitAfterCancel.status).toBe(409);
    expect(hoInitAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    // Also attach an active assignment directly to verify crew acknowledge cannot revive a terminal mission
    await db.query(
      `INSERT INTO ambulance_assignments (care_mission_id, ambulance_id, assignment_status, decided_by_user_id)
       VALUES ($1, $2, 'OFFERED', $3)`,
      [missionId, SEED_IDS.ambM4, disp.userId]
    );
    const ackAfterCancel = await request(app)
      .post(`/api/v1/missions/${missionId}/acknowledge`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({});
    expect(ackAfterCancel.status).toBe(409);
    expect(ackAfterCancel.body.error.code).toBe('TERMINAL_STATE');

    // Cross-hospital access remains 403/404
    const foreignHo = await request(app)
      .post(`/api/v1/missions/${missionId}/handover/complete`)
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({});
    expect([403, 404, 409]).toContain(foreignHo.status);
  });

  it('prevents silent overwrites under concurrent transitions and never publishes or leaves partial rows on rollback', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'p3b1-concurrent-rollback');

    const v0 = (await request(app).get(`/api/v1/missions/${missionId}`).set('Cookie', disp.cookies))
      .body.data.versionNumber as number;

    // 1. Two concurrent transitions using identical expectedVersion: exactly 1 succeeds, 1 gets 409
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ nextState: 'AWAITING_ALLOCATION', expectedVersion: v0 }),
      request(app)
        .post(`/api/v1/missions/${missionId}/transitions`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({ nextState: 'INTAKE_REVIEW', expectedVersion: v0 }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // 2. Rollback inside transaction leaves zero partial events/history/outbox and emits zero SSE broadcasts
    const eventsBefore = (
      await db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM mission_events WHERE care_mission_id = $1`, [missionId])
    ).rows[0]!.c;
    const historyBefore = (
      await db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM mission_status_history WHERE care_mission_id = $1`, [missionId])
    ).rows[0]!.c;
    const outboxBefore = (
      await db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM mission_outbox_events WHERE care_mission_id = $1`, [missionId])
    ).rows[0]!.c;

    const publishSpy = vi.spyOn(missionOutboxBus, 'publish');
    const principal: AuthenticatedPrincipal = {
      userId: disp.userId,
      email: 'dispatch.maya@demo.lifeline.test',
      displayName: 'Maya Dispatch',
      tenantId: SEED_IDS.tenantDemo,
      organizationId: SEED_IDS.orgDispatch,
      role: 'DISPATCHER',
      roles: ['DISPATCHER'],
      workspaceType: 'DISPATCHER',
      cityCodes: [],
      permissions: [],
      jurisdictionCodes: [],
      memberships: [],
      sessionId: deterministicUuid('session:p3b1-test'),
    };

    await expect(
      db.withTransaction(async (tx) => {
        await assertAndApplyMissionTransition(tx, {
          missionId,
          principal,
          nextState: 'MISSION_ESCALATED',
          reason: 'Forced rollback test.',
        });
        throw new Error('SIMULATED_MID_TRANSACTION_FAILURE');
      })
    ).rejects.toThrow('SIMULATED_MID_TRANSACTION_FAILURE');

    // No publish happened during failed transaction
    expect(publishSpy).not.toHaveBeenCalled();

    const eventsAfter = (
      await db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM mission_events WHERE care_mission_id = $1`, [missionId])
    ).rows[0]!.c;
    const historyAfter = (
      await db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM mission_status_history WHERE care_mission_id = $1`, [missionId])
    ).rows[0]!.c;
    const outboxAfter = (
      await db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM mission_outbox_events WHERE care_mission_id = $1`, [missionId])
    ).rows[0]!.c;

    expect(eventsAfter).toBe(eventsBefore);
    expect(historyAfter).toBe(historyBefore);
    expect(outboxAfter).toBe(outboxBefore);
    publishSpy.mockRestore();
  });
});
