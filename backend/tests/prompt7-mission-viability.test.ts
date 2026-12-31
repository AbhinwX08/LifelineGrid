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
import { evaluateMissionViability } from '../src/modules/missions/mission-viability.service.js';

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

async function createMission(
  app: ReturnType<typeof createApp>,
  session: { cookies: string[]; csrf: string },
  label: string
) {
  const res = await request(app)
    .post('/api/v1/missions')
    .set('Cookie', session.cookies)
    .set('X-CSRF-Token', session.csrf)
    .send({
      categoryCode: 'CARDIAC_EVENT',
      jurisdictionCode: 'IN-DEMO-01',
      source: 'DISPATCHER_ASSISTED',
      location: {
        locationLabel: label,
        landmarkDescription: 'Prompt 7 Viability Test Landmark',
        latitude: 12.9712,
        longitude: 77.5905,
        locationConfidence: 'HIGH',
        locationSource: 'DEVICE_GPS',
        isRuralArea: false,
      },
    });
  expect(res.status).toBe(201);
  return res.body.data.mission.id as string;
}

describe('Prompt 7 — Mission Viability Monitoring, Stale Detection, Alert Deduplication & RBAC', () => {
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

  it('classifies unassigned mission as UNKNOWN (never VIABLE) and detects declined ambulance, stale GPS, suspended capability & expired bed hold', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'Prompt 7 Viability Test');

    // 1. Fresh unassigned mission with no referral -> UNKNOWN (never falsely VIABLE!)
    const initial = await request(app)
      .get(`/api/v1/missions/${missionId}/viability`)
      .set('Cookie', disp.cookies);
    expect(initial.status).toBe(200);
    expect(initial.body.data.overallStatus).toBe('UNKNOWN');
    expect(initial.body.data.dimensions.ambulance.status).toBe('UNKNOWN');
    expect(initial.body.data.dimensions.hospital.status).toBe('UNKNOWN');

    // 2. Assign a DECLINED ambulance with stale GPS (40 min ago)
    const ambRes = await db.query<{ id: string }>(
      `SELECT id FROM ambulances WHERE tenant_id = $1 ORDER BY vehicle_code ASC LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    const ambId = ambRes.rows[0]!.id;
    await db.query(
      `UPDATE ambulances SET last_location_at = $2, current_latitude = 12.97, current_longitude = 77.59 WHERE id = $1`,
      [ambId, new Date(Date.now() - 40 * 60_000).toISOString()]
    );
    await db.query(
      `INSERT INTO ambulance_assignments (
         id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, decline_reason_code, is_override, assigned_at
       ) VALUES ($1,$2,$3,$4,'DECLINED','MECHANICAL_ISSUE',FALSE,$5)`,
      [crypto.randomUUID(), missionId, ambId, SEED_IDS.userDispatcher, new Date().toISOString()]
    );

    // Add referral to Riverview and suspend CRITICAL_CARE + create expired bed hold
    const refRes = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ receivingHospitalId: SEED_IDS.hospRiverview, requiredCapabilityCode: 'CRITICAL_CARE' });
    expect(refRes.status).toBe(201);

    await db.query(
      `UPDATE facility_capabilities SET verification_state = 'SUSPENDED_OUT_OF_SERVICE'
       WHERE hospital_id = $1 AND capability_code = 'CRITICAL_CARE'`,
      [SEED_IDS.hospRiverview]
    );

    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [SEED_IDS.hospRiverview]
    );
    const deptId = deptRes.rows[0]!.id;
    await db.query(
      `INSERT INTO hospital_bed_ledger (
         id, tenant_id, hospital_id, department_id, bed_category, total_beds, reserved_beds, occupied_beds, is_synthetic
       ) VALUES ($1,$2,$3,$4,'ICU',2,1,0,TRUE)
       ON CONFLICT (hospital_id, department_id, bed_category) DO UPDATE SET total_beds = 2, reserved_beds = 1`,
      [crypto.randomUUID(), SEED_IDS.tenantDemo, SEED_IDS.hospRiverview, deptId]
    );
    const ledId = (
      await db.query<{ id: string }>(
        `SELECT id FROM hospital_bed_ledger WHERE hospital_id = $1 AND department_id = $2 AND bed_category = 'ICU'`,
        [SEED_IDS.hospRiverview, deptId]
      )
    ).rows[0]!.id;
    await db.query(
      `INSERT INTO hospital_bed_reservations (
         tenant_id, ledger_id, hospital_id, department_id, care_mission_id, bed_category, status, reserved_at, expires_at
       ) VALUES ($1,$2,$3,$4,$5,'ICU','RESERVED',$6,$7)`,
      [
        SEED_IDS.tenantDemo,
        ledId,
        SEED_IDS.hospRiverview,
        deptId,
        missionId,
        new Date(Date.now() - 15 * 60_000).toISOString(),
        new Date(Date.now() - 5 * 60_000).toISOString(),
      ]
    );

    // 3. Evaluate & persist TWICE -> alerts must deduplicate!
    const eval1 = await request(app)
      .post(`/api/v1/missions/${missionId}/viability/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(eval1.status).toBe(200);
    expect(eval1.body.data.overallStatus).toBe('NON_VIABLE');
    expect(eval1.body.data.reasonCodes).toEqual(
      expect.arrayContaining([
        'AMBULANCE_DECLINED',
        'AMBULANCE_LOCATION_STALE',
        'HOSPITAL_CAPABILITY_UNVERIFIED',
        'HOSPITAL_BED_RESERVATION_EXPIRED',
      ])
    );
    const alertCount1 = eval1.body.data.activeAlerts.length;
    expect(alertCount1).toBeGreaterThanOrEqual(2);

    const eval2 = await request(app)
      .post(`/api/v1/missions/${missionId}/viability/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({});
    expect(eval2.status).toBe(200);
    expect(eval2.body.data.activeAlerts.length).toBe(alertCount1);

    // 4. Acknowledge alert -> status becomes ACKNOWLEDGED (NOT RESOLVED!)
    const alertId = eval2.body.data.activeAlerts[0].id as string;
    const ackRes = await request(app)
      .post(`/api/v1/missions/${missionId}/viability/alerts/${alertId}/acknowledge`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ note: 'Dispatcher reviewing replacement unit.' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.alert.status).toBe('ACKNOWLEDGED');

    // Canonical mission.viability.* events emitted with real monotonic sequence IDs
    const evs = await db.query<{ event_type: string; id: string }>(
      `SELECT event_type, id::text FROM domain_outbox_events
       WHERE care_mission_id = $1 AND event_type LIKE 'mission.viability.%'
       ORDER BY id ASC`,
      [missionId]
    );
    expect(evs.rows.map((e) => e.event_type)).toEqual(
      expect.arrayContaining(['mission.viability.non_viable', 'mission.viability.alert.acknowledged'])
    );
    for (const r of evs.rows) {
      expect(BigInt(r.id)).toBeGreaterThan(0n);
    }
  });

  it('supports bounded sweep, monitoring health, cross-tenant rejection, and strict RBAC', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'Prompt 7 RBAC Sweep Test');

    // Bounded sweep & health endpoint
    const sweepRes = await request(app)
      .post('/api/v1/viability/sweep')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ limit: 5 });
    expect(sweepRes.status).toBe(200);
    expect(sweepRes.body.data.scannedCount).toBeLessThanOrEqual(5);

    const healthRes = await request(app).get('/api/v1/viability/health').set('Cookie', disp.cookies);
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.totalEvaluations).toBeGreaterThanOrEqual(1);

    // Patient strictly blocked on all viability endpoints
    expect(
      (await request(app).get(`/api/v1/missions/${missionId}/viability`).set('Cookie', patient.cookies)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/viability/health').set('Cookie', patient.cookies)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/viability/sweep')
          .set('Cookie', patient.cookies)
          .set('X-CSRF-Token', patient.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Clinician can read viability, CANNOT trigger manual evaluate or global sweep
    expect(
      (await request(app).get(`/api/v1/missions/${missionId}/viability`).set('Cookie', clinician.cookies)).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/viability/evaluate`)
          .set('Cookie', clinician.cookies)
          .set('X-CSRF-Token', clinician.csrf)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/viability/sweep')
          .set('Cookie', clinician.cookies)
          .set('X-CSRF-Token', clinician.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Cross-tenant isolation throws NotFound
    await expect(
      evaluateMissionViability(db, crypto.randomUUID(), missionId)
    ).rejects.toThrow(/not found/i);
  });
});
