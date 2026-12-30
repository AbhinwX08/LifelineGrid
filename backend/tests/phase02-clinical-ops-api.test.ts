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
import { evaluateCandidateEligibility } from '../src/modules/allocation/eligibility-engine.service.js';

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
  return { cookies: getCookies(res), csrf: String(res.body.data?.csrfToken ?? '') };
}

describe('Phase 02 — Clinical History, Vital Alerts, Clinician Scheduling, Equipment & Maintenance APIs', () => {
  const app = createApp();
  let db: DatabaseClient;
  let patient1ProfileId: string;
  let patient2ProfileId: string;
  let alertIdForPatient1: string;
  let hospitalCityId: string;
  let clinicianSanjayProfileId: string;
  let ambulance1Id: string;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);

    const p1 = await db.query<{ id: string }>(
      `SELECT id FROM patient_profiles WHERE tenant_id = $1 AND user_id = $2 LIMIT 1`,
      [SEED_IDS.tenantDemo, SEED_IDS.userPatient1]
    );
    patient1ProfileId = p1.rows[0]!.id;

    // Create a second patient profile inside the same tenant with no mission link to clinicianSanjay
    const u2 = await db.query<{ id: string }>(
      `INSERT INTO users (tenant_id, email, password_hash, display_name, status, is_demo)
       VALUES ($1, 'isolated.patient2@demo.lifeline.test', 'hash', 'Isolated Patient 2', 'ACTIVE', TRUE)
       RETURNING id`,
      [SEED_IDS.tenantDemo]
    );
    const p2 = await db.query<{ id: string }>(
      `INSERT INTO patient_profiles (tenant_id, user_id, patient_ref_code, display_name, preferred_language, is_demo)
       VALUES ($1, $2, 'PAT-ISO-002', 'Isolated Patient 2', 'en', TRUE)
       RETURNING id`,
      [SEED_IDS.tenantDemo, u2.rows[0]!.id]
    );
    patient2ProfileId = p2.rows[0]!.id;

    // Seed one observation + OPEN vital alert for patient1
    const obs = await db.query<{ id: string }>(
      `INSERT INTO patient_vitals_observations (
         tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code,
         tick_number, heart_rate_bpm, spo2_pct, quality_status, alert_flag, is_simulated, source_type
       ) VALUES ($1, $2, $3, 'TEST-DEV-1', 'manual', 1, 132, 91, 'VALID', TRUE, TRUE, 'SIMULATED_DEMO')
       RETURNING id::text`,
      [SEED_IDS.tenantDemo, patient1ProfileId, SEED_IDS.mission1]
    );
    const al = await db.query<{ id: string }>(
      `INSERT INTO patient_vital_alerts (
         tenant_id, patient_profile_id, observation_id, metric_type, severity,
         alert_message, alert_status, is_simulated
       ) VALUES ($1, $2, $3::bigint, 'heart_rate_bpm', 'WARNING', 'Elevated heart rate (simulated)', 'OPEN', TRUE)
       RETURNING id`,
      [SEED_IDS.tenantDemo, patient1ProfileId, obs.rows[0]!.id]
    );
    alertIdForPatient1 = al.rows[0]!.id;

    const h = await db.query<{ id: string }>(
      `SELECT id FROM hospitals WHERE tenant_id = $1 AND organization_id = $2 LIMIT 1`,
      [SEED_IDS.tenantDemo, SEED_IDS.orgHospNorthgate]
    );
    hospitalCityId = h.rows[0]!.id;

    const c = await db.query<{ id: string }>(
      `SELECT id FROM clinician_profiles WHERE tenant_id = $1 AND user_id = $2 LIMIT 1`,
      [SEED_IDS.tenantDemo, SEED_IDS.userClinician1]
    );
    clinicianSanjayProfileId = c.rows[0]!.id;

    // Ensure clinicianSanjay has an active affiliation at City Hospital for schedule/on-call tests
    await db.query(
      `INSERT INTO clinician_hospital_affiliations (
         tenant_id, clinician_profile_id, hospital_id, affiliation_type, status, source_type, is_demo, is_synthetic
       ) VALUES ($1, $2, $3, 'FULL_TIME', 'ACTIVE', 'SIMULATED_DEMO', TRUE, TRUE)
       ON CONFLICT DO NOTHING`,
      [SEED_IDS.tenantDemo, clinicianSanjayProfileId, hospitalCityId]
    );

    const a = await db.query<{ id: string }>(
      `SELECT id FROM ambulances WHERE tenant_id = $1 ORDER BY vehicle_code ASC LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    ambulance1Id = a.rows[0]!.id;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('Workstream A: enforces clinical history authorization, allergy conflict checks, audit & non-PII outbox events', async () => {
    // Unauthenticated rejected
    expect((await request(app).get('/api/v1/patients/me/clinical-summary')).status).toBe(401);

    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');

    // Dispatcher & Admin denied full clinical history
    expect(
      (await request(app).get(`/api/v1/patients/${patient1ProfileId}/clinical-history`).set('Cookie', disp.cookies)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/patients/${patient1ProfileId}/clinical-history`).set('Cookie', admin.cookies)).status
    ).toBe(403);

    // Patient A cannot read Patient B
    expect(
      (await request(app).get(`/api/v1/patients/${patient2ProfileId}/clinical-history`).set('Cookie', patient.cookies)).status
    ).toBe(403);

    // Clinician cannot read unrelated Patient B
    expect(
      (await request(app).get(`/api/v1/patients/${patient2ProfileId}/clinical-history`).set('Cookie', clinician.cookies)).status
    ).toBe(403);

    // Patient adds own ACTIVE allergy — provenance forced to PATIENT_REPORTED / UNCONFIRMED
    const createdAllergy = await request(app)
      .post('/api/v1/patients/me/clinical-history/allergies')
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({
        allergenName: 'Penicillin',
        allergyCategory: 'MEDICATION',
        severity: 'SEVERE',
        clinicalStatus: 'ACTIVE',
        verificationStatus: 'CONFIRMED', // Must be ignored/forced to UNCONFIRMED for patients
      });
    expect(createdAllergy.status).toBe(201);
    expect(createdAllergy.body.data.entry.source_type).toBe('PATIENT_REPORTED');
    expect(createdAllergy.body.data.entry.verification_status).toBe('UNCONFIRMED');

    // Attempting NO_KNOWN_ALLERGY while ACTIVE allergy exists -> 409 conflict
    const nkaConflict = await request(app)
      .post('/api/v1/patients/me/clinical-history/allergies')
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ allergenName: 'None', clinicalStatus: 'NO_KNOWN_ALLERGY' });
    expect(nkaConflict.status).toBe(409);

    // Ensure outbox event does NOT leak raw allergen name
    const outbox = await db.query<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM domain_outbox_events WHERE event_type = 'patient.status.changed' ORDER BY id DESC LIMIT 1`
    );
    expect(JSON.stringify(outbox.rows[0]?.payload ?? {})).not.toContain('Penicillin');

    // Summary reflects active allergy & honest social-history flag
    const sum = await request(app)
      .get('/api/v1/patients/me/clinical-summary')
      .set('Cookie', patient.cookies);
    expect(sum.status).toBe(200);
    expect(sum.body.data.noKnownAllergy).toBe(false);
    expect(sum.body.data.counts.activeAllergies).toBeGreaterThanOrEqual(1);
    expect(sum.body.data.socialHistoryAvailable).toBe(false);
  });

  it('Workstream B: enforces vital alert lifecycle, idempotent ack, immutable attribution & terminal-state guard', async () => {
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');

    // Patient can view own alerts
    const listRes = await request(app)
      .get('/api/v1/vitals/me/alerts')
      .set('Cookie', patient.cookies);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.alerts.some((a: { id: string }) => a.id === alertIdForPatient1)).toBe(true);

    // Patient CANNOT acknowledge own clinical alert
    const patAck = await request(app)
      .post(`/api/v1/vitals/alerts/${alertIdForPatient1}/acknowledge`)
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ note: 'self ack' });
    expect(patAck.status).toBe(403);

    // Link clinician to mission1 so care relationship is verified
    await db.query(
      `INSERT INTO mission_participants (care_mission_id, organization_id, user_id, participant_role, access_scope)
       VALUES ($1, $2, $3, 'CLINICIAN', 'CLINICAL_AUTHOR')
       ON CONFLICT DO NOTHING`,
      [SEED_IDS.mission1, SEED_IDS.orgHospCity, SEED_IDS.userClinician1]
    );

    // Clinician acknowledges alert
    const ack1 = await request(app)
      .post(`/api/v1/vitals/alerts/${alertIdForPatient1}/acknowledge`)
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({ note: 'Reviewed simulated alert' });
    expect(ack1.status).toBe(200);
    expect(ack1.body.data.deduplicated).toBe(false);
    expect(ack1.body.data.alert.alertStatus).toBe('ACKNOWLEDGED');

    // Duplicate acknowledge is idempotent
    const ack2 = await request(app)
      .post(`/api/v1/vitals/alerts/${alertIdForPatient1}/acknowledge`)
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({ note: 'duplicate' });
    expect(ack2.status).toBe(200);
    expect(ack2.body.data.deduplicated).toBe(true);

    // Clinician resolves alert
    const res1 = await request(app)
      .post(`/api/v1/vitals/alerts/${alertIdForPatient1}/resolve`)
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({ status: 'RESOLVED', note: 'Cleared after review' });
    expect(res1.status).toBe(200);
    expect(res1.body.data.alert.alertStatus).toBe('RESOLVED');

    // Re-acknowledging terminal alert returns 409
    const ackAfterResolve = await request(app)
      .post(`/api/v1/vitals/alerts/${alertIdForPatient1}/acknowledge`)
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({});
    expect(ackAfterResolve.status).toBe(409);
  });

  it('Workstream C: validates clinician schedules, leave conflicts, and hides private leave details from hospitals', async () => {
    const clinician = await loginAs(app, 'clinician.sanjay@demo.lifeline.test');
    const hospital = await loginAs(app, 'ed.northgate@demo.lifeline.test');

    // Invalid interval rejected (end <= start)
    const badSched = await request(app)
      .post('/api/v1/clinicians/me/schedules')
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({
        hospitalId: hospitalCityId,
        dutyStart: '2027-01-10T10:00:00Z',
        dutyEnd: '2027-01-10T08:00:00Z',
      });
    expect(badSched.status).toBe(400);

    // Valid duty schedule accepted
    const goodSched = await request(app)
      .post('/api/v1/clinicians/me/schedules')
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({
        hospitalId: hospitalCityId,
        dutyStart: '2027-01-10T08:00:00Z',
        dutyEnd: '2027-01-10T16:00:00Z',
        dutyType: 'EMERGENCY_SHIFT',
      });
    expect(goodSched.status).toBe(201);

    // Overlapping duty schedule rejected (409)
    const overlapSched = await request(app)
      .post('/api/v1/clinicians/me/schedules')
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({
        hospitalId: hospitalCityId,
        dutyStart: '2027-01-10T12:00:00Z',
        dutyEnd: '2027-01-10T18:00:00Z',
      });
    expect(overlapSched.status).toBe(409);

    // Private leave request created
    const leaveRes = await request(app)
      .post('/api/v1/clinicians/me/leave')
      .set('Cookie', clinician.cookies)
      .set('x-csrf-token', clinician.csrf)
      .send({
        leaveCategory: 'SICK',
        leaveStart: '2027-01-15T00:00:00Z',
        leaveEnd: '2027-01-16T00:00:00Z',
        notes: 'Private medical reason',
      });
    expect(leaveRes.status).toBe(201);

    // Hospital roster view NEVER leaks private leave_category or notes
    const rosterRes = await request(app)
      .get('/api/v1/hospitals/me/clinician-rosters')
      .set('Cookie', hospital.cookies);
    expect(rosterRes.status).toBe(200);
    expect(rosterRes.body.data.isLivePresenceVerified).toBe(false);
    expect(JSON.stringify(rosterRes.body.data)).not.toContain('Private medical reason');
    expect(JSON.stringify(rosterRes.body.data)).not.toContain('SICK');

    // Regression: all clinician self-intelligence read endpoints succeed against live schema
    for (const path of [
      '/api/v1/clinicians/me/specialties',
      '/api/v1/clinicians/me/credentials',
      '/api/v1/clinicians/me/affiliations',
      '/api/v1/clinicians/me/schedules',
      '/api/v1/clinicians/me/on-call',
      '/api/v1/clinicians/me/leave',
    ]) {
      const r = await request(app).get(path).set('Cookie', clinician.cookies);
      expect(r.status, path).toBe(200);
      expect(r.body.success, path).toBe(true);
    }
  });

  it('Workstream D: enforces hospital-scoped equipment CRUD, duplicate asset tag protection & honest disclaimers', async () => {
    const hospital = await loginAs(app, 'ed.northgate@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Dispatcher cannot access hospital-only equipment management
    expect(
      (await request(app).get('/api/v1/hospitals/me/equipment').set('Cookie', disp.cookies)).status
    ).toBe(403);

    const created = await request(app)
      .post('/api/v1/hospitals/me/equipment')
      .set('Cookie', hospital.cookies)
      .set('x-csrf-token', hospital.csrf)
      .send({
        equipmentCategory: 'MONITORING',
        equipmentName: 'Multiparameter Monitor',
        assetTag: 'CITY-MON-901',
        quantity: 2,
        operationalStatus: 'AVAILABLE',
        maintenanceStatus: 'CURRENT',
      });
    expect(created.status).toBe(201);
    const eqId = String(created.body.data.equipment.id);

    // Duplicate asset tag at same hospital -> 409
    const dup = await request(app)
      .post('/api/v1/hospitals/me/equipment')
      .set('Cookie', hospital.cookies)
      .set('x-csrf-token', hospital.csrf)
      .send({
        equipmentCategory: 'MONITORING',
        equipmentName: 'Multiparameter Monitor Copy',
        assetTag: 'CITY-MON-901',
      });
    expect(dup.status).toBe(409);

    // Status update succeeds and list filters properly
    const upd = await request(app)
      .patch(`/api/v1/hospitals/me/equipment/${eqId}`)
      .set('Cookie', hospital.cookies)
      .set('x-csrf-token', hospital.csrf)
      .send({ operationalStatus: 'UNDER_MAINTENANCE', maintenanceStatus: 'IN_PROGRESS' });
    expect(upd.status).toBe(200);

    const list = await request(app)
      .get('/api/v1/hospitals/me/equipment?operationalStatus=UNDER_MAINTENANCE')
      .set('Cookie', hospital.cookies);
    expect(list.status).toBe(200);
    expect(list.body.data.isRealTimeAvailabilityVerified).toBe(false);
    expect(list.body.data.equipment.some((e: { id: string }) => e.id === eqId)).toBe(true);
  });

  it('Workstream E: manages ambulance maintenance and enforces deterministic dispatch precedence rule', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Dispatcher cannot create maintenance records (403)
    const forb = await request(app)
      .post(`/api/v1/fleet-maintenance/ambulances/${ambulance1Id}`)
      .set('Cookie', disp.cookies)
      .set('x-csrf-token', disp.csrf)
      .send({ maintenanceType: 'PREVENTIVE', serviceDate: '2026-12-29' });
    expect(forb.status).toBe(403);

    // Admin records a non-synthetic IN_PROGRESS maintenance record
    const created = await request(app)
      .post(`/api/v1/fleet-maintenance/ambulances/${ambulance1Id}`)
      .set('Cookie', admin.cookies)
      .set('x-csrf-token', admin.csrf)
      .send({
        maintenanceType: 'SAFETY_INSPECTION',
        maintenanceStatus: 'IN_PROGRESS',
        serviceDate: '2026-12-29',
        notes: 'Brake pad replacement in bay 2',
      });
    expect(created.status).toBe(201);
    const recId = String(created.body.data.record.id);

    // Dispatcher sees restriction flag
    const hist = await request(app)
      .get(`/api/v1/fleet-maintenance/ambulances/${ambulance1Id}`)
      .set('Cookie', disp.cookies);
    expect(hist.status).toBe(200);
    expect(hist.body.data.dispatchRestriction.isRestrictedByMaintenance).toBe(true);

    // Eligibility engine Gate 6 blocks candidate when has_blocking_maintenance is true
    const blocked = evaluateCandidateEligibility(
      {
        ambulance_id: ambulance1Id,
        tenant_id: SEED_IDS.tenantDemo,
        vehicle_code: 'AMB-TEST',
        registration_reference: 'REG-1',
        operator_id: 'op-1',
        operator_name: 'Op 1',
        organization_id: 'org-1',
        operator_auth_status: 'AUTHORIZED',
        ambulance_type_code: 'ALS',
        tier_rank: 2,
        service_zone_id: 'zone-1',
        zone_code: 'Z1',
        zone_name: 'Zone 1',
        zone_jurisdiction_code: 'CHD',
        min_recommended_active_units: 1,
        cross_district_support_allowed: true,
        operational_status: 'AVAILABLE',
        readiness_state: 'VERIFIED_CURRENT',
        current_latitude: 30.73,
        current_longitude: 76.78,
        service_capabilities: ['CARDIAC_SUPPORT'],
        passport_status: 'VERIFIED_CURRENT',
        passport_expiry: new Date(Date.now() + 3600_000).toISOString(),
        passport_reason: null,
        has_active_assignment: false,
        has_blocking_maintenance: true,
        active_crew_count: 2,
        active_shift_status: 'ACTIVE',
        active_shift_checkin_status: 'ACKNOWLEDGED',
        active_shift_next_due: new Date(Date.now() + 3600_000).toISOString(),
        equipment_items: [],
      },
      {
        jurisdictionCode: 'CHD',
        serviceZoneId: 'zone-1',
        requiredMinTierRank: 1,
        requiredVehicleCategory: 'BLS',
        requiredCapabilities: [],
        requiredEquipmentCodes: [],
      }
    );
    expect(blocked.isEligible).toBe(false);
    expect(blocked.failedGateCodes).toContain('OPERATIONAL_STATE_AVAILABLE');

    // Completing maintenance lifts restriction
    const done = await request(app)
      .patch(`/api/v1/fleet-maintenance/ambulances/${ambulance1Id}/records/${recId}`)
      .set('Cookie', admin.cookies)
      .set('x-csrf-token', admin.csrf)
      .send({ maintenanceStatus: 'COMPLETED' });
    expect(done.status).toBe(200);

    const histAfter = await request(app)
      .get(`/api/v1/fleet-maintenance/ambulances/${ambulance1Id}`)
      .set('Cookie', disp.cookies);
    expect(histAfter.body.data.dispatchRestriction.isRestrictedByMaintenance).toBe(false);
  });
});
