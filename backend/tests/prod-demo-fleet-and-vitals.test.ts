import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { env, isDemoModeEnabled } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { listRelayFleetVehicles, getRelayVehicleCrewIdentity } from '../src/modules/fleet/relay-fleet.service.js';
import {
  getLatestPatientVitals,
  seedAllDemoPatientVitals,
} from '../src/modules/patients/patient-vitals.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function extractCookieHeader(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(';')[0] ?? '');
}

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return {
    cookies: extractCookieHeader(res),
    user: res.body.data.user as { id: string; tenantId: string },
  };
}

describe('Production demo fleet eligibility, synthetic vitals & idempotent seed repair', () => {
  const app = createApp();
  let db: DatabaseClient;
  const origNodeEnv = env.NODE_ENV;
  const origAllowDemo = env.ALLOW_DEMO_LOGIN;

  beforeAll(async () => {
    process.env['DEMO_DATASET_PROFILE'] = 'demo-capacity';
    const client = await getDatabaseClient();
    if (!client) throw new Error('Expected in-memory PGlite DB client');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    (env as { NODE_ENV: string }).NODE_ENV = origNodeEnv;
    (env as { ALLOW_DEMO_LOGIN?: boolean }).ALLOW_DEMO_LOGIN = origAllowDemo;
    await closeDatabasePool();
  });

  beforeEach(() => {
    (env as { NODE_ENV: string }).NODE_ENV = origNodeEnv;
    (env as { ALLOW_DEMO_LOGIN?: boolean }).ALLOW_DEMO_LOGIN = origAllowDemo;
  });

  describe('Ambulance crew demo eligibility in production', () => {
    it('enables valid synthetic demo crew when NODE_ENV=production and ALLOW_DEMO_LOGIN=true', async () => {
      (env as { NODE_ENV: string }).NODE_ENV = 'production';
      (env as { ALLOW_DEMO_LOGIN?: boolean }).ALLOW_DEMO_LOGIN = true;
      expect(isDemoModeEnabled()).toBe(true);

      const vehicles = await listRelayFleetVehicles(db);
      expect(vehicles.length).toBeGreaterThanOrEqual(12);
      const c3 = vehicles.find((v) => v.vehicleCode === 'AMB-C3');
      expect(c3).toBeDefined();
      const eligible = c3!.crewOptions.find((c) => c.email === 'crew.c3@demo.lifeline.test');
      expect(eligible?.demoEligible).toBe(true);
      expect(eligible?.blockedReason).toBeNull();

      const identity = await getRelayVehicleCrewIdentity(db, 'AMB-C3', {
        crewEmail: 'crew.c3@demo.lifeline.test',
      });
      expect(identity.crewConfigured).toBe(true);
      expect(identity.demoModeEnabled).toBe(true);
    });

    it('rejects unauthenticated fleet listing and blocks demo crew when NODE_ENV=production and ALLOW_DEMO_LOGIN is false/unset', async () => {
      (env as { NODE_ENV: string }).NODE_ENV = 'production';
      (env as { ALLOW_DEMO_LOGIN?: boolean }).ALLOW_DEMO_LOGIN = false;
      expect(isDemoModeEnabled()).toBe(false);

      await expect(listRelayFleetVehicles(db)).rejects.toMatchObject({ statusCode: 401 });
      await expect(getRelayVehicleCrewIdentity(db, 'AMB-C3')).rejects.toMatchObject({
        statusCode: 401,
      });

      const tRes = await db.query<{ id: string }>(`SELECT id FROM tenants WHERE is_demo = TRUE LIMIT 1`);
      const vehicles = await listRelayFleetVehicles(db, { tenantId: tRes.rows[0]!.id });
      const c3 = vehicles.find((v) => v.vehicleCode === 'AMB-C3');
      expect(c3?.crewOptions[0]?.demoEligible).toBe(false);
      expect(c3?.crewOptions[0]?.blockedReason).toBe('Demo crew accounts are disabled in production mode.');
      expect(c3?.crewOptions[0]?.email).toBeNull();
    });

    it('keeps inactive crew, inactive users, unauthorized mappings, and cross-tenant requests blocked even when demo mode is enabled', async () => {
      (env as { NODE_ENV: string }).NODE_ENV = 'production';
      (env as { ALLOW_DEMO_LOGIN?: boolean }).ALLOW_DEMO_LOGIN = true;

      // Cross-tenant rejection (non-matching tenant returns empty list / 404)
      const emptyVehicles = await listRelayFleetVehicles(db, {
        tenantId: '00000000-0000-4000-8000-000000009999',
      });
      expect(emptyVehicles).toHaveLength(0);
      await expect(
        getRelayVehicleCrewIdentity(db, 'AMB-C3', {
          tenantId: '00000000-0000-4000-8000-000000009999',
        })
      ).rejects.toMatchObject({ statusCode: 404 });

      // Unauthorized crew-to-vehicle mismatch
      await expect(
        getRelayVehicleCrewIdentity(db, 'AMB-C3', {
          crewEmail: 'crew.a1@demo.lifeline.test',
        })
      ).rejects.toMatchObject({ statusCode: 403, code: 'CREW_AMBULANCE_MISMATCH' });

      // Temporarily mark crew member OFF_DUTY -> must be blocked
      const cmRes = await db.query<{ id: string }>(
        `SELECT cm.id FROM crew_members cm JOIN users u ON u.id = cm.user_id WHERE u.email = 'crew.a1@demo.lifeline.test' LIMIT 1`
      );
      const cmId = cmRes.rows[0]!.id;
      await db.query(`UPDATE crew_members SET status = 'OFF_DUTY' WHERE id = $1`, [cmId]);
      try {
        const idOffDuty = await getRelayVehicleCrewIdentity(db, 'AMB-A1', {
          crewMemberId: cmId,
        });
        expect(idOffDuty.crewConfigured).toBe(false);
        expect(idOffDuty.blockedReason).toContain('OFF_DUTY');
      } finally {
        await db.query(`UPDATE crew_members SET status = 'ACTIVE' WHERE id = $1`, [cmId]);
      }

      // Temporarily suspend user account -> must be blocked
      await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE email = 'crew.a1@demo.lifeline.test'`);
      try {
        const idSusp = await getRelayVehicleCrewIdentity(db, 'AMB-A1', {
          crewMemberId: cmId,
        });
        expect(idSusp.crewConfigured).toBe(false);
        expect(idSusp.blockedReason).toContain('SUSPENDED');
      } finally {
        await db.query(`UPDATE users SET status = 'ACTIVE' WHERE email = 'crew.a1@demo.lifeline.test'`);
      }
    });
  });

  describe('Patient & clinician synthetic vitals APIs and ownership guards', () => {
    it('lets seeded patients retrieve their own synthetic vitals and blocks cross-patient access', async () => {
      const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
      const meera = await loginAs(app, 'patient.meera@demo.lifeline.test');

      const kRes = await request(app)
        .get('/api/v1/vitals/me/latest')
        .set('Cookie', kiran.cookies);
      expect(kRes.status).toBe(200);
      expect(kRes.body.data.hasReadings).toBe(true);
      expect(kRes.body.data.sourceType).toBe('SIMULATED_DEMO');
      expect(kRes.body.data.metrics.heartRate.value).not.toBeNull();
      expect(kRes.body.data.metrics.heartRate.sparkline.length).toBeGreaterThan(0);

      const mRes = await request(app)
        .get('/api/v1/vitals/me/latest')
        .set('Cookie', meera.cookies);
      expect(mRes.status).toBe(200);
      expect(mRes.body.data.hasReadings).toBe(true);

      // Patient Meera cannot access Kiran's patient profile vitals
      const kiranProfileId = kRes.body.data.patientProfileId as string;
      const crossRes = await request(app)
        .get(`/api/v1/vitals/patients/${kiranProfileId}/latest`)
        .set('Cookie', meera.cookies);
      expect(crossRes.status).toBe(403);
    });

    it('lets authorized clinician read assigned mission vitals and blocks unrelated clinician', async () => {
      const sanjay = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
      const msnRes = await db.query<{ id: string }>(
        `SELECT id FROM care_missions WHERE mission_code = 'MSN-DEMO-002' LIMIT 1`
      );
      const missionId = msnRes.rows[0]!.id;

      const vitalsRes = await request(app)
        .get(`/api/v1/vitals/missions/${missionId}/latest`)
        .set('Cookie', sanjay.cookies);
      expect(vitalsRes.status).toBe(200);
      expect(vitalsRes.body.data.hasReadings).toBe(true);
      expect(vitalsRes.body.data.careMissionId).toBe(missionId);
      expect(vitalsRes.body.data.metrics.spo2.value).not.toBeNull();

      // Mission with zero readings returns a clean empty state rather than crashing
      const emptyMissionRes = await db.query<{ id: string; tenant_id: string }>(
        `SELECT id, tenant_id FROM care_missions WHERE patient_profile_id IS NOT NULL ORDER BY created_at ASC LIMIT 1`
      );
      const emptyTenant = emptyMissionRes.rows[0]!.tenant_id;
      const emptyPatientVitals = await getLatestPatientVitals(
        db,
        emptyTenant,
        '00000000-0000-4000-8000-000000009998'
      );
      expect(emptyPatientVitals.hasReadings).toBe(false);
      expect(emptyPatientVitals.sourceType).toBe('UNAVAILABLE');

      // Truly unrelated clinician (Oakridge only, zero relationship to MSN-DEMO-002) MUST get 403
      const oakUserId = '99999999-0000-4000-8000-000000000001';
      const oakOrgRes = await db.query<{ id: string }>(
        `SELECT organization_id AS id FROM hospitals WHERE facility_code = 'HOSP-OAK-06' LIMIT 1`
      );
      const clinRoleRes = await db.query<{ id: string }>(
        `SELECT id FROM roles WHERE code = 'CLINICIAN' LIMIT 1`
      );
      const sampleHashRes = await db.query<{ tenant_id: string; password_hash: string }>(
        `SELECT tenant_id, password_hash FROM users WHERE email = 'clinician.sanjay@demo.lifeline.test' LIMIT 1`
      );
      await db.query(
        `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo)
         VALUES ($1,$2,'clinician.oakridge.test@demo.lifeline.test','+91-00000-9991','Dr. Unrelated [TEST]',$3,'ACTIVE',TRUE)
         ON CONFLICT (email) DO NOTHING`,
        [oakUserId, sampleHashRes.rows[0]!.tenant_id, sampleHashRes.rows[0]!.password_hash]
      );
      await db.query(
        `INSERT INTO user_roles (user_id, role_id, organization_id, jurisdiction_codes)
         VALUES ($1,$2,$3,ARRAY['IN-DEMO-01'])
         ON CONFLICT DO NOTHING`,
        [oakUserId, clinRoleRes.rows[0]!.id, oakOrgRes.rows[0]!.id]
      );
      const unrelated = await loginAs(app, 'clinician.oakridge.test@demo.lifeline.test');
      const unauthRes = await request(app)
        .get(`/api/v1/vitals/missions/${missionId}/latest`)
        .set('Cookie', unrelated.cookies);
      expect(unauthRes.status).toBe(403);
      expect(unauthRes.body.error.code).toBe('FORBIDDEN_MISSION_VITALS');
    });
  });

  describe('Seed idempotency and partial-DB vitals repair', () => {
    it('does not duplicate vitals on repeat seeds, repairs missing demo vitals, and preserves user passwords & non-demo data', async () => {
      const beforeVitals = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM patient_vitals_observations`
      );
      expect(beforeVitals.rows[0]!.cnt).toBe(50); // 25 Kiran + 25 Meera

      // Record Kiran's password hash before re-running seed
      const beforePwd = await db.query<{ password_hash: string }>(
        `SELECT password_hash FROM users WHERE email = 'patient.kiran@demo.lifeline.test' LIMIT 1`
      );

      await runSeeds(db);
      const afterRepeat = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM patient_vitals_observations`
      );
      expect(afterRepeat.rows[0]!.cnt).toBe(50);

      // Simulate partially initialized DB (users exist, demo vitals missing)
      await db.query(`DELETE FROM patient_vitals_observations WHERE device_id IN ('SIM-DEMO-KIRAN-24H', 'SIM-DEMO-MEERA-24H')`);
      const afterWipe = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM patient_vitals_observations`
      );
      expect(afterWipe.rows[0]!.cnt).toBe(0);

      await seedAllDemoPatientVitals(db);
      const afterRepair = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM patient_vitals_observations`
      );
      expect(afterRepair.rows[0]!.cnt).toBe(50);

      // Password hash must remain untouched
      const afterPwd = await db.query<{ password_hash: string }>(
        `SELECT password_hash FROM users WHERE email = 'patient.kiran@demo.lifeline.test' LIMIT 1`
      );
      expect(afterPwd.rows[0]!.password_hash).toBe(beforePwd.rows[0]!.password_hash);
    });
  });
});
