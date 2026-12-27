import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { DEFAULT_DEMO_SEED_PASSWORD } from '../src/db/demo-accounts.js';
import { runSeeds } from '../src/db/seed.js';
import {
  computeFreshness,
  METRIC_POLICIES,
  seedDemoPatientVitals24h,
} from '../src/modules/patients/patient-vitals.service.js';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

describe('Centralized Patient Vitals & Health Monitoring System', () => {
  const app = createApp();
  let db: DatabaseClient;
  let kiranPatientId = '';
  let kiranMissionId = '';

  async function loginAs(email: string) {
    const res = await request(app).post('/api/v1/auth/login').send({
      email,
      password: DEFAULT_DEMO_SEED_PASSWORD,
    });
    expect(res.status, `Login failed for ${email}`).toBe(200);
    return {
      cookies: getCookies(res),
      csrf: res.body.data.csrfToken as string,
    };
  }

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Database client unavailable for tests.');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    const seedRes = await seedDemoPatientVitals24h(db);
    expect(seedRes.seeded).toBe(true);
    expect(seedRes.count).toBe(25);
    kiranPatientId = seedRes.patientProfileId!;
    kiranMissionId = seedRes.careMissionId!;
    // Ensure clinician.sanjay is explicitly assigned as an authorized participant on kiranMissionId
    // in the minimal core PGlite test seed (already present in Tricity/expanded live seeds).
    const clinRes = await db.query<{ id: string; tenant_id: string }>(
      `SELECT id, tenant_id FROM users WHERE email = 'clinician.sanjay@demo.lifeline.test' LIMIT 1`
    );
    const clin = clinRes.rows[0];
    if (clin) {
      const orgRes = await db.query<{ organization_id: string }>(
        `SELECT organization_id FROM organization_memberships WHERE user_id = $1 LIMIT 1`,
        [clin.id]
      );
      await db.query(
        `INSERT INTO mission_participants (care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
         SELECT $1, $2, $3, 'CLINICIAN', 'CLINICAL_AUTHOR', CURRENT_TIMESTAMP
         WHERE NOT EXISTS (
           SELECT 1 FROM mission_participants WHERE care_mission_id = $1 AND user_id = $3
         )`,
        [kiranMissionId, orgRes.rows[0]?.organization_id ?? null, clin.id]
      );
    }
  }, 60_000);

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('rejects unauthenticated vitals requests with 401', async () => {
    const res = await request(app).get('/api/v1/vitals/me/latest');
    expect(res.status).toBe(401);
  });

  it('computes metric-specific freshness accurately (CURRENT / DELAYED / STALE / UNAVAILABLE)', () => {
    const now = Date.now();
    expect(computeFreshness(null, METRIC_POLICIES.heart_rate_bpm, now)).toBe('UNAVAILABLE');
    expect(computeFreshness(new Date(now - 60_000), METRIC_POLICIES.heart_rate_bpm, now)).toBe('CURRENT');
    expect(computeFreshness(new Date(now - 5 * 60_000), METRIC_POLICIES.heart_rate_bpm, now)).toBe('DELAYED');
    expect(computeFreshness(new Date(now - 30 * 60_000), METRIC_POLICIES.heart_rate_bpm, now)).toBe('STALE');
    // Temperature stays CURRENT longer than HR
    expect(computeFreshness(new Date(now - 10 * 60_000), METRIC_POLICIES.temperature_c, now)).toBe('CURRENT');
  });

  it('keeps 24h demo seed strictly idempotent with zero duplicate readings', async () => {
    const second = await seedDemoPatientVitals24h(db);
    expect(second.seeded).toBe(false);
    expect(second.count).toBe(25);
  });

  it('returns all 5 primary metrics and 24h history for the authenticated demo patient', async () => {
    const kiran = await loginAs('patient.kiran@demo.lifeline.test');
    const latest = await request(app).get('/api/v1/vitals/me/latest').set('Cookie', kiran.cookies);
    expect(latest.status).toBe(200);
    expect(latest.body.data.hasReadings).toBe(true);
    expect(latest.body.data.isSimulatedDemo).toBe(true);
    expect(latest.body.data.sourceType).toBe('SIMULATED_DEMO');
    expect(latest.body.data.metrics.heartRate.value).not.toBeNull();
    expect(latest.body.data.metrics.spo2.value).not.toBeNull();
    expect(latest.body.data.metrics.bloodPressure.value).not.toBeNull();
    expect(latest.body.data.metrics.bloodPressure.secondaryValue).not.toBeNull();
    expect(latest.body.data.metrics.temperature.value).not.toBeNull();
    expect(latest.body.data.metrics.respiratoryRate.value).not.toBeNull();

    const hist = await request(app)
      .get('/api/v1/vitals/me/history?range=24h')
      .set('Cookie', kiran.cookies);
    expect(hist.status).toBe(200);
    expect(hist.body.data.observations.length).toBeGreaterThanOrEqual(24);
  });

  it('blocks cross-patient access (patient.meera cannot read patient.kiran vitals)', async () => {
    const meera = await loginAs('patient.meera@demo.lifeline.test');
    const byPatient = await request(app)
      .get(`/api/v1/vitals/patients/${kiranPatientId}/latest`)
      .set('Cookie', meera.cookies);
    expect(byPatient.status).toBe(403);

    const byMission = await request(app)
      .get(`/api/v1/vitals/missions/${kiranMissionId}/latest`)
      .set('Cookie', meera.cookies);
    expect(byMission.status).toBe(403);
  });

  it('synchronizes identical persisted readings across care team, minimizes dispatcher, and restricts admin oversight', async () => {
    const kiran = await loginAs('patient.kiran@demo.lifeline.test');
    const crew = await loginAs('crew.c3@demo.lifeline.test');
    const clinician = await loginAs('clinician.sanjay@demo.lifeline.test');
    const dispatcher = await loginAs('dispatch.maya@demo.lifeline.test');
    const admin = await loginAs('admin@demo.lifeline.test');

    // Patient records a valid manual measurement
    const invalid = await request(app)
      .post('/api/v1/vitals/me/manual')
      .set('Cookie', kiran.cookies)
      .set('x-csrf-token', kiran.csrf)
      .send({ systolicMmhg: 80, diastolicMmhg: 90 });
    expect(invalid.status).toBe(400);

    const created = await request(app)
      .post('/api/v1/vitals/me/manual')
      .set('Cookie', kiran.cookies)
      .set('x-csrf-token', kiran.csrf)
      .send({
        heartRateBpm: 79,
        spo2Pct: 98,
        systolicMmhg: 118,
        diastolicMmhg: 76,
        temperatureC: 36.7,
        respiratoryRate: 15,
      });
    expect(created.status).toBe(201);
    expect(created.body.data.observation.source_type).toBe('MANUAL_ENTRY');

    // Authorized Patient, Crew, and Clinician all read the EXACT same persisted HR = 79
    const [pRes, cRes, clRes] = await Promise.all([
      request(app).get('/api/v1/vitals/me/latest').set('Cookie', kiran.cookies),
      request(app).get(`/api/v1/vitals/missions/${kiranMissionId}/latest`).set('Cookie', crew.cookies),
      request(app).get(`/api/v1/vitals/missions/${kiranMissionId}/latest`).set('Cookie', clinician.cookies),
    ]);
    expect(pRes.status, JSON.stringify(pRes.body)).toBe(200);
    expect(cRes.status, JSON.stringify(cRes.body)).toBe(200);
    expect(clRes.status, `${kiranMissionId}: ${JSON.stringify(clRes.body)}`).toBe(200);
    expect(pRes.body.data.metrics.heartRate.value).toBe(79);
    expect(cRes.body.data.metrics.heartRate.value).toBe(79);
    expect(clRes.body.data.metrics.heartRate.value).toBe(79);
    expect(pRes.body.data.sourceType).toBe('MANUAL_ENTRY');

    // Dispatcher receives minimized coordination view ONLY (no raw metrics)
    const dRes = await request(app)
      .get(`/api/v1/vitals/missions/${kiranMissionId}/latest`)
      .set('Cookie', dispatcher.cookies);
    expect(dRes.status).toBe(200);
    expect(dRes.body.data.minimizedForRole).toBe('DISPATCHER');
    expect(dRes.body.data.metrics).toBeUndefined();

    // Dispatcher denied full history
    const dHist = await request(app)
      .get(`/api/v1/vitals/missions/${kiranMissionId}/history`)
      .set('Cookie', dispatcher.cookies);
    expect(dHist.status).toBe(403);

    // Admin sees aggregate oversight ONLY, denied raw patient history
    const aOversight = await request(app)
      .get('/api/v1/vitals/sources/oversight')
      .set('Cookie', admin.cookies);
    expect(aOversight.status).toBe(200);
    expect(aOversight.body.data.totalObservations).toBeGreaterThanOrEqual(26);

    const aRaw = await request(app)
      .get(`/api/v1/vitals/patients/${kiranPatientId}/latest`)
      .set('Cookie', admin.cookies);
    expect(aRaw.status).toBe(403);
  });
});
