import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';
import {
  blocksEligibilityByTruthState,
  isSuspendedState,
  toOperationalReadinessState,
  toTrustnetTruthState,
} from '../src/modules/trustnet/trustnet.states.js';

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
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

describe('Prompt 06A — Controlled P0 Corrections & Security Hardening', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) throw new Error('Test DB not initialized');
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  // -------------------------------------------------------------------------
  // P0-1: Shift ownership & IDOR security
  // -------------------------------------------------------------------------
  it('P0-1: enforces strict role, crew, org, and jurisdiction authorization on GET /shifts/:shiftId', async () => {
    const shiftC3 = deterministicUuid('shift:CREW-C3');

    const crewC3 = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const crewC4 = await loginAs(app, 'crew.c4@demo.lifeline.test');
    const otherOrgSupervisor = await loginAs(app, 'ops.horizon@demo.lifeline.test');
    const metroAdmin = await loginAs(app, 'provider.admin@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const hospital = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    // Allowed: assigned crew, same-org provider admin, authorized dispatcher, platform admin
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', crewC3.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', metroAdmin.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', dispatcher.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', admin.cookies)).status).toBe(200);

    // Denied: unassigned crew, crew/supervisor from another org, patient, hospital
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', crewC4.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', otherOrgSupervisor.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', patient.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/v1/trustnet/shifts/${shiftC3}`).set('Cookie', hospital.cookies)).status).toBe(403);

    // Patient also denied internal resource passport
    expect((await request(app).get(`/api/v1/trustnet/resources/${SEED_IDS.ambC3}/passport`).set('Cookie', patient.cookies)).status).toBe(403);
  });

  // -------------------------------------------------------------------------
  // P0-2: Dual-layer TRUSTNET truth state <-> operational readiness mapping
  // -------------------------------------------------------------------------
  it('P0-2: maps TRUSTNET truth states and operational readiness states deterministically', async () => {
    expect(toOperationalReadinessState('SUSPENDED')).toBe('SUSPENDED_OUT_OF_SERVICE');
    expect(toTrustnetTruthState('SUSPENDED_OUT_OF_SERVICE')).toBe('SUSPENDED');
    expect(toOperationalReadinessState('VERIFIED_CURRENT')).toBe('VERIFIED_CURRENT');
    expect(isSuspendedState('SUSPENDED')).toBe(true);
    expect(isSuspendedState('SUSPENDED_OUT_OF_SERVICE')).toBe(true);
    expect(blocksEligibilityByTruthState('VERIFIED_CURRENT')).toBe(false);
    expect(blocksEligibilityByTruthState('STALE')).toBe(true);
    expect(blocksEligibilityByTruthState('SUSPENDED')).toBe(true);

    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const a1 = await request(app)
      .get(`/api/v1/trustnet/resources/${SEED_IDS.ambA1}/passport`)
      .set('Cookie', disp.cookies);
    expect(a1.status).toBe(200);
    expect(a1.body.data.passport.verification_status).toBe('SUSPENDED');
    expect(a1.body.data.passport.operational_readiness_equivalent).toBe('SUSPENDED_OUT_OF_SERVICE');
  });

  // -------------------------------------------------------------------------
  // P0-3: Complete fleet demonstration data (all 9 ambulances have crew/shift/equipment)
  // -------------------------------------------------------------------------
  it('P0-3: seeds crews, shifts, and equipment for AMB-H2, AMB-H3, AMB-M4, and AMB-M5 idempotently', async () => {
    const db = await getDatabaseClient();
    await runSeeds(db!); // Second run verifies idempotency

    const res = await db!.query<{
      vehicle_code: string;
      crews: string;
      shifts: string;
      equipment: string;
    }>(`
      SELECT a.vehicle_code,
             (SELECT COUNT(*)::text FROM ambulance_crews ac WHERE ac.ambulance_id = a.id) AS crews,
             (SELECT COUNT(*)::text FROM crew_shift_records csr WHERE csr.ambulance_id = a.id) AS shifts,
             (SELECT COUNT(*)::text FROM ambulance_equipment ae WHERE ae.ambulance_id = a.id) AS equipment
      FROM ambulances a
      WHERE a.vehicle_code IN ('AMB-H2', 'AMB-H3', 'AMB-M4', 'AMB-M5')
      ORDER BY a.vehicle_code ASC
    `);
    expect(res.rows).toHaveLength(4);
    for (const row of res.rows) {
      expect(Number(row.crews)).toBe(1);
      expect(Number(row.shifts)).toBe(1);
      expect(Number(row.equipment)).toBeGreaterThanOrEqual(1);
    }

    // AMB-M4 is VERIFIED_CURRENT and backed by matching evidence + verification record
    const m4Ev = await db!.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM resource_evidence re
       JOIN verification_records vr ON vr.evidence_id = re.id
       WHERE re.resource_id = $1 AND re.verification_state = 'VERIFIED_CURRENT'`,
      [SEED_IDS.ambM4]
    );
    expect(Number(m4Ev.rows[0]?.cnt)).toBeGreaterThanOrEqual(1);
  });

  // -------------------------------------------------------------------------
  // P0-4: resource_state_history written transactionally on check-in & idempotent
  // -------------------------------------------------------------------------
  it('P0-4: records resource_state_history exactly once on idempotent one-tap check-in and issue reports', async () => {
    const db = await getDatabaseClient();
    const crewM4 = await loginAs(app, 'crew.m4@demo.lifeline.test');
    const shiftM4 = deterministicUuid('shift:CREW-M4');

    const beforeRes = await db!.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM resource_state_history WHERE resource_id = $1`,
      [SEED_IDS.ambM4]
    );
    const beforeCount = Number(beforeRes.rows[0]?.cnt ?? 0);

    // First YES check-in creates exactly 1 history entry
    const yes1 = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftM4}/check-in`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'idem-p04-m4-yes-1' });
    expect(yes1.status).toBe(201);

    // Duplicate retry MUST NOT insert a second history row
    const yes2 = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftM4}/check-in`)
      .set('Cookie', crewM4.cookies)
      .set('X-CSRF-Token', crewM4.csrf)
      .send({ idempotencyKey: 'idem-p04-m4-yes-1' });
    expect(yes2.status).toBe(200);
    expect(yes2.body.data.deduplicated).toBe(true);

    const afterRes = await db!.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM resource_state_history WHERE resource_id = $1`,
      [SEED_IDS.ambM4]
    );
    expect(Number(afterRes.rows[0]?.cnt ?? 0)).toBe(beforeCount + 1);

    // Rejected check-in from unauthorized crew MUST NOT create history
    const crewC3 = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const unauth = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftM4}/check-in`)
      .set('Cookie', crewC3.cookies)
      .set('X-CSRF-Token', crewC3.csrf)
      .send({ idempotencyKey: 'idem-p04-unauth' });
    expect(unauth.status).toBe(403);

    const afterUnauthRes = await db!.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM resource_state_history WHERE resource_id = $1`,
      [SEED_IDS.ambM4]
    );
    expect(Number(afterUnauthRes.rows[0]?.cnt ?? 0)).toBe(beforeCount + 1);
  });
});
