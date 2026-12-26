import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { missionOutboxBus, type OutboxBroadcast } from '../src/modules/missions/mission.outbox.js';
import { MissionBroadcastSchema } from '../src/config/redis-pubsub.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

const OTHER_TENANT_ID = '99999999-9999-4999-8999-999999999001';
const OTHER_ORG_ID = '99999999-9999-4999-8999-999999999002';
const OTHER_USER_ID = '99999999-9999-4999-8999-999999999003';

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

describe('Pre-Prompt-07 retrospective audit regression tests', () => {
  const app = createApp();
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);

    // Seed a synthetic foreign tenant, org, and user for cross-tenant isolation checks
    await db.query(
      `INSERT INTO tenants (id, tenant_code, name, jurisdiction_code, is_demo)
       VALUES ($1, 'TENANT-FOREIGN-RETRO', 'Foreign Test Tenant', 'IN-FOREIGN-01', TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [OTHER_TENANT_ID]
    );
    await db.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status)
       VALUES ($1, $2, 'ORG-FOREIGN-RETRO', 'Foreign Test Hospital', 'HOSPITAL', 'IN-FOREIGN-01', 'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [OTHER_ORG_ID, OTHER_TENANT_ID]
    );
    await db.query(
      `INSERT INTO users (id, tenant_id, email, display_name, password_hash, status, is_demo)
       VALUES ($1, $2, 'foreign.user@demo.lifeline.test', 'Foreign User', 'scrypt$dummy$dummy', 'ACTIVE', TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [OTHER_USER_ID, OTHER_TENANT_ID]
    );
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('RETRO-01: blocks PATIENT from POST /trustnet/evidence and enforces tenant/org/resource ownership', async () => {
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // PATIENT is denied (403)
    const patientAttempt = await request(app)
      .post('/api/v1/trustnet/evidence')
      .set('Cookie', patient.cookies)
      .set('X-CSRF-Token', patient.csrf)
      .send({
        resourceId: SEED_IDS.ambC3,
        resourceKind: 'AMBULANCE',
        organizationId: SEED_IDS.orgOpMetro,
        evidenceTypeCode: 'EQUIPMENT_CHECKLIST',
        assertionSummary: 'Unauthorized patient claim on ambulance.',
      });
    expect(patientAttempt.status).toBe(403);

    // Cross-tenant organizationId is rejected (404)
    const foreignOrgAttempt = await request(app)
      .post('/api/v1/trustnet/evidence')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        resourceId: SEED_IDS.ambC3,
        resourceKind: 'AMBULANCE',
        organizationId: OTHER_ORG_ID,
        evidenceTypeCode: 'EQUIPMENT_CHECKLIST',
        assertionSummary: 'Cross-tenant org attempt.',
      });
    expect(foreignOrgAttempt.status).toBe(404);

    // Mismatched resource-to-organization ownership is rejected (403)
    const wrongOrgAttempt = await request(app)
      .post('/api/v1/trustnet/evidence')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        resourceId: SEED_IDS.ambC3,
        resourceKind: 'AMBULANCE',
        organizationId: SEED_IDS.orgHospRiverview,
        evidenceTypeCode: 'EQUIPMENT_CHECKLIST',
        assertionSummary: 'Ambulance does not belong to Riverview.',
      });
    expect(wrongOrgAttempt.status).toBe(403);

    // Unknown correctsEvidenceId is rejected (400)
    const badCorrection = await request(app)
      .post('/api/v1/trustnet/evidence')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        resourceId: SEED_IDS.ambC3,
        resourceKind: 'AMBULANCE',
        organizationId: SEED_IDS.orgOpMetro,
        evidenceTypeCode: 'EQUIPMENT_CHECKLIST',
        assertionSummary: 'Invalid correction link.',
        correctsEvidenceId: '00000000-0000-4000-8000-000000000099',
      });
    expect(badCorrection.status).toBe(400);

    // Valid same-tenant, matching org+resource submission succeeds as REPORTED (201)
    const validAttempt = await request(app)
      .post('/api/v1/trustnet/evidence')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        resourceId: SEED_IDS.ambC3,
        resourceKind: 'AMBULANCE',
        organizationId: SEED_IDS.orgOpMetro,
        evidenceTypeCode: 'EQUIPMENT_CHECKLIST',
        assertionSummary: 'Valid dispatcher-logged equipment check report.',
      });
    expect(validAttempt.status).toBe(201);
    expect(validAttempt.body.data.evidence.verification_state).toBe('REPORTED');
  });

  it('RETRO-02: rejects cross-tenant organizationId in POST /admin/users/invitations', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    const crossTenant = await request(app)
      .post('/api/v1/admin/users/invitations')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        email: 'invitee.cross@demo.lifeline.test',
        roleCode: 'HOSPITAL',
        organizationId: OTHER_ORG_ID,
      });
    expect(crossTenant.status).toBe(404);

    const sameTenant = await request(app)
      .post('/api/v1/admin/users/invitations')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        email: 'invitee.valid@demo.lifeline.test',
        roleCode: 'HOSPITAL',
        organizationId: SEED_IDS.orgHospRiverview,
      });
    expect(sameTenant.status).toBe(201);
    expect(sameTenant.body.data.invitation.status).toBe('PENDING');
  });

  it('RETRO-03: rejects cross-tenant organizationId and userId in POST /missions/:missionId/participants', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    const foreignOrg = await request(app)
      .post(`/api/v1/missions/${SEED_IDS.mission1}/participants`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        organizationId: OTHER_ORG_ID,
        participantRole: 'HOSPITAL',
        accessScope: 'REFERRAL_SCOPED',
      });
    expect(foreignOrg.status).toBe(404);

    const foreignUser = await request(app)
      .post(`/api/v1/missions/${SEED_IDS.mission1}/participants`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        organizationId: SEED_IDS.orgHospRiverview,
        userId: OTHER_USER_ID,
        participantRole: 'HOSPITAL',
        accessScope: 'REFERRAL_SCOPED',
      });
    expect(foreignUser.status).toBe(404);

    const validPart = await request(app)
      .post(`/api/v1/missions/${SEED_IDS.mission1}/participants`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        organizationId: SEED_IDS.orgHospNorthgate,
        participantRole: 'HOSPITAL',
        accessScope: 'REFERRAL_SCOPED',
      });
    expect(validPart.status).toBe(201);
  });

  it('RETRO-04: increments care_missions.current_version_number when accepting a recommendation', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');

    // Ensure AMB-M4 is verified & available for assignment
    const futureIso = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const nowIso = new Date().toISOString();
    await db.query(
      `UPDATE ambulances SET operational_status = 'AVAILABLE', readiness_state = 'VERIFIED_CURRENT', updated_at = $2 WHERE id = $1`,
      [SEED_IDS.ambM4, nowIso]
    );
    await db.query(
      `UPDATE trustnet_passports SET verification_status = 'VERIFIED_CURRENT', verification_timestamp = $2, expiry_timestamp = $3, next_check_timestamp = $3, updated_at = $2 WHERE resource_type = 'AMBULANCE' AND resource_id = $1`,
      [SEED_IDS.ambM4, nowIso, futureIso]
    );
    await db.query(
      `UPDATE crew_shift_records SET shift_status = 'ACTIVE', duty_status = 'ON_DUTY', checkin_status = 'ACKNOWLEDGED', last_checkin_at = $2, next_checkin_due = $3 WHERE id = $1`,
      [deterministicUuid('shift:CREW-M4'), nowIso, futureIso]
    );

    const mRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: {
          locationLabel: 'Version Check Gate [RETRO-04]',
          landmarkDescription: 'Near Central Park',
          latitude: 12.971,
          longitude: 77.594,
        },
      });
    expect(mRes.status).toBe(201);
    const missionId = mRes.body.data.mission.id as string;
    const initialVersion = Number(mRes.body.data.mission.current_version_number);
    expect(initialVersion).toBe(1);

    const evalRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/evaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] });
    expect(evalRes.status).toBe(201);
    const recId = evalRes.body.data.recommendation.recommendationId as string;

    const assignRes = await request(app)
      .post(`/api/v1/missions/${missionId}/recommendations/${recId}/override-coverage`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        ambulanceId: SEED_IDS.ambM4,
        overrideReason: 'Verifying optimistic lock version increment on assignment.',
      });
    expect(assignRes.status).toBe(201);

    const afterMission = await db.query<{ current_state: string; current_version_number: number }>(
      `SELECT current_state, current_version_number FROM care_missions WHERE id = $1`,
      [missionId]
    );
    expect(afterMission.rows[0]?.current_state).toBe('ASSIGNMENT_PENDING');
    expect(Number(afterMission.rows[0]?.current_version_number)).toBe(initialVersion + 1);

    // Stale transition using pre-assignment expectedVersion=1 MUST now return 409 CONCURRENT_MODIFICATION
    const staleTransition = await request(app)
      .post(`/api/v1/missions/${missionId}/transitions`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({
        nextState: 'AWAITING_DISPATCHER_DECISION',
        expectedVersion: initialVersion,
        reason: 'Stale client attempt after assignment.',
      });
    expect(staleTransition.status).toBe(409);
    expect(staleTransition.body.error.code).toBe('CONCURRENT_MODIFICATION');
  });

  it('LG-006 / RETRO-06: appendMissionEvent publishes schema-valid ISO string occurredAt for Redis Pub/Sub', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const captured: OutboxBroadcast[] = [];
    const unsub = missionOutboxBus.subscribe(SEED_IDS.mission1, (evt) => captured.push(evt));

    try {
      const res = await request(app)
        .post(`/api/v1/missions/${SEED_IDS.mission1}/events`)
        .set('Cookie', disp.cookies)
        .set('X-CSRF-Token', disp.csrf)
        .send({
          eventType: 'pubsub_iso_timestamp_check',
          reason: 'Verify TIMESTAMPTZ Date is normalized to ISO string.',
          visibilityScope: 'CARE_TEAM',
          payload: { check: true },
          isOfflineOrigin: false,
        });
      expect(res.status).toBe(201);
    } finally {
      unsub();
    }

    const evt = captured.find((e) => e.eventType === 'pubsub_iso_timestamp_check');
    expect(evt).toBeDefined();
    expect(typeof evt!.occurredAt).toBe('string');
    expect(MissionBroadcastSchema.safeParse(evt).success).toBe(true);
  });
});
