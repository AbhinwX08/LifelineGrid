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
  DomainOutboxRelay,
  getMissedDomainEvents,
  MAX_RELAY_ATTEMPTS,
} from '../src/modules/events/domain-outbox.service.js';
import { assertAndApplyMissionTransition } from '../src/modules/missions/mission-transition.helper.js';
import {
  expireOverdueBedReservations,
  reserveHospitalBed,
  configureBedLedger,
  transitionBedReservation,
} from '../src/modules/hospitals/bed-ledger.service.js';
import {
  recoverOrphanedSimulationRuns,
  stopAllSimulationTimers,
} from '../src/modules/simulation/simulation.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function extractCsrf(agentRes: request.Response): string {
  const rawCookies = agentRes.headers['set-cookie'];
  const list = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
  for (const c of list) {
    const m = c.match(/llg_csrf=([^;]+)/);
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

describe('Phase 2 — Transactional Integrity, DLQ, Simulation Recovery & Hospital Bed Ledger', () => {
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
    stopAllSimulationTimers();
    await closeDatabasePool();
  });

  it('enforces atomic hospital bed ledger reservations, idempotency, expiry, admit/discharge & isolation', async () => {
    const hospA = SEED_IDS.hospNorthgate;
    const hospB = SEED_IDS.hospCity;
    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [hospA]
    );
    const deptId = deptRes.rows[0]!.id;

    const principalA = {
      userId: SEED_IDS.userHospNorthgate,
      tenantId: SEED_IDS.tenantDemo,
      email: 'ed.northgate@demo.lifeline.test',
      displayName: 'Northgate ED Desk',
      role: 'HOSPITAL' as const,
      roles: ['HOSPITAL' as const],
      workspaceType: 'HOSPITAL' as const,
      organizationId: SEED_IDS.orgHospNorthgate,
      jurisdictionCodes: [],
      cityCodes: [],
      permissions: [],
      memberships: [],
      sessionId: 'sess-a',
      isDemo: true,
    };

    const ledger = await configureBedLedger(db, principalA, hospA, {
      departmentId: deptId,
      bedCategory: 'ICU',
      totalBeds: 1,
    });
    expect(ledger.available_beds).toBe(1);

    // First reservation consumes the only bed
    const first = await reserveHospitalBed(db, principalA, hospA, {
      departmentId: deptId,
      bedCategory: 'ICU',
      idempotencyKey: 'bed-idem-1',
    });
    expect(first.deduplicated).toBe(false);
    expect(first.ledger.reserved_beds).toBe(1);
    expect(first.ledger.available_beds).toBe(0);

    // Duplicate retry with same idempotencyKey returns existing reservation safely
    const dup = await reserveHospitalBed(db, principalA, hospA, {
      departmentId: deptId,
      bedCategory: 'ICU',
      idempotencyKey: 'bed-idem-1',
    });
    expect(dup.deduplicated).toBe(true);
    expect(dup.reservation.id).toBe(first.reservation.id);

    // Competing reservation cannot overbook the last bed
    await expect(
      reserveHospitalBed(db, principalA, hospA, {
        departmentId: deptId,
        bedCategory: 'ICU',
        idempotencyKey: 'bed-idem-2',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'NO_AVAILABLE_BED' });

    // Cannot reduce total_beds below reserved + occupied
    await expect(
      configureBedLedger(db, principalA, hospA, {
        departmentId: deptId,
        bedCategory: 'ICU',
        totalBeds: 0,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'BED_CAPACITY_BELOW_ALLOCATED' });

    // Hospital B cannot transition Hospital A's reservation
    await expect(
      transitionBedReservation(db, principalA, hospB, first.reservation.id, 'ADMIT')
    ).rejects.toMatchObject({ statusCode: 404 });

    // Admit -> Discharge -> Double discharge rejected
    const admitted = await transitionBedReservation(
      db,
      principalA,
      hospA,
      first.reservation.id,
      'ADMIT'
    );
    expect(admitted.ledger.reserved_beds).toBe(0);
    expect(admitted.ledger.occupied_beds).toBe(1);

    const discharged = await transitionBedReservation(
      db,
      principalA,
      hospA,
      first.reservation.id,
      'DISCHARGE'
    );
    expect(discharged.ledger.occupied_beds).toBe(0);
    expect(discharged.ledger.available_beds).toBe(1);

    await expect(
      transitionBedReservation(db, principalA, hospA, first.reservation.id, 'DISCHARGE')
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVALID_RESERVATION_STATE' });

    // Expired reservation releases bed back to available pool
    const exp = await reserveHospitalBed(db, principalA, hospA, {
      departmentId: deptId,
      bedCategory: 'ICU',
      idempotencyKey: 'bed-idem-exp',
    });
    await db.query(
      `UPDATE hospital_bed_reservations
       SET reserved_at = CURRENT_TIMESTAMP - INTERVAL '20 minutes',
           expires_at = CURRENT_TIMESTAMP - INTERVAL '10 minutes'
       WHERE id = $1`,
      [exp.reservation.id]
    );
    const expiredCount = await expireOverdueBedReservations(db, SEED_IDS.tenantDemo, hospA);
    expect(expiredCount).toBe(1);

    const finalLed = await db.query<{ reserved_beds: number; occupied_beds: number }>(
      `SELECT reserved_beds, occupied_beds FROM hospital_bed_ledger WHERE id = $1`,
      [ledger.id]
    );
    expect(finalLed.rows[0]!.reserved_beds).toBe(0);
    expect(finalLed.rows[0]!.occupied_beds).toBe(0);
  });

  it('enqueues real monotonic domain_outbox_events inside centralized mission transitions', async () => {
    const missionRes = await db.query<{ id: string }>(
      `SELECT id FROM care_missions WHERE tenant_id = $1 AND current_state = 'RECEIVED' LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    const missionId =
      missionRes.rows[0]?.id ??
      (
        await db.query<{ id: string }>(
          `SELECT id FROM care_missions WHERE tenant_id = $1 AND current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED') LIMIT 1`,
          [SEED_IDS.tenantDemo]
        )
      ).rows[0]!.id;
    const currentStateRes = await db.query<{ current_state: string }>(
      `SELECT current_state FROM care_missions WHERE id = $1`,
      [missionId]
    );
    const nextState =
      currentStateRes.rows[0]!.current_state === 'RECEIVED' ? 'INTAKE_REVIEW' : 'MISSION_ESCALATED';
    const dispatcher = {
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
      sessionId: 'sess-disp',
      isDemo: true,
    };

    const applied = await db.withTransaction((tx) =>
      assertAndApplyMissionTransition(tx, {
        missionId,
        principal: dispatcher,
        nextState,
        reason: 'Phase 2 unified event spine test',
        allowOrchestratedJump: true,
      })
    );
    expect(applied.currentState).toBe(nextState);

    const ev = await db.query<{ id: string; event_type: string }>(
      `SELECT id::text, event_type FROM domain_outbox_events WHERE event_id = $1`,
      [applied.eventId]
    );
    expect(ev.rows.length).toBe(1);
    expect(BigInt(ev.rows[0]!.id)).toBeGreaterThan(0n);
    expect(ev.rows[0]!.event_type).toBe('mission.status.changed');
  });

  it('exposes dead-letter outbox events to ADMIN only and allows safe manual replay', async () => {
    const dlqId = crypto.randomUUID();
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope,
         payload, attempts, last_error, is_simulated
       ) VALUES ($1,$2,'simulation.started','TENANT','PUBLIC_STATUS','{"dlqTest":true}'::jsonb,$3,'Simulated relay failure',TRUE)
       RETURNING id::text`,
      [dlqId, SEED_IDS.tenantDemo, MAX_RELAY_ATTEMPTS]
    );
    const seqId = inserted.rows[0]!.id;

    const patAgent = request.agent(app);
    await patAgent.post('/api/v1/auth/login').send({
      email: 'patient.kiran@demo.lifeline.test',
      password: DEMO_PASSWORD,
    });
    expect((await patAgent.get('/api/v1/events/dead-letter')).status).toBe(403);

    const adminAgent = request.agent(app);
    const loginRes = await adminAgent.post('/api/v1/auth/login').send({
      email: 'admin@demo.lifeline.test',
      password: DEMO_PASSWORD,
    });
    const csrf = loginRes.body.data.csrfToken as string;

    const healthRes = await adminAgent.get('/api/v1/events/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.outbox.deadLetterCount).toBeGreaterThanOrEqual(1);

    const dlqRes = await adminAgent.get('/api/v1/events/dead-letter');
    expect(dlqRes.status).toBe(200);
    expect(dlqRes.body.data.events.some((e: { sequenceId: string }) => e.sequenceId === seqId)).toBe(
      true
    );

    const replayRes = await adminAgent
      .post(`/api/v1/events/dead-letter/${seqId}/replay`)
      .set('x-csrf-token', csrf);
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.status).toBe('REQUEUED');

    const relay = new DomainOutboxRelay({ dbProvider: async () => db });
    const flushed = await relay.flushOnce(db);
    expect(flushed).toBeGreaterThanOrEqual(1);
  });

  it('detects out-of-window replay gaps instead of silently dropping events', async () => {
    const base = await db.query<{ id: string }>(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope,
         payload, is_simulated, occurred_at
       ) VALUES ($1,$2,'simulation.started','TENANT','PUBLIC_STATUS','{}'::jsonb,TRUE,CURRENT_TIMESTAMP - INTERVAL '10 minutes')
       RETURNING id::text`,
      [crypto.randomUUID(), SEED_IDS.tenantDemo]
    );
    const cursorBeforeGap = String(BigInt(base.rows[0]!.id) - 1n);

    // Insert a newer in-window event after the expired one
    await db.query(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope,
         payload, is_simulated, occurred_at
       ) VALUES ($1,$2,'simulation.started','TENANT','PUBLIC_STATUS','{}'::jsonb,TRUE,CURRENT_TIMESTAMP)`,
      [crypto.randomUUID(), SEED_IDS.tenantDemo]
    );

    const replay = await getMissedDomainEvents(
      db,
      {
        tenantId: SEED_IDS.tenantDemo,
        userId: SEED_IDS.userAdmin,
        role: 'ADMIN',
        organizationIds: [],
      },
      cursorBeforeGap
    );
    expect(replay.resyncRequired).toBe(true);
  });

  it('recovers orphaned RUNNING simulation runs to PAUSED on startup', async () => {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO simulation_runs (
         tenant_id, scenario_code, scenario_name, seed, status, speed_mode,
         tick_interval_ms, current_tick, max_ticks, started_at
       ) VALUES ($1,'stable','Stable Baseline',42,'RUNNING','NORMAL',2000,3,20,CURRENT_TIMESTAMP)
       RETURNING id`,
      [SEED_IDS.tenantDemo]
    );
    const runId = ins.rows[0]!.id;

    const recovery = await recoverOrphanedSimulationRuns(db);
    expect(recovery.recoveredRunIds).toContain(runId);

    const after = await db.query<{ status: string }>(
      `SELECT status FROM simulation_runs WHERE id = $1`,
      [runId]
    );
    expect(after.rows[0]!.status).toBe('PAUSED');
  });
});
