import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createInMemoryPGliteClient, type DatabaseClient } from '../src/config/database.js';
import { resetDevelopmentSchema, runMigrations } from '../src/db/migrations.js';
import {
  getAdminOperationsOverview,
  getClinicianReferralWorkspace,
  getCrewActiveAssignments,
  getDispatcherMissionQueue,
  getHospitalIncomingReferrals,
  getPatientMissionOverview,
} from '../src/db/repositories/dashboard-read-models.js';
import { runSeeds } from '../src/db/seed.js';
import { addMinutes, deterministicUuid, SEED_IDS, SIM_CLOCK } from '../src/db/seed-ids.js';
import { evaluateEvidenceFreshness } from '../src/db/trustnet-evaluator.js';

describe('Lifeline Grid real PostgreSQL database suite (PGlite WASM)', () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    db = createInMemoryPGliteClient();
    const mig = await runMigrations(db);
    expect(mig.applied.length).toBeGreaterThanOrEqual(4);
    await runSeeds(db);
  });

  afterAll(async () => {
    await db.close();
  });

  // -------------------------------------------------------------------------
  // 1. Schema & Seed Inventory Tests
  // -------------------------------------------------------------------------
  it('creates the full interconnected multi-domain relational schema (90+ tables)', async () => {
    const result = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    expect(Number(result.rows[0]?.cnt)).toBeGreaterThanOrEqual(90);
  });

  it('loads reproducible seed counts and stays idempotent on repeated execution', async () => {
    await runSeeds(db); // Second run must not duplicate any rows

    const counts = await db.query<{
      orgs: string;
      ambulances: string;
      hospitals: string;
      zones: string;
      evidence: string;
      missions: string;
      roles: string;
    }>(`
      SELECT
        (SELECT COUNT(*)::text FROM organizations) AS orgs,
        (SELECT COUNT(*)::text FROM ambulances) AS ambulances,
        (SELECT COUNT(*)::text FROM hospitals) AS hospitals,
        (SELECT COUNT(*)::text FROM ambulance_service_zones) AS zones,
        (SELECT COUNT(*)::text FROM resource_evidence) AS evidence,
        (SELECT COUNT(*)::text FROM care_missions) AS missions,
        (SELECT COUNT(*)::text FROM roles) AS roles
    `);
    const row = counts.rows[0];
    expect(Number(row?.orgs)).toBe(10);
    expect(Number(row?.ambulances)).toBe(9);
    expect(Number(row?.hospitals)).toBe(6);
    expect(Number(row?.zones)).toBe(3);
    expect(Number(row?.evidence)).toBeGreaterThanOrEqual(15);
    expect(Number(row?.missions)).toBe(5);
    expect(Number(row?.roles)).toBe(6);
  });

  // -------------------------------------------------------------------------
  // 2. Scenario Verification Tests (Scenarios 1–5)
  // -------------------------------------------------------------------------
  it('Scenario 1: nearest ambulance excluded, stale flagged, human selects eligible unit with Coverage Guard', async () => {
    const candidates = await db.query<{
      vehicle_code: string;
      is_eligible: boolean;
      rank_position: number | null;
      readiness_freshness_state: string;
    }>(
      `SELECT a.vehicle_code, rc.is_eligible, rc.rank_position, rc.readiness_freshness_state
       FROM recommendation_candidates rc
       JOIN ambulances a ON a.id = rc.ambulance_id
       JOIN ambulance_recommendations ar ON ar.id = rc.recommendation_id
       WHERE ar.care_mission_id = $1
       ORDER BY a.vehicle_code ASC`,
      [SEED_IDS.mission1]
    );
    expect(candidates.rows).toEqual([
      { vehicle_code: 'AMB-A1', is_eligible: false, rank_position: null, readiness_freshness_state: 'SUSPENDED_OUT_OF_SERVICE' },
      { vehicle_code: 'AMB-B2', is_eligible: false, rank_position: null, readiness_freshness_state: 'STALE' },
      { vehicle_code: 'AMB-C3', is_eligible: true, rank_position: 1, readiness_freshness_state: 'VERIFIED_CURRENT' },
    ]);

    const cov = await db.query<{ severity: string; available_units_after: number }>(
      `SELECT ci.severity, ci.available_units_after
       FROM coverage_impact_records ci
       JOIN ambulance_recommendations ar ON ar.id = ci.recommendation_id
       WHERE ar.care_mission_id = $1`,
      [SEED_IDS.mission1]
    );
    expect(cov.rows[0]?.severity).toBe('WARNING');
    expect(cov.rows[0]?.available_units_after).toBe(1);
  });

  it('Scenario 2: preserves declined hospital, accepted v2 referral, 2-leg routes, and handover under one mission', async () => {
    const referrals = await db.query<{
      attempt_sequence: number;
      status: string;
      decision: string;
      decline_reason_code: string | null;
      acknowledged_version_number: number;
      token_hash: string;
      facility_code: string;
    }>(
      `SELECT rr.attempt_sequence, rr.status, rd.decision, rd.decline_reason_code,
              rd.acknowledged_version_number, rt.token_hash, h.facility_code
       FROM referral_requests rr
       JOIN referral_decisions rd ON rd.referral_request_id = rr.id
       JOIN referral_tokens rt ON rt.id = rd.referral_token_id
       JOIN hospitals h ON h.id = rd.hospital_id
       WHERE rr.care_mission_id = $1
       ORDER BY rr.attempt_sequence ASC`,
      [SEED_IDS.mission2]
    );
    expect(referrals.rows).toHaveLength(2);
    expect(referrals.rows[0]).toMatchObject({
      attempt_sequence: 1,
      status: 'DECLINED',
      decision: 'DECLINED',
      decline_reason_code: 'NO_CRITICAL_CARE_BED',
      acknowledged_version_number: 1,
      facility_code: 'HOSP-NORTH-02',
    });
    expect(referrals.rows[1]).toMatchObject({
      attempt_sequence: 2,
      status: 'HANDOVER_ACKNOWLEDGED',
      decision: 'ACCEPTED',
      decline_reason_code: null,
      acknowledged_version_number: 2,
      facility_code: 'HOSP-RIVER-03',
    });
    // Token stored as 64-char SHA-256 hex digest, never plaintext
    expect(referrals.rows[0]?.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(referrals.rows[1]?.token_hash).toMatch(/^[a-f0-9]{64}$/);

    // Verify both route legs exist across versions
    const legs = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM route_legs rl
       JOIN route_versions rv ON rv.id = rl.route_version_id
       JOIN route_plans rp ON rp.id = rv.route_plan_id
       WHERE rp.care_mission_id = $1`,
      [SEED_IDS.mission2]
    );
    expect(Number(legs.rows[0]?.cnt)).toBe(4); // 2 versions x 2 legs
  });

  it('Scenario 3: rural landmark-only location & deduplicated offline sync events', async () => {
    const loc = await db.query<{
      latitude: number | null;
      longitude: number | null;
      location_confidence: string;
      location_source: string;
      landmark_description: string;
    }>(
      `SELECT loc.latitude, loc.longitude, loc.location_confidence, loc.location_source, loc.landmark_description
       FROM care_missions cm
       JOIN incident_location_records loc ON loc.id = cm.location_record_id
       WHERE cm.id = $1`,
      [SEED_IDS.mission3]
    );
    expect(loc.rows[0]?.latitude).toBeNull();
    expect(loc.rows[0]?.location_confidence).toBe('NONE');
    expect(loc.rows[0]?.location_source).toBe('LANDMARK_ONLY');
    expect(loc.rows[0]?.landmark_description).toContain('Banyan Water Tank');

    const syncEvents = await db.query<{ sync_state: string }>(
      `SELECT sync_state FROM offline_sync_events WHERE care_mission_id = $1 ORDER BY client_event_id ASC`,
      [SEED_IDS.mission3]
    );
    expect(syncEvents.rows.map((r) => r.sync_state)).toEqual(['APPLIED', 'DEDUPLICATED']);
  });

  it('Scenario 4 & 5: no-eligible-resource escalation & non-automated decline pattern review flag', async () => {
    const s4 = await db.query<{
      current_state: string;
      has_no_eligible_resource: boolean;
      escalation_required: boolean;
    }>(
      `SELECT cm.current_state, ar.has_no_eligible_resource, ar.escalation_required
       FROM care_missions cm
       JOIN ambulance_recommendations ar ON ar.care_mission_id = cm.id
       WHERE cm.id = $1`,
      [SEED_IDS.mission4]
    );
    expect(s4.rows[0]).toEqual({
      current_state: 'ESCALATED_NO_ELIGIBLE_RESOURCE',
      has_no_eligible_resource: true,
      escalation_required: true,
    });

    const s5 = await db.query<{
      decline_count: number;
      admin_review_state: string;
      auto_suspend_allowed: boolean;
    }>(
      `SELECT r.decline_count, r.admin_review_state, t.auto_suspend_allowed
       FROM provider_decline_reviews r
       JOIN provider_decline_policy_thresholds t ON t.id = r.threshold_id
       WHERE r.operator_id = $1`,
      [SEED_IDS.opHorizon]
    );
    expect(s5.rows[0]).toEqual({
      decline_count: 4,
      admin_review_state: 'FLAGGED_FOR_REVIEW',
      auto_suspend_allowed: false,
    });
  });

  // -------------------------------------------------------------------------
  // 3. Database Integrity, Constraints & Append-Only Triggers
  // -------------------------------------------------------------------------
  it('enforces partial unique indexes, mandatory decline reasons, and append-only triggers', async () => {
    // 3a. Duplicate active assignment on MSN-DEMO-001 must fail
    await expect(
      db.query(
        `INSERT INTO ambulance_assignments (care_mission_id, ambulance_id, decided_by_user_id, assignment_status)
         VALUES ($1, $2, $3, 'OFFERED')`,
        [SEED_IDS.mission1, SEED_IDS.ambM4, SEED_IDS.userDispatcher]
      )
    ).rejects.toThrow();

    // 3b. Assignment decline without reason_code must fail
    await expect(
      db.query(
        `INSERT INTO ambulance_assignments (care_mission_id, ambulance_id, decided_by_user_id, assignment_status)
         VALUES ($1, $2, $3, 'DECLINED')`,
        [SEED_IDS.mission4, SEED_IDS.ambM4, SEED_IDS.userDispatcher]
      )
    ).rejects.toThrow();

    // 3c. Override without override_reason must fail
    await expect(
      db.query(
        `INSERT INTO ambulance_assignments (care_mission_id, ambulance_id, decided_by_user_id, assignment_status, is_override)
         VALUES ($1, $2, $3, 'OFFERED', TRUE)`,
        [SEED_IDS.mission4, SEED_IDS.ambM4, SEED_IDS.userDispatcher]
      )
    ).rejects.toThrow();

    // 3d. Duplicate idempotency key in same tenant must fail
    await expect(
      db.query(
        `INSERT INTO event_idempotency_records (tenant_id, idempotency_key, event_scope)
         VALUES ($1, 'idem-rural-pickup-001', 'MISSION_EVENT')`,
        [SEED_IDS.tenantDemo]
      )
    ).rejects.toThrow();

    // 3e. mission_events and audit_events are strictly append-only
    await expect(
      db.query(`UPDATE mission_events SET event_type = 'TAMPERED' WHERE care_mission_id = $1`, [
        SEED_IDS.mission1,
      ])
    ).rejects.toThrow(/append-only/i);

    await expect(
      db.query(`DELETE FROM audit_events WHERE tenant_id = $1`, [SEED_IDS.tenantDemo])
    ).rejects.toThrow(/append-only/i);

    // 3f. Hospital capacity cannot exceed total_beds
    await expect(
      db.query(
        `INSERT INTO facility_capacity_records (hospital_id, department_id, total_beds, available_beds, capacity_status, verification_state, source, observed_at, expires_at)
         VALUES ($1, $2, 10, 15, 'OPEN', 'REPORTED', 'TEST', $3, $4)`,
        [SEED_IDS.hospCity, deterministicUuid('dept:HOSP-CITY-01:ED'), SIM_CLOCK, SIM_CLOCK]
      )
    ).rejects.toThrow();
  });

  // -------------------------------------------------------------------------
  // 4. TRUSTNET Freshness Policy Evaluator Tests
  // -------------------------------------------------------------------------
  it('evaluates TRUSTNET freshness states dynamically against policy thresholds', () => {
    const now = new Date(SIM_CLOCK);

    // 4a. Currently verified record (20m old, 40m remaining)
    expect(
      evaluateEvidenceFreshness(
        {
          storedState: 'VERIFIED_CURRENT',
          verifiedAt: addMinutes(SIM_CLOCK, -20),
          expiresAt: addMinutes(SIM_CLOCK, 40),
          maxVerifiedAgeMinutes: 60,
          staleAfterMinutes: 90,
          hardBlockIfExpired: true,
        },
        now
      )
    ).toMatchObject({ effectiveState: 'VERIFIED_CURRENT', isCurrent: true, blocksEligibility: false });

    // 4b. Record approaching expiration (55m old, 5m remaining) stays valid until expiry
    expect(
      evaluateEvidenceFreshness(
        {
          storedState: 'VERIFIED_CURRENT',
          verifiedAt: addMinutes(SIM_CLOCK, -55),
          expiresAt: addMinutes(SIM_CLOCK, 5),
          maxVerifiedAgeMinutes: 60,
          staleAfterMinutes: 90,
          hardBlockIfExpired: true,
        },
        now
      )
    ).toMatchObject({ effectiveState: 'VERIFIED_CURRENT', isCurrent: true, blocksEligibility: false });

    // 4c. Expired record (180m old, expired 120m ago)
    expect(
      evaluateEvidenceFreshness(
        {
          storedState: 'VERIFIED_CURRENT',
          verifiedAt: addMinutes(SIM_CLOCK, -180),
          expiresAt: addMinutes(SIM_CLOCK, -120),
          maxVerifiedAgeMinutes: 60,
          staleAfterMinutes: 90,
          hardBlockIfExpired: true,
        },
        now
      )
    ).toMatchObject({ effectiveState: 'STALE', isCurrent: false, blocksEligibility: true });

    // 4d. Stale record exceeding maxVerifiedAgeMinutes even without explicit expiresAt
    expect(
      evaluateEvidenceFreshness(
        {
          storedState: 'VERIFIED_CURRENT',
          verifiedAt: addMinutes(SIM_CLOCK, -61),
          expiresAt: null,
          maxVerifiedAgeMinutes: 60,
          staleAfterMinutes: 90,
          hardBlockIfExpired: true,
        },
        now
      )
    ).toMatchObject({ effectiveState: 'STALE', isCurrent: false, blocksEligibility: true });

    // 4e. Dynamic evaluation as the reference clock advances across policy boundary
    const dynamicRecord = {
      storedState: 'VERIFIED_CURRENT' as const,
      verifiedAt: SIM_CLOCK,
      expiresAt: addMinutes(SIM_CLOCK, 60),
      maxVerifiedAgeMinutes: 60,
      staleAfterMinutes: 90,
      hardBlockIfExpired: true,
    };
    expect(evaluateEvidenceFreshness(dynamicRecord, new Date(addMinutes(SIM_CLOCK, 30))).effectiveState).toBe(
      'VERIFIED_CURRENT'
    );
    expect(evaluateEvidenceFreshness(dynamicRecord, new Date(addMinutes(SIM_CLOCK, 59))).effectiveState).toBe(
      'VERIFIED_CURRENT'
    );
    expect(evaluateEvidenceFreshness(dynamicRecord, new Date(addMinutes(SIM_CLOCK, 61)))).toMatchObject({
      effectiveState: 'STALE',
      isCurrent: false,
      blocksEligibility: true,
    });

    // 4f. Self-reported assertion remains REPORTED (never auto-promoted to VERIFIED_CURRENT)
    expect(
      evaluateEvidenceFreshness(
        {
          storedState: 'REPORTED',
          verifiedAt: addMinutes(SIM_CLOCK, -10),
          expiresAt: addMinutes(SIM_CLOCK, 50),
          maxVerifiedAgeMinutes: 60,
          staleAfterMinutes: 90,
          hardBlockIfExpired: true,
        },
        now
      ).effectiveState
    ).toBe('REPORTED');

    // 4g. Suspended resource stays hard-blocked regardless of timestamps
    expect(
      evaluateEvidenceFreshness(
        {
          storedState: 'SUSPENDED_OUT_OF_SERVICE',
          verifiedAt: null,
          expiresAt: null,
          maxVerifiedAgeMinutes: 60,
          staleAfterMinutes: 90,
          hardBlockIfExpired: true,
        },
        now
      )
    ).toMatchObject({ effectiveState: 'SUSPENDED_OUT_OF_SERVICE', blocksEligibility: true });
  });

  // -------------------------------------------------------------------------
  // 5. Six-Dashboard Role & Tenant Isolation Read-Model Tests
  // -------------------------------------------------------------------------
  it('enforces strict role and ownership isolation across all 6 dashboards', async () => {
    const makePrincipal = (
      userId: string,
      role: 'PATIENT' | 'DISPATCHER' | 'AMBULANCE_CREW' | 'HOSPITAL' | 'CLINICIAN' | 'ADMIN',
      organizationId?: string
    ) => ({
      userId,
      email: `${role.toLowerCase()}@demo.lifeline.test`,
      displayName: role,
      tenantId: SEED_IDS.tenantDemo,
      sessionId: 'test-session',
      role,
      roles: [role],
      permissions: [],
      organizationId,
      workspaceType: role === 'AMBULANCE_CREW' ? ('AMBULANCE' as const) : role,
      cityCodes: ['demo-metro'],
      jurisdictionCodes: ['IN-DEMO-01'],
      memberships: [],
    });

    const p1 = makePrincipal(SEED_IDS.userPatient1, 'PATIENT');
    const p2 = makePrincipal(SEED_IDS.userPatient2, 'PATIENT');

    const p1Missions = await getPatientMissionOverview(db, p1);
    const p2Missions = await getPatientMissionOverview(db, p2);
    expect(p1Missions.map((m) => m['mission_code'])).toEqual(['MSN-DEMO-001']);
    expect(p2Missions.map((m) => m['mission_code'])).toContain('MSN-DEMO-003');
    expect(p2Missions.map((m) => m['mission_code'])).not.toContain('MSN-DEMO-001');

    // Patient denied Dispatcher & Admin views
    await expect(getDispatcherMissionQueue(db, p1)).rejects.toThrow(/role required/i);
    await expect(getAdminOperationsOverview(db, p1)).rejects.toThrow(/administrator/i);

    // Dispatcher sees all 5 missions in tenant (Scenarios 1–4 + CM-2026-DEMO-0001)
    const queue = await getDispatcherMissionQueue(
      db,
      makePrincipal(SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch)
    );
    expect(queue).toHaveLength(5);

    // Crew C3 sees only AMB-C3 mission (MSN-DEMO-001)
    const crewC3 = await getCrewActiveAssignments(
      db,
      makePrincipal(SEED_IDS.userCrewC3, 'AMBULANCE_CREW', SEED_IDS.orgOpMetro)
    );
    expect(crewC3.map((a) => a['mission_code'])).toEqual(['MSN-DEMO-001']);

    // Northgate sees only REF-DEMO-NG-001; Riverview sees only REF-DEMO-RV-002
    const ngRefs = await getHospitalIncomingReferrals(
      db,
      makePrincipal(SEED_IDS.userHospNorthgate, 'HOSPITAL', SEED_IDS.orgHospNorthgate)
    );
    expect(ngRefs.map((r) => r['token_reference'])).toEqual(['REF-DEMO-NG-001']);

    const rvRefs = await getHospitalIncomingReferrals(
      db,
      makePrincipal(SEED_IDS.userHospRiverview, 'HOSPITAL', SEED_IDS.orgHospRiverview)
    );
    expect(rvRefs.map((r) => r['token_reference'])).toEqual(['REF-DEMO-RV-002']);

    // Clinician sees authored packet v2
    const clinicianRefs = await getClinicianReferralWorkspace(
      db,
      makePrincipal(SEED_IDS.userClinician1, 'CLINICIAN', SEED_IDS.orgHospCity)
    );
    expect(clinicianRefs[0]).toMatchObject({ mission_code: 'MSN-DEMO-002', version_number: 2 });

    // Admin overview counts match seeded tenant
    const adminOverview = await getAdminOperationsOverview(
      db,
      makePrincipal(SEED_IDS.userAdmin, 'ADMIN', SEED_IDS.orgAdmin)
    );
    expect(adminOverview).toMatchObject({
      organizations: 10,
      ambulances: 9,
      hospitals: 6,
      missions: 5,
      pendingDeclineFlags: 1,
    });
  });

  // -------------------------------------------------------------------------
  // 6. Reversible Migration Rollback & Re-seed Test
  // -------------------------------------------------------------------------
  it('supports reversible schema reset, re-migration, and re-seed in non-production', async () => {
    await resetDevelopmentSchema(db);
    const mig = await runMigrations(db);
    expect(mig.applied.length).toBeGreaterThanOrEqual(4);
    await runSeeds(db);
    const res = await db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM care_missions`);
    expect(Number(res.rows[0]?.cnt)).toBe(5);
  });
});
