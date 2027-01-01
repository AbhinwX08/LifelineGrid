import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';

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

describe('Phase 1 Remediation: Authenticated patient intake, hospital admissions, admin case timeline & CSV safety', () => {
  const app = createApp();
  let db: DatabaseClient;
  let createdMissionId = '';
  let createdMissionCode = '';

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

  it('creates an account-linked mission for authenticated PATIENT and forces source=PATIENT_PORTAL', async () => {
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const meera = await loginAs(app, 'patient.meera@demo.lifeline.test');
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    const createRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', kiran.cookies)
      .set('X-CSRF-Token', kiran.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        // Attempt to spoof intake source; backend must force PATIENT_PORTAL for PATIENT role
        source: 'CALL_CENTER',
        location: {
          locationLabel: 'Sector 17 Plaza Test Gate',
          landmarkDescription: 'Near Central Fountain',
          locationConfidence: 'LOW',
          locationSource: 'LANDMARK_ONLY',
          isRuralArea: false,
        },
        operationalNotes: 'Phase 1 authenticated intake regression check',
        idempotencyKey: 'p1-auth-intake-kiran-001',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.mission.source).toBe('PATIENT_PORTAL');
    expect(createRes.body.data.mission.created_by_user_id).toBe(kiran.userId);
    expect(createRes.body.data.mission.patient_profile_id).toBeTruthy();
    expect(createRes.body.data.publicStatusToken).toBeTruthy();

    createdMissionId = createRes.body.data.mission.id;
    createdMissionCode = createRes.body.data.mission.mission_code;

    // Visible in Kiran's patient board immediately
    const kiranBoard = await request(app)
      .get('/api/v1/missions/operations/board')
      .set('Cookie', kiran.cookies);
    expect(kiranBoard.status).toBe(200);
    expect(
      (kiranBoard.body.data.missions as Array<{ missionCode: string }>).some(
        (m) => m.missionCode === createdMissionCode
      )
    ).toBe(true);

    // Visible in Dispatcher queue immediately
    const dispList = await request(app)
      .get('/api/v1/missions?limit=30')
      .set('Cookie', dispatcher.cookies);
    expect(dispList.status).toBe(200);
    expect(
      (dispList.body.data.missions as Array<{ mission_code: string }>).some(
        (m) => m.mission_code === createdMissionCode
      )
    ).toBe(true);

    // NOT visible to another patient (RBAC isolation)
    const meeraBoard = await request(app)
      .get('/api/v1/missions/operations/board')
      .set('Cookie', meera.cookies);
    expect(meeraBoard.status).toBe(200);
    expect(
      (meeraBoard.body.data.missions as Array<{ missionCode: string }>).some(
        (m) => m.missionCode === createdMissionCode
      )
    ).toBe(false);
  });

  it('preserves anonymous public intake with null actorUserId', async () => {
    const res = await request(app)
      .post('/api/v1/public/intake')
      .send({
        categoryCode: 'INJURY',
        location: {
          locationLabel: 'Public Bus Stand Road',
          landmarkDescription: 'Opposite Pharmacy',
          locationConfidence: 'LOW',
          locationSource: 'LANDMARK_ONLY',
          isRuralArea: true,
        },
        idempotencyKey: 'p1-public-intake-anon-001',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.missionCode).toMatch(/^CM-/);
    expect(res.body.data.publicStatusToken).toBeTruthy();

    const dbRow = await db.query<{ created_by_user_id: string | null; patient_profile_id: string | null }>(
      `SELECT created_by_user_id, patient_profile_id FROM care_missions WHERE mission_code = $1`,
      [res.body.data.missionCode]
    );
    expect(dbRow.rows[0]?.created_by_user_id).toBeNull();
    expect(dbRow.rows[0]?.patient_profile_id).toBeNull();
  });

  it('supports mission-linked bed reservation -> ADMIT -> DISCHARGE and exposes mission_code', async () => {
    const hosp = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const overview = await request(app)
      .get('/api/v1/hospitals/me/overview')
      .set('Cookie', hosp.cookies);
    expect(overview.status).toBe(200);
    const deptId = overview.body.data.departments[0]?.department_id as string;
    expect(deptId).toBeTruthy();

    const cfg = await request(app)
      .post('/api/v1/hospitals/me/beds/configure')
      .set('Cookie', hosp.cookies)
      .set('X-CSRF-Token', hosp.csrf)
      .send({ departmentId: deptId, bedCategory: 'ED', totalBeds: 6 });
    expect(cfg.status).toBe(200);

    const resv = await request(app)
      .post('/api/v1/hospitals/me/beds/reservations')
      .set('Cookie', hosp.cookies)
      .set('X-CSRF-Token', hosp.csrf)
      .send({
        departmentId: deptId,
        bedCategory: 'ED',
        careMissionId: createdMissionId,
        ttlMinutes: 60,
        idempotencyKey: 'p1-bed-hold-001',
      });
    expect(resv.status).toBe(201);
    const reservationId = resv.body.data.reservation.id as string;

    const summary = await request(app)
      .get('/api/v1/hospitals/me/beds')
      .set('Cookie', hosp.cookies);
    expect(summary.status).toBe(200);
    const found = (summary.body.data.activeReservations as Array<{ id: string; mission_code: string | null }>)
      .find((r) => r.id === reservationId);
    expect(found?.mission_code).toBe(createdMissionCode);

    const admit = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${reservationId}/transition`)
      .set('Cookie', hosp.cookies)
      .set('X-CSRF-Token', hosp.csrf)
      .send({ action: 'ADMIT', reason: 'Phase 1 admission persistence check' });
    expect(admit.status).toBe(200);
    expect(admit.body.data.reservation.status).toBe('ADMITTED');

    const discharge = await request(app)
      .post(`/api/v1/hospitals/me/beds/reservations/${reservationId}/transition`)
      .set('Cookie', hosp.cookies)
      .set('X-CSRF-Token', hosp.csrf)
      .send({ action: 'DISCHARGE', reason: 'Phase 1 discharge persistence check' });
    expect(discharge.status).toBe(200);
    expect(discharge.body.data.reservation.status).toBe('DISCHARGED');
  });

  it('serves unified data-minimized admin case timeline by missionCode and UUID, enforcing RBAC', async () => {
    const kiran = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    // Non-admin rejected
    const forbidden = await request(app)
      .get(`/api/v1/admin/missions/${encodeURIComponent(createdMissionCode)}/case-timeline`)
      .set('Cookie', kiran.cookies);
    expect(forbidden.status).toBe(403);

    // Lookup by mission code
    const byCode = await request(app)
      .get(`/api/v1/admin/missions/${encodeURIComponent(createdMissionCode)}/case-timeline`)
      .set('Cookie', admin.cookies);
    expect(byCode.status).toBe(200);
    expect(byCode.body.data.mission.id).toBe(createdMissionId);
    expect(byCode.body.data.mission.patientAccountLinked).toBe(true);
    expect(byCode.body.data.mission.patientRefCode).toBe('PAT-DEMO-001');
    expect(byCode.body.data.admissions.length).toBeGreaterThanOrEqual(1);
    expect(byCode.body.data.admissions[0].status).toBe('DISCHARGED');
    expect(byCode.body.data.clinicalOversight.contentRedacted).toBe(true);
    expect(byCode.body.data.timeline.length).toBeGreaterThanOrEqual(1);
    // Data minimization: no patient display name leaked
    expect(JSON.stringify(byCode.body.data)).not.toContain('Kiran Desai');

    // Lookup by UUID matches
    const byId = await request(app)
      .get(`/api/v1/admin/missions/${createdMissionId}/case-timeline`)
      .set('Cookie', admin.cookies);
    expect(byId.status).toBe(200);
    expect(byId.body.data.mission.missionCode).toBe(createdMissionCode);
  });

  it('neutralizes CSV formula injection characters in redacted audit export', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    await db.query(
      `INSERT INTO audit_events (tenant_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
       SELECT id, 'ADMIN', 'FORMULA_TEST_ACTION', 'audit_events', 'test-formula', '=CMD|'' /C calc''!A0', 'TEST_SUITE', CURRENT_TIMESTAMP
       FROM tenants LIMIT 1`
    );

    const res = await request(app)
      .get('/api/v1/admin/audit/export?action=FORMULA_TEST_ACTION')
      .set('Cookie', admin.cookies);
    expect(res.status).toBe(200);
    expect(res.text).toContain(`"'=CMD`);
  });
});
