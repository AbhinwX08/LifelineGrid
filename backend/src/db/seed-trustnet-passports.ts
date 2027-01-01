import type { DatabaseClient } from '../config/database.js';
import { addMinutes, deterministicUuid, SEED_IDS, SIM_CLOCK } from './seed-ids.js';

/**
 * Populates Prompt 05 TRUSTNET Evidence Passports covering all 5 canonical truth states:
 *   VERIFIED_CURRENT | REPORTED | STALE | UNKNOWN | SUSPENDED
 * plus 2-hour CREW_DUTY policy, active shifts, operational issue sample, and
 * factual hospital handover / re-referral records (with an INSUFFICIENT_HISTORY facility!).
 */
export async function seedTrustnetPassports(tx: DatabaseClient): Promise<void> {
  // Set Crew Duty freshness policy to 120 minutes (2 hours default)
  await tx.query(
    `UPDATE verification_policies
     SET max_verified_age_minutes = 120,
         stale_after_minutes = 150,
         policy_name = 'Crew Duty 2h Policy'
     WHERE id = $1`,
    [deterministicUuid('vpol:CREW_DUTY')]
  );

  // Sync shift check-in metadata for active seeded shifts
  await tx.query(
    `UPDATE crew_shift_records
     SET assigned_supervisor_id = $1,
         checkin_status = 'ACKNOWLEDGED',
         last_checkin_at = $2,
         next_checkin_due = $3,
         shift_status = 'ACTIVE'
     WHERE id IN ($4, $5)`,
    [
      SEED_IDS.userDispatcher,
      addMinutes(SIM_CLOCK, -20),
      addMinutes(SIM_CLOCK, 100),
      deterministicUuid('shift:CREW-C3'),
      deterministicUuid('shift:CREW-C4'),
    ]
  );

  await tx.query(
    `UPDATE crew_shift_records
     SET assigned_supervisor_id = $1,
         checkin_status = 'EXPIRED',
         last_checkin_at = $2,
         next_checkin_due = $3,
         shift_status = 'ACTIVE'
     WHERE id = $4`,
    [
      SEED_IDS.userDispatcher,
      addMinutes(SIM_CLOCK, -240),
      addMinutes(SIM_CLOCK, -120),
      deterministicUuid('shift:CREW-B2'),
    ]
  );

  // Canonical Evidence Passports for ambulances (realistic mix of all 5 states!)
  const ambulancePassports = [
    [SEED_IDS.ambA1, 'AMB-A1', SEED_IDS.orgOpMetro, 'SUSPENDED', 'EQUIPMENT_CHECKLIST', 'ev:a1:equip', SEED_IDS.userCrewA1, SEED_IDS.userAdmin, -30, 90, 'SIMULATED DEMO: Defibrillator battery test failed; safety suspension applied.', 'SIMULATED DEMO: Failed synthetic equipment check (not real fleet telemetry).'],
    [SEED_IDS.ambB2, 'AMB-B2', SEED_IDS.orgOpMetro, 'STALE', 'CREW_DUTY', 'ev:b2:crew', SEED_IDS.userCrewB2, SEED_IDS.userCrewB2, -180, -60, null, 'SIMULATED DEMO: Previous crew shift check expired (>2h validity).'],
    [SEED_IDS.ambC3, 'AMB-C3', SEED_IDS.orgOpMetro, 'VERIFIED_CURRENT', 'CREW_DUTY', 'ev:c3:crew', SEED_IDS.userCrewC3, SEED_IDS.userCrewC3, -20, 100, null, 'SIMULATED DEMO: Scenario shift readiness acknowledged (not real-world verification).'],
    [SEED_IDS.ambC4, 'AMB-C4', SEED_IDS.orgOpMetro, 'VERIFIED_CURRENT', 'CREW_DUTY', 'ev:c4:crew', SEED_IDS.userCrewC4, SEED_IDS.userCrewC4, -25, 95, null, 'SIMULATED DEMO: Scenario critical care shift readiness (not real-world verification).'],
    [SEED_IDS.ambH1, 'AMB-H1', SEED_IDS.orgOpHorizon, 'REPORTED', 'VEHICLE_READINESS', 'ev:h1:ready', SEED_IDS.userOpHorizonMgr, null, -50, 70, null, 'SIMULATED DEMO: Self-reported ready; awaiting independent verification.'],
    [SEED_IDS.ambH2, 'AMB-H2', SEED_IDS.orgOpHorizon, 'SUSPENDED', 'VEHICLE_DOCUMENT', 'ev:h2:doc', SEED_IDS.userOpHorizonMgr, SEED_IDS.userAdmin, -720, -10, 'SIMULATED DEMO: Compliance permit review pending; dispatch blocked.', 'SIMULATED DEMO: Suspension fixture under compliance review.'],
    [SEED_IDS.ambH3, 'AMB-H3', SEED_IDS.orgOpHorizon, 'UNKNOWN', 'EQUIPMENT_CHECKLIST', 'ev:h3:equip', null, null, null, null, null, 'SIMULATED DEMO: No equipment checklist submitted for current shift.'],
    [SEED_IDS.ambM4, 'AMB-M4', SEED_IDS.orgOpMetro, 'VERIFIED_CURRENT', 'VEHICLE_READINESS', null, SEED_IDS.userDispatcher, SEED_IDS.userDispatcher, -15, 105, null, 'SIMULATED DEMO: Scenario neonatal unit readiness (not real-world verification).'],
    [SEED_IDS.ambM5, 'AMB-M5', SEED_IDS.orgOpMetro, 'STALE', 'VEHICLE_READINESS', null, SEED_IDS.userDispatcher, SEED_IDS.userDispatcher, -360, -120, null, 'SIMULATED DEMO: Rural responder readiness exceeded validity window.'],
  ] as const;

  for (const [resId, resCode, orgId, status, evType, evKey, submittedBy, verifiedBy, vOff, eOff, suspReason, statusReason] of ambulancePassports) {
    await tx.query(
      `INSERT INTO trustnet_passports (
         tenant_id, organization_id, resource_id, resource_code, resource_type,
         verification_status, verification_category, evidence_reference, evidence_type,
         submitted_by_user_id, verified_by_user_id,
         verification_timestamp, expiry_timestamp, next_check_timestamp, last_reported_timestamp,
         source_channel, verification_method, suspension_reason, status_reason, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,'AMBULANCE',$5,$6,$7,$6,$8,$9,$10,$11,$11,$10,'SIMULATION','SIMULATED_CREW_SHIFT_OR_SUPERVISOR',$12,$13,$14,$14)
       ON CONFLICT (tenant_id, resource_type, resource_id) DO UPDATE SET
         source_channel = 'SIMULATION',
         verification_method = EXCLUDED.verification_method,
         status_reason = EXCLUDED.status_reason,
         suspension_reason = EXCLUDED.suspension_reason
       WHERE EXISTS (
         SELECT 1 FROM ambulances a WHERE a.id = trustnet_passports.resource_id AND a.is_demo = TRUE
       )`,
      [
        SEED_IDS.tenantDemo,
        orgId,
        resId,
        resCode,
        status,
        evType,
        evKey ? `EVIDENCE:${evKey.toUpperCase()}` : null,
        submittedBy,
        verifiedBy,
        vOff === null ? null : addMinutes(SIM_CLOCK, vOff),
        eOff === null ? null : addMinutes(SIM_CLOCK, eOff),
        suspReason,
        statusReason,
        SIM_CLOCK,
      ]
    );
  }

  // Canonical Evidence Passports for Hospitals
  const hospitalPassports = [
    [SEED_IDS.hospCity, 'HOSP-CITY-01', SEED_IDS.orgHospCity, 'VERIFIED_CURRENT', 'HOSPITAL_CAPABILITY', 'SIMULATED DEMO: Scenario capability state only — not independently verified by a real authority.'],
    [SEED_IDS.hospNorthgate, 'HOSP-NORTH-02', SEED_IDS.orgHospNorthgate, 'VERIFIED_CURRENT', 'FACILITY_AVAILABILITY', 'SIMULATED DEMO: 0 critical care beds in synthetic fixture (constrained status, not live HMIS).'],
    [SEED_IDS.hospRiverview, 'HOSP-RIVER-03', SEED_IDS.orgHospRiverview, 'VERIFIED_CURRENT', 'FACILITY_AVAILABILITY', 'SIMULATED DEMO: 5 critical care beds in synthetic fixture (not live hospital capacity).'],
    [SEED_IDS.hospEastvale, 'HOSP-EAST-04', SEED_IDS.orgHospEastvale, 'REPORTED', 'FACILITY_AVAILABILITY', 'SIMULATED DEMO: Self-reported slots awaiting verification.'],
    [SEED_IDS.hospGreenfield, 'HOSP-GREEN-05', SEED_IDS.orgHospGreenfield, 'REPORTED', 'FACILITY_AVAILABILITY', 'SIMULATED DEMO: Rural CHC status self-reported.'],
    [SEED_IDS.hospOakridge, 'HOSP-OAK-06', SEED_IDS.orgHospOakridge, 'STALE', 'FACILITY_AVAILABILITY', 'SIMULATED DEMO: Availability update expired (>30m policy).'],
  ] as const;

  for (const [resId, resCode, orgId, status, evType, reason] of hospitalPassports) {
    await tx.query(
      `INSERT INTO trustnet_passports (
         tenant_id, organization_id, resource_id, resource_code, resource_type,
         verification_status, verification_category, evidence_type,
         verified_by_user_id, verification_timestamp, expiry_timestamp, next_check_timestamp,
         source_channel, verification_method, status_reason, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,'HOSPITAL',$5,$6,$6,$7,$8,$9,$9,'SIMULATION_HOSPITAL_PORTAL','SIMULATED_FACILITY_DESK_REPORT',$10,$11,$11)
       ON CONFLICT (tenant_id, resource_type, resource_id) DO UPDATE SET
         source_channel = 'SIMULATION_HOSPITAL_PORTAL',
         verification_method = EXCLUDED.verification_method,
         status_reason = EXCLUDED.status_reason
       WHERE EXISTS (
         SELECT 1 FROM hospitals h WHERE h.id = trustnet_passports.resource_id AND h.is_demo = TRUE
       )`,
      [
        SEED_IDS.tenantDemo,
        orgId,
        resId,
        resCode,
        status,
        evType,
        SEED_IDS.userAdmin,
        addMinutes(SIM_CLOCK, status === 'STALE' ? -120 : -15),
        addMinutes(SIM_CLOCK, status === 'STALE' ? -90 : 15),
        reason,
        SIM_CLOCK,
      ]
    );
  }

  // Sample historical operational issue on AMB-A1
  await tx.query(
    `INSERT INTO operational_issues (
       id, tenant_id, organization_id, ambulance_id, shift_id, reported_by_user_id,
       issue_category, severity, explanation, triggered_restriction, resolution_status, reported_at
     ) VALUES ($1,$2,$3,$4,$5,$6,'EQUIPMENT_ISSUE','CRITICAL_SAFETY','Defibrillator battery failed pre-shift readiness check.',TRUE,'OPEN',$7)
     ON CONFLICT (id) DO NOTHING`,
    [
      deterministicUuid('issue:amb-a1:defib'),
      SEED_IDS.tenantDemo,
      SEED_IDS.orgOpMetro,
      SEED_IDS.ambA1,
      deterministicUuid('shift:CREW-A1'),
      SEED_IDS.userCrewA1,
      addMinutes(SIM_CLOCK, -30),
    ]
  );

  // Additional factual handover & re-referral history so Hospital Trust History is non-trivial:
  // Riverview: 1 matched handover (MSN-DEMO-002), 0 unexplained re-referrals -> 100% (1/1)
  // Northgate: 1 explained decline, 0 completed handovers -> INSUFFICIENT_HISTORY honestly!
  await tx.query(
    `UPDATE referral_requests
     SET is_re_referral = TRUE, re_referral_reason_explained = TRUE
     WHERE id = $1`,
    [deterministicUuid('refreq:m2:2')]
  );
}
