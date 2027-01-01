import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { seedDemoUrbanCapacity } from '../src/db/seed-demo-urban-capacity.js';
import { isEventAuthorizedForRecipient } from '../src/modules/events/domain-events.types.js';

describe('Phase 2 RELAY dynamic fleet, crew mapping, and strict vehicle isolation', () => {
  let db: DatabaseClient;
  const app = createApp();

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    await db.withTransaction((tx) => seedDemoUrbanCapacity(tx));
  }, 60_000);

  afterAll(async () => {
    await closeDatabasePool();
  });

  async function demoLoginAgent(email: string, expectedAmbulanceId?: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/demo-login').send({
      email,
      workspaceType: 'AMBULANCE',
      ...(expectedAmbulanceId ? { expectedAmbulanceId } : {}),
    });
    return { agent, res };
  }

  it('dynamically returns all 12 configured synthetic ambulances without patient PII or secrets', async () => {
    const res = await request(app).get('/api/v1/fleet/relay/vehicles');
    expect(res.status).toBe(200);
    expect(res.body.data.totalCount).toBe(12);

    const vehicles = res.body.data.vehicles as Array<Record<string, unknown>>;
    const codes = vehicles.map((v) => v['vehicleCode']);
    for (const expected of [
      'AMB-A1',
      'AMB-B2',
      'AMB-C3',
      'AMB-C4',
      'AMB-H1',
      'AMB-H2',
      'AMB-H3',
      'AMB-M4',
      'AMB-M5',
      'AMB-U1',
      'AMB-U2',
      'AMB-U3',
    ]) {
      expect(codes).toContain(expected);
    }

    const serialized = JSON.stringify(vehicles);
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('patient_profile');
    expect(serialized).not.toContain('Kiran Desai');
    expect(serialized).not.toContain('refreshToken');

    // Every vehicle returns dynamic crewCount matching crewOptions.length (no hardcoded counts!)
    for (const v of vehicles) {
      const opts = v['crewOptions'] as Array<Record<string, unknown>>;
      expect(Array.isArray(opts)).toBe(true);
      expect(v['crewCount']).toBe(opts.length);
      expect(opts.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('dynamically returns multiple crew options when an ambulance has >1 crew member and rejects mismatched crewMemberId', async () => {
    const m4Info = await db.query<{ crew_id: string; operator_id: string }>(
      `SELECT ac.id AS crew_id, a.operator_id
       FROM ambulances a
       JOIN ambulance_crews ac ON ac.ambulance_id = a.id AND ac.is_active = TRUE
       WHERE a.vehicle_code = 'AMB-M4' LIMIT 1`
    );
    const { crew_id, operator_id } = m4Info.rows[0]!;
    const extraUser = await db.query<{ id: string }>(
      `INSERT INTO users (tenant_id, email, display_name, password_hash, status, is_demo)
       SELECT tenant_id, 'crew.m4.second@demo.lifeline.test', 'Second M4 Paramedic [DEMO]',
              password_hash, 'ACTIVE', TRUE
       FROM users WHERE email = 'crew.m4@demo.lifeline.test' LIMIT 1
       RETURNING id`
    );
    const extraUserId = extraUser.rows[0]!.id;
    const extraMember = await db.query<{ id: string }>(
      `INSERT INTO crew_members (
         operator_id, crew_id, user_id, display_name, certification_role,
         credential_reference, status
       ) VALUES ($1, $2, $3, 'Second M4 Paramedic [DEMO]', 'PARAMEDIC', 'CRED-M4-2', 'ACTIVE')
       RETURNING id`,
      [operator_id, crew_id, extraUserId]
    );
    const extraMemberId = extraMember.rows[0]!.id;

    try {
      const fleetRes = await request(app).get('/api/v1/fleet/relay/vehicles');
      expect(fleetRes.status).toBe(200);
      const m4 = (fleetRes.body.data.vehicles as Array<Record<string, unknown>>).find(
        (v) => v['vehicleCode'] === 'AMB-M4'
      )!;
      expect(m4['crewCount']).toBe(2);
      const opts = m4['crewOptions'] as Array<Record<string, unknown>>;
      expect(opts.map((o) => o['email'])).toContain('crew.m4@demo.lifeline.test');
      expect(opts.map((o) => o['email'])).toContain('crew.m4.second@demo.lifeline.test');

      // Requesting AMB-U1 with AMB-M4's crewMemberId MUST be rejected with 403 CREW_AMBULANCE_MISMATCH.
      const mismatch = await request(app).get(
        `/api/v1/fleet/relay/vehicles/AMB-U1/crew-identity?crewMemberId=${extraMemberId}`
      );
      expect(mismatch.status).toBe(403);
      expect(mismatch.body.error.code).toBe('CREW_AMBULANCE_MISMATCH');
    } finally {
      await db.query(`DELETE FROM crew_members WHERE id = $1`, [extraMemberId]);
      await db.query(`DELETE FROM users WHERE id = $1`, [extraUserId]);
    }
  });

  it('returns authoritative crew identity mapping for each vehicle and reports missing mapping cleanly', async () => {
    const m4 = await request(app).get('/api/v1/fleet/relay/vehicles/AMB-M4/crew-identity');
    expect(m4.status).toBe(200);
    expect(m4.body.data.vehicleCode).toBe('AMB-M4');
    expect(m4.body.data.crewConfigured).toBe(true);
    expect(m4.body.data.crewDisplayEmail).toBe('crew.m4@demo.lifeline.test');

    const u1 = await request(app).get('/api/v1/fleet/relay/vehicles/AMB-U1/crew-identity');
    expect(u1.status).toBe(200);
    expect(u1.body.data.crewDisplayEmail).toBe('crew.u1@demo.lifeline.test');

    const c3 = await request(app).get('/api/v1/fleet/relay/vehicles/AMB-C3/crew-identity');
    expect(c3.status).toBe(200);
    expect(c3.body.data.crewDisplayEmail).toBe('crew.c3@demo.lifeline.test');

    const notFound = await request(app).get('/api/v1/fleet/relay/vehicles/AMB-NOPE/crew-identity');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('AMBULANCE_NOT_FOUND');

    // Verify missing crew mapping never falls back to another vehicle's account.
    const unmappedRes = await db.query<{ vehicle_code: string; id: string }>(
      `INSERT INTO ambulances (
         tenant_id, operator_id, ambulance_type_id, service_zone_id,
         vehicle_code, registration_reference, operational_status,
         readiness_state, location_source, is_demo
       )
       SELECT tenant_id, operator_id, ambulance_type_id, service_zone_id,
              'AMB-UNMAPPED-T', 'REG-UNMAPPED-T', 'AVAILABLE',
              readiness_state, location_source, TRUE
       FROM ambulances WHERE vehicle_code = 'AMB-M4' LIMIT 1
       RETURNING id, vehicle_code`
    );
    const unmappedCode = unmappedRes.rows[0]!.vehicle_code;
    try {
      const check = await request(app).get(
        `/api/v1/fleet/relay/vehicles/${unmappedCode}/crew-identity`
      );
      expect(check.status).toBe(200);
      expect(check.body.data.crewConfigured).toBe(false);
      expect(check.body.data.crewDisplayEmail).toBeNull();
      expect(String(check.body.data.blockedReason)).toContain('No active crew account');
    } finally {
      await db.query(`DELETE FROM ambulances WHERE vehicle_code = $1`, [unmappedCode]);
    }
  });

  it('rejects unauthenticated requests to vehicle-bound workspace endpoints', async () => {
    const res = await request(app).get('/api/v1/fleet/ambulances/AMB-M4/workspace');
    expect(res.status).toBe(401);
  });

  it('blocks expectedAmbulanceId mismatch during demo-login and enforces strict cross-vehicle 403 isolation', async () => {
    // Mismatched expectedAmbulanceId MUST be rejected before issuing session cookies.
    const mismatch = await demoLoginAgent('crew.m4@demo.lifeline.test', 'AMB-U1');
    expect(mismatch.res.status).toBe(403);
    expect(mismatch.res.body.error.code).toBe('VEHICLE_ACCESS_DENIED');

    // Valid login for AMB-M4 succeeds and redirects to /relay/ambulance/AMB-M4.
    const { agent: m4Agent, res: m4Login } = await demoLoginAgent(
      'crew.m4@demo.lifeline.test',
      'AMB-M4'
    );
    expect(m4Login.status).toBe(200);
    expect(m4Login.body.data.redirectTo).toBe('/relay/ambulance/AMB-M4');

    // Allowed: own vehicle workspace & maintenance
    const ownWs = await m4Agent.get('/api/v1/fleet/ambulances/AMB-M4/workspace');
    expect(ownWs.status).toBe(200);
    expect(ownWs.body.data.vehicle.vehicleCode).toBe('AMB-M4');
    expect(ownWs.body.data.crew.email).toBe('crew.m4@demo.lifeline.test');

    const ownMaint = await m4Agent.get('/api/v1/fleet/ambulances/AMB-M4/maintenance');
    expect(ownMaint.status).toBe(200);
    expect(ownMaint.body.data.vehicleCode).toBe('AMB-M4');

    // Blocked: URL parameter tampering to another vehicle (same EMS operator org!)
    for (const otherCode of ['AMB-U1', 'AMB-U2', 'AMB-U3', 'AMB-C3', 'AMB-A1']) {
      const denied = await m4Agent.get(`/api/v1/fleet/ambulances/${otherCode}/workspace`);
      expect(denied.status).toBe(403);
      expect(denied.body.error.code).toBe('VEHICLE_ACCESS_DENIED');

      const deniedMaint = await m4Agent.get(`/api/v1/fleet/ambulances/${otherCode}/maintenance`);
      expect(deniedMaint.status).toBe(403);
      expect(deniedMaint.body.error.code).toBe('VEHICLE_ACCESS_DENIED');
    }

    // Blocked: logout invalidates session
    const csrfToken = m4Login.body.data.csrfToken as string;
    const logoutRes = await m4Agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(logoutRes.status).toBe(200);

    const afterLogout = await m4Agent.get('/api/v1/fleet/ambulances/AMB-M4/workspace');
    expect(afterLogout.status).toBe(401);
  });

  it('prevents cross-vehicle MISSION SSE leakage even when two crews share the same EMS org', () => {
    const allowed = isEventAuthorizedForRecipient(
      {
        sequenceId: '10',
        eventId: 'ev-10',
        tenantId: 't-1',
        eventType: 'mission.status.changed',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: 'mission-c3',
        targetRole: null,
        targetOrgId: 'org-metro-ems',
        targetUserId: null,
        payload: {},
        isSimulated: true,
        occurredAt: new Date().toISOString(),
      },
      {
        tenantId: 't-1',
        userId: 'user-m4',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-metro-ems'],
        authorizedMissionIds: new Set(['mission-m4']),
      }
    );
    expect(allowed).toBe(false);

    const ownAllowed = isEventAuthorizedForRecipient(
      {
        sequenceId: '11',
        eventId: 'ev-11',
        tenantId: 't-1',
        eventType: 'mission.status.changed',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: 'mission-m4',
        targetRole: null,
        targetOrgId: 'org-metro-ems',
        targetUserId: null,
        payload: {},
        isSimulated: true,
        occurredAt: new Date().toISOString(),
      },
      {
        tenantId: 't-1',
        userId: 'user-m4',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-metro-ems'],
        authorizedMissionIds: new Set(['mission-m4']),
      }
    );
    expect(ownAllowed).toBe(true);
  });
});
