import type { DatabaseClient } from '../config/database.js';
import { addMinutes, deterministicUuid, hashReferralSecret, SEED_IDS, SIM_CLOCK } from './seed-ids.js';

export async function seedTrustnetAndScenarios(tx: DatabaseClient): Promise<void> {
  // 1. TRUSTNET Evidence Types, Sources & Separate Freshness Policies
  const evidenceTypes = [
    ['CREW_DUTY', 'Crew Duty Confirmation', 'CREW', 'Fresh shift sign-in and readiness confirmation.'],
    ['EQUIPMENT_CHECKLIST', 'Equipment Checklist', 'AMBULANCE', 'Mandatory pre-shift equipment verification.'],
    ['VEHICLE_READINESS', 'Vehicle Readiness', 'AMBULANCE', 'Mechanical and fuel readiness attestation.'],
    ['VEHICLE_DOCUMENT', 'Vehicle Documentation', 'AMBULANCE', 'Permit, registration, and inspection validity.'],
    ['HOSPITAL_CAPABILITY', 'Hospital Capability Record', 'HOSPITAL', 'Department & specialist receiving capability audit.'],
    ['FACILITY_AVAILABILITY', 'Time-Sensitive Availability', 'FACILITY', 'Short-lived bed and intake slot observation.'],
  ] as const;

  for (const [code, name, domain, desc] of evidenceTypes) {
    await tx.query(
      `INSERT INTO evidence_types (id, code, display_name, resource_domain, description)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`etype:${code}`), code, name, domain, desc]
    );
  }

  const sources = [
    ['SRC-CREW-APP', 'Crew Mobile Check-In [SIMULATED DEMO]', 'CREW_APP', 'PRIMARY'],
    ['SRC-OPS-PORTAL', 'Operator Dispatch Portal [SIMULATED DEMO]', 'OPERATOR_PORTAL', 'SECONDARY'],
    ['SRC-HOSP-PORTAL', 'Hospital Operations Desk [SIMULATED DEMO]', 'HOSPITAL_PORTAL', 'PRIMARY'],
    ['SRC-INSPECTOR', 'Field Compliance Inspector [SIMULATED DEMO]', 'INSPECTOR', 'PRIMARY'],
    ['SRC-DOC-REG', 'Simulated Compliance Registry (Not Real Authority)', 'DOCUMENT_REGISTRY', 'PRIMARY'],
  ] as const;

  for (const [code, name, kind, tier] of sources) {
    await tx.query(
      `INSERT INTO verification_sources (id, code, source_name, source_kind, trust_tier, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (code) DO UPDATE SET source_name = EXCLUDED.source_name`,
      [deterministicUuid(`vsrc:${code}`), code, name, kind, tier]
    );
  }

  // Separate configurable freshness policies (vehicle docs ≠ crew duty!)
  const policies = [
    ['CREW_DUTY', 'Crew Duty 60m Policy', 60, 90, true],
    ['EQUIPMENT_CHECKLIST', 'Equipment Checklist 12h Policy', 720, 900, true],
    ['VEHICLE_READINESS', 'Vehicle Readiness 4h Policy', 240, 360, true],
    ['VEHICLE_DOCUMENT', 'Vehicle Documents 30d Policy', 43200, 46080, true],
    ['HOSPITAL_CAPABILITY', 'Hospital Capability 7d Policy', 10080, 14400, true],
    ['FACILITY_AVAILABILITY', 'Facility Availability 30m Policy', 30, 45, false],
  ] as const;

  for (const [etCode, pName, maxAge, staleAfter, hardBlock] of policies) {
    await tx.query(
      `INSERT INTO verification_policies (id, tenant_id, evidence_type_id, policy_name, max_verified_age_minutes, stale_after_minutes, hard_block_if_expired, is_active, effective_from)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`vpol:${etCode}`),
        SEED_IDS.tenantDemo,
        deterministicUuid(`etype:${etCode}`),
        pName,
        maxAge,
        staleAfter,
        hardBlock,
        addMinutes(SIM_CLOCK, -10080),
      ]
    );
  }

  // 12+ TRUSTNET Resource Evidence Records covering ALL 5 states
  const evidenceRows = [
    // AMB-A1: failed equipment + suspended/out of service
    ['ev:a1:equip', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambA1, 'EQUIPMENT_CHECKLIST', 'SRC-CREW-APP', SEED_IDS.userCrewA1, 'SUSPENDED_OUT_OF_SERVICE', -30, 690, '[SIMULATED DEMO] Defibrillator failed check; unit suspended from dispatch.'],
    ['ev:a1:doc', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambA1, 'VEHICLE_DOCUMENT', 'SRC-DOC-REG', SEED_IDS.userAdmin, 'VERIFIED_CURRENT', -1440, 41760, '[SIMULATED DEMO] Vehicle document fixture valid (not real registry).'],
    // AMB-B2: STALE crew duty confirmation
    ['ev:b2:crew', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambB2, 'CREW_DUTY', 'SRC-CREW-APP', SEED_IDS.userCrewB2, 'STALE', -180, -120, '[SIMULATED DEMO] Crew duty confirmation exceeded 60-minute freshness policy.'],
    ['ev:b2:doc', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambB2, 'VEHICLE_DOCUMENT', 'SRC-DOC-REG', SEED_IDS.userAdmin, 'VERIFIED_CURRENT', -2880, 40320, '[SIMULATED DEMO] Vehicle permit fixture current (not real registry).'],
    // AMB-C3: fully verified current (Scenario 1 winner)
    ['ev:c3:crew', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambC3, 'CREW_DUTY', 'SRC-CREW-APP', SEED_IDS.userCrewC3, 'VERIFIED_CURRENT', -20, 40, '[SIMULATED DEMO] Crew lead shift fixture on duty (not live verification).'],
    ['ev:c3:equip', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambC3, 'EQUIPMENT_CHECKLIST', 'SRC-CREW-APP', SEED_IDS.userCrewC3, 'VERIFIED_CURRENT', -40, 680, '[SIMULATED DEMO] ALS equipment checklist fixture passed.'],
    ['ev:c3:ready', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambC3, 'VEHICLE_READINESS', 'SRC-OPS-PORTAL', SEED_IDS.userDispatcher, 'VERIFIED_CURRENT', -35, 205, '[SIMULATED DEMO] Fuel & vehicle inspection fixture ready.'],
    // AMB-C4: verified current (Scenario 2)
    ['ev:c4:crew', SEED_IDS.orgOpMetro, 'AMBULANCE', SEED_IDS.ambC4, 'CREW_DUTY', 'SRC-CREW-APP', SEED_IDS.userCrewC4, 'VERIFIED_CURRENT', -25, 35, '[SIMULATED DEMO] ICU crew shift fixture active (not live verification).'],
    // AMB-H1: REPORTED (not independently verified)
    ['ev:h1:ready', SEED_IDS.orgOpHorizon, 'AMBULANCE', SEED_IDS.ambH1, 'VEHICLE_READINESS', 'SRC-OPS-PORTAL', SEED_IDS.userOpHorizonMgr, 'REPORTED', -50, 190, '[SIMULATED DEMO] Operator self-reported unit ready; pending verification.'],
    // AMB-H2: SUSPENDED_OUT_OF_SERVICE
    ['ev:h2:doc', SEED_IDS.orgOpHorizon, 'AMBULANCE', SEED_IDS.ambH2, 'VEHICLE_DOCUMENT', 'SRC-INSPECTOR', SEED_IDS.userAdmin, 'SUSPENDED_OUT_OF_SERVICE', -720, -10, '[SIMULATED DEMO] Compliance permit review pending; vehicle suspended.'],
    // AMB-H3: UNKNOWN
    ['ev:h3:equip', SEED_IDS.orgOpHorizon, 'AMBULANCE', SEED_IDS.ambH3, 'EQUIPMENT_CHECKLIST', 'SRC-OPS-PORTAL', SEED_IDS.userOpHorizonMgr, 'UNKNOWN', null, null, '[SIMULATED DEMO] No equipment checklist submitted for current shift.'],
    // Hospitals capability & availability evidence
    ['ev:hosp-ng:avail', SEED_IDS.orgHospNorthgate, 'HOSPITAL', SEED_IDS.hospNorthgate, 'FACILITY_AVAILABILITY', 'SRC-HOSP-PORTAL', SEED_IDS.userHospNorthgate, 'VERIFIED_CURRENT', -10, 20, '[SIMULATED DEMO] Critical care beds fixture full (0 ICU slots; not live HMIS).'],
    ['ev:hosp-rv:cap', SEED_IDS.orgHospRiverview, 'HOSPITAL', SEED_IDS.hospRiverview, 'HOSPITAL_CAPABILITY', 'SRC-INSPECTOR', SEED_IDS.userAdmin, 'VERIFIED_CURRENT', -720, 9360, '[SIMULATED DEMO] Tertiary & Critical Care capability fixture (not real authority).'],
    ['ev:hosp-rv:avail', SEED_IDS.orgHospRiverview, 'HOSPITAL', SEED_IDS.hospRiverview, 'FACILITY_AVAILABILITY', 'SRC-HOSP-PORTAL', SEED_IDS.userHospRiverview, 'VERIFIED_CURRENT', -8, 22, '[SIMULATED DEMO] 5 critical care beds fixture open (not live HMIS).'],
    ['ev:hosp-oak:avail', SEED_IDS.orgHospOakridge, 'HOSPITAL', SEED_IDS.hospOakridge, 'FACILITY_AVAILABILITY', 'SRC-HOSP-PORTAL', null, 'STALE', -120, -90, '[SIMULATED DEMO] Clinic availability observation expired (>30m policy).'],
  ] as const;

  for (const [key, orgId, rKind, rId, etCode, srcCode, verifier, state, verifiedOff, expiresOff, summary] of evidenceRows) {
    const evId = deterministicUuid(key);
    await tx.query(
      `INSERT INTO resource_evidence (
         id, tenant_id, organization_id, resource_kind, resource_id, evidence_type_id,
         verification_source_id, policy_id, assertion_summary, verification_state,
         verified_by_user_id, verified_at, expires_at, review_due_at, audit_reference, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$15)
       ON CONFLICT (id) DO UPDATE SET
         assertion_summary = EXCLUDED.assertion_summary
       WHERE resource_evidence.tenant_id = $2
         AND resource_evidence.audit_reference LIKE 'AUDIT-EV:%'`,
      [
        evId,
        SEED_IDS.tenantDemo,
        orgId,
        rKind,
        rId,
        deterministicUuid(`etype:${etCode}`),
        deterministicUuid(`vsrc:${srcCode}`),
        deterministicUuid(`vpol:${etCode}`),
        summary,
        state,
        verifier,
        verifiedOff === null ? null : addMinutes(SIM_CLOCK, verifiedOff),
        expiresOff === null ? null : addMinutes(SIM_CLOCK, expiresOff),
        `AUDIT-${key.toUpperCase()}`,
        SIM_CLOCK,
      ]
    );
    await tx.query(
      `INSERT INTO verification_records (id, evidence_id, verifier_user_id, source_id, previous_state, resulting_state, verification_notes, recorded_at)
       VALUES ($1, $2, $3, $4, NULL, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`vrec:${key}`),
        evId,
        verifier,
        deterministicUuid(`vsrc:${srcCode}`),
        state,
        summary,
        verifiedOff === null ? SIM_CLOCK : addMinutes(SIM_CLOCK, verifiedOff),
      ]
    );
    if (state === 'STALE' && expiresOff !== null) {
      await tx.query(
        `INSERT INTO evidence_expiry_records (id, evidence_id, policy_id, expired_at, detected_at, previous_state, new_state, resolution_status)
         VALUES ($1, $2, $3, $4, $5, 'VERIFIED_CURRENT', 'STALE', 'OPEN')
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:${key}`),
          evId,
          deterministicUuid(`vpol:${etCode}`),
          addMinutes(SIM_CLOCK, expiresOff),
          SIM_CLOCK,
        ]
      );
    }
    await tx.query(
      `INSERT INTO resource_state_history (tenant_id, resource_kind, resource_id, previous_state, new_state, trigger_evidence_id, reason, changed_at)
       SELECT $1, $2, $3, NULL, $4, $5, $6, $7
       WHERE NOT EXISTS (SELECT 1 FROM resource_state_history WHERE trigger_evidence_id = $5)`,
      [SEED_IDS.tenantDemo, rKind, rId, state, evId, summary, SIM_CLOCK]
    );
  }

  // Link capability evidence for Riverview
  await tx.query(
    `INSERT INTO facility_capability_evidence (id, capability_id, evidence_id, linked_at)
     VALUES ($1, $2, $3, $4) ON CONFLICT (capability_id, evidence_id) DO NOTHING`,
    [
      deterministicUuid('fcap-ev:rv-cc'),
      deterministicUuid('cap:HOSP-RIVER-03:CRITICAL_CARE'),
      deterministicUuid('ev:hosp-rv:cap'),
      SIM_CLOCK,
    ]
  );

  // 2. Eligibility Rule Set
  const ruleSetId = deterministicUuid('ruleset:eligibility-v1');
  await tx.query(
    `INSERT INTO eligibility_rule_sets (id, tenant_id, rule_set_code, version_number, description, rules_config, is_active, created_at)
     VALUES ($1, $2, 'ELIGIBILITY-GATES-V1', 1, 'Mandatory 8-gate eligibility filter prior to ETA/capability/coverage ranking.', $3::jsonb, TRUE, $4)
     ON CONFLICT (rule_set_code) DO NOTHING`,
    [
      ruleSetId,
      SEED_IDS.tenantDemo,
      JSON.stringify({
        mandatoryGates: [
          'AUTHORIZED_OPERATOR',
          'SERVICE_AREA_MATCH',
          'VEHICLE_CATEGORY_MATCH',
          'CREW_DUTY_READY',
          'REQUIRED_EQUIPMENT',
          'OPERATIONAL_STATE_AVAILABLE',
          'EVIDENCE_FRESHNESS',
          'SERVICE_CAPABILITY_MATCH',
        ],
        rankingWeights: { roadEta: 0.4, capabilityFit: 0.25, freshness: 0.2, coverageImpact: 0.15 },
      }),
      SIM_CLOCK,
    ]
  );

  // ===========================================================================
  // SCENARIO 1: Nearest ambulance is unsuitable (A1 excluded, B2 stale, C3 selected by human)
  // ===========================================================================
  const loc1Id = deterministicUuid('loc:msn-1');
  const req1Id = deterministicUuid('req:msn-1');
  await tx.query(
    `INSERT INTO incident_location_records (id, tenant_id, location_label, landmark_description, address_line, jurisdiction_code, latitude, longitude, coordinate_accuracy_meters, location_confidence, location_source, is_rural_area, captured_at)
     VALUES ($1,$2,'Central Metro Junction [DEMO]','Near Demo Civic Plaza Gate 2','14 Civic Square, Demo Metro','IN-DEMO-01',12.9720,77.5950,8,'HIGH','DEVICE_GPS',FALSE,$3)
     ON CONFLICT (id) DO NOTHING`,
    [loc1Id, SEED_IDS.tenantDemo, addMinutes(SIM_CLOCK, -18)]
  );
  await tx.query(
    `INSERT INTO emergency_requests (id, tenant_id, request_ref, requester_user_id, patient_profile_id, incident_category_id, location_record_id, request_source, reported_severity, severity_source, request_status, operational_notes, is_demo, data_origin, requested_at, created_at)
     VALUES ($1,$2,'REQ-DEMO-001',$3,$4,$5,$6,'PATIENT_PORTAL','HIGH','CALLER_REPORTED','LINKED_TO_MISSION','Scenario 1: Nearest ambulance fails mandatory eligibility.',TRUE,'simulation',$7,$7)
     ON CONFLICT (request_ref) DO NOTHING`,
    [req1Id, SEED_IDS.tenantDemo, SEED_IDS.userPatient1, SEED_IDS.patient1, deterministicUuid('inc-cat:CARDIAC_EVENT'), loc1Id, addMinutes(SIM_CLOCK, -18)]
  );
  await tx.query(
    `INSERT INTO emergency_assessments (id, emergency_request_id, recorded_by_user_id, source_authority, severity_classification, required_vehicle_category, required_capability_code, operational_summary, recorded_at)
     VALUES ($1,$2,$3,'AUTHORIZED_DISPATCHER','HIGH','ALS','CRITICAL_CARE','Caller reports urgent cardiac concern; ALS unit requested per approved procedure.',$4)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('assess:msn-1'), req1Id, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -16)]
  );
  await tx.query(
    `INSERT INTO care_missions (id, tenant_id, mission_code, emergency_request_id, patient_profile_id, location_record_id, service_zone_id, source, jurisdiction_code, current_state, created_by_user_id, responsible_dispatcher_id, data_origin, is_demo, created_at, updated_at)
     VALUES ($1,$2,'MSN-DEMO-001',$3,$4,$5,$6,'PATIENT_PORTAL','IN-DEMO-01','ASSIGNED',$7,$8,'simulation',TRUE,$9,$9)
     ON CONFLICT (mission_code) DO NOTHING`,
    [SEED_IDS.mission1, SEED_IDS.tenantDemo, req1Id, SEED_IDS.patient1, loc1Id, SEED_IDS.zoneUrban, SEED_IDS.userPatient1, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -18)]
  );

  // Participants & events
  await tx.query(
    `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
     VALUES
       ($1,$4,$5,$6,'DISPATCHER','DISPATCH_FULL',$7),
       ($2,$4,$8,$9,'AMBULANCE_CREW','ASSIGNED_CREW',$7),
       ($3,$4,$5,$10,'PATIENT','PATIENT_LIMITED',$7)
     ON CONFLICT (id) DO NOTHING`,
    [
      deterministicUuid('mp:m1:disp'), deterministicUuid('mp:m1:c3'), deterministicUuid('mp:m1:pat'),
      SEED_IDS.mission1, SEED_IDS.orgDispatch, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -15),
      SEED_IDS.orgOpMetro, SEED_IDS.userCrewC3, SEED_IDS.userPatient1,
    ]
  );

  // Recommendation run: A1 excluded (OOS + failed equip), B2 excluded (stale crew duty), C3 eligible!
  const rec1Id = deterministicUuid('rec:msn-1');
  await tx.query(
    `INSERT INTO ambulance_recommendations (id, care_mission_id, rule_set_id, requested_by_user_id, eligible_count, excluded_count, has_no_eligible_resource, escalation_required, ranking_weights, explanation_summary, evaluated_at)
     VALUES ($1,$2,$3,$4,1,2,FALSE,FALSE,'{"roadEta":0.4,"capabilityFit":0.25,"freshness":0.2,"coverageImpact":0.15}'::jsonb,'AMB-A1 is closest (180m) but OUT_OF_SERVICE with failed defibrillator check. AMB-B2 has stale crew duty evidence. AMB-C3 passes all 8 gates with Coverage Guard advisory.',$5)
     ON CONFLICT (id) DO NOTHING`,
    [rec1Id, SEED_IDS.mission1, ruleSetId, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -15)]
  );

  const s1Candidates = [
    ['cand:m1:a1', SEED_IDS.ambA1, false, null, null, 95, 180, 'SUSPENDED_OUT_OF_SERVICE', 'HIGH', 'Excluded: OUT_OF_SERVICE and failed mandatory defibrillator equipment check.', ['OPERATIONAL_STATE_AVAILABLE', 'REQUIRED_EQUIPMENT', 'EVIDENCE_FRESHNESS']],
    ['cand:m1:b2', SEED_IDS.ambB2, false, null, null, 240, 820, 'STALE', 'MODERATE', 'Excluded pending refresh: crew duty confirmation exceeded 60-minute TRUSTNET freshness policy.', ['CREW_DUTY_READY', 'EVIDENCE_FRESHNESS']],
    ['cand:m1:c3', SEED_IDS.ambC3, true, 1, 91.5000, 420, 1450, 'VERIFIED_CURRENT', 'MODERATE', 'Eligible: passes all 8 mandatory gates; Coverage Guard flags Urban Central dropping from 2 to 1 active verified ALS unit.', []],
  ] as const;

  for (const [key, ambId, eligible, rank, score, eta, dist, fresh, covImpact, explanation, failedGates] of s1Candidates) {
    const candId = deterministicUuid(key);
    await tx.query(
      `INSERT INTO recommendation_candidates (id, recommendation_id, ambulance_id, is_eligible, rank_position, composite_score, road_eta_seconds, eta_min_seconds, eta_max_seconds, distance_meters, route_confidence, readiness_freshness_state, capability_fit_score, coverage_impact_level, recommendation_explanation, exclusion_reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'HIGH',$11,$12,$13,$14,$15)
       ON CONFLICT (recommendation_id, ambulance_id) DO NOTHING`,
      [candId, rec1Id, ambId, eligible, rank, score, eta, Math.max(0, eta - 60), eta + 120, dist, fresh, eligible ? 96.0 : 40.0, covImpact, eligible ? explanation : null, eligible ? null : explanation]
    );
    const resId = deterministicUuid(`eres:${key}`);
    await tx.query(
      `INSERT INTO eligibility_results (id, recommendation_candidate_id, all_mandatory_gates_passed, failed_gate_codes, warning_codes, evaluated_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (recommendation_candidate_id) DO NOTHING`,
      [resId, candId, eligible, [...failedGates], eligible ? ['COVERAGE_GUARD_ADVISORY'] : [], addMinutes(SIM_CLOCK, -15)]
    );
    for (const gateCode of failedGates) {
      await tx.query(
        `INSERT INTO eligibility_rule_results (id, eligibility_result_id, gate_code, is_mandatory, passed, observed_value, expected_value, detail)
         VALUES ($1,$2,$3,TRUE,FALSE,'FAILED','PASSED',$4) ON CONFLICT (id) DO NOTHING`,
        [deterministicUuid(`err:${key}:${gateCode}`), resId, gateCode, explanation]
      );
    }
    if (eligible) {
      await tx.query(
        `INSERT INTO eligibility_rule_results (id, eligibility_result_id, gate_code, is_mandatory, passed, observed_value, expected_value, detail)
         VALUES ($1,$2,'OPERATIONAL_STATE_AVAILABLE',TRUE,TRUE,'AVAILABLE','AVAILABLE','Unit available and verified current.') ON CONFLICT (id) DO NOTHING`,
        [deterministicUuid(`err:${key}:ok`), resId]
      );
    }
  }

  // Coverage Guard warning
  await tx.query(
    `INSERT INTO coverage_impact_records (id, recommendation_id, ambulance_id, service_zone_id, available_units_before, available_units_after, min_recommended_units, severity, warning_message, recorded_at)
     VALUES ($1,$2,$3,$4,2,1,2,'WARNING','Assigning AMB-C3 reduces verified Urban Central coverage below recommended minimum (2 -> 1).',$5)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('cov:m1:c3'), rec1Id, SEED_IDS.ambC3, SEED_IDS.zoneUrban, addMinutes(SIM_CLOCK, -15)]
  );

  // Human dispatcher selects AMB-C3 (NOT automatic!)
  const assign1Id = deterministicUuid('assign:m1:c3');
  await tx.query(
    `INSERT INTO ambulance_assignments (id, care_mission_id, ambulance_id, recommendation_id, recommended_ambulance_id, decided_by_user_id, assignment_status, is_override, assigned_at)
     VALUES ($1,$2,$3,$4,$3,$5,'OFFERED',FALSE,$6)
     ON CONFLICT (id) DO NOTHING`,
    [assign1Id, SEED_IDS.mission1, SEED_IDS.ambC3, rec1Id, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -14)]
  );
  await tx.query(
    `INSERT INTO assignment_decisions (id, assignment_id, actor_user_id, decision_type, note, decided_at)
     VALUES ($1,$2,$3,'DISPATCHER_ASSIGNED','Dispatcher Maya Nair reviewed exclusion of AMB-A1 and stale status of AMB-B2; authorised AMB-C3.',$4)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('adec:m1:c3'), assign1Id, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -14)]
  );

  // ===========================================================================
  // SCENARIO 2: Hospital decline followed by alternative acceptance & handover
  // ===========================================================================
  const loc2Id = deterministicUuid('loc:msn-2');
  const req2Id = deterministicUuid('req:msn-2');
  await tx.query(
    `INSERT INTO incident_location_records (id, tenant_id, location_label, landmark_description, address_line, jurisdiction_code, latitude, longitude, coordinate_accuracy_meters, location_confidence, location_source, is_rural_area, captured_at)
     VALUES ($1,$2,'East Corridor Bypass [DEMO]','Opposite Metro Pillar 42','East Ring Rd, Demo Metro','IN-DEMO-01',12.9820,77.6300,10,'HIGH','DEVICE_GPS',FALSE,$3)
     ON CONFLICT (id) DO NOTHING`,
    [loc2Id, SEED_IDS.tenantDemo, addMinutes(SIM_CLOCK, -90)]
  );
  await tx.query(
    `INSERT INTO emergency_requests (id, tenant_id, request_ref, requester_user_id, patient_profile_id, incident_category_id, location_record_id, request_source, reported_severity, severity_source, request_status, operational_notes, is_demo, data_origin, requested_at, created_at)
     VALUES ($1,$2,'REQ-DEMO-002',$3,$4,$5,$6,'CALL_CENTER','CRITICAL','DISPATCHER_RECORDED','CLOSED','Scenario 2: Northgate declines with reason, Riverview accepts v2, handover completes.',TRUE,'simulation',$7,$7)
     ON CONFLICT (request_ref) DO NOTHING`,
    [req2Id, SEED_IDS.tenantDemo, SEED_IDS.userDispatcher, SEED_IDS.patient1, deterministicUuid('inc-cat:ROAD_TRAUMA'), loc2Id, addMinutes(SIM_CLOCK, -90)]
  );
  await tx.query(
    `INSERT INTO care_missions (id, tenant_id, mission_code, emergency_request_id, patient_profile_id, location_record_id, service_zone_id, source, jurisdiction_code, current_state, created_by_user_id, responsible_dispatcher_id, current_version_number, data_origin, is_demo, created_at, updated_at)
     VALUES ($1,$2,'MSN-DEMO-002',$3,$4,$5,$6,'CALL_CENTER','IN-DEMO-01','CLOSED',$7,$7,2,'simulation',TRUE,$8,$9)
     ON CONFLICT (mission_code) DO NOTHING`,
    [SEED_IDS.mission2, SEED_IDS.tenantDemo, req2Id, SEED_IDS.patient1, loc2Id, SEED_IDS.zoneSemiUrban, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -90), addMinutes(SIM_CLOCK, -5)]
  );

  const assign2Id = deterministicUuid('assign:m2:c4');
  await tx.query(
    `INSERT INTO ambulance_assignments (id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, is_override, assigned_at, acknowledged_at, completed_at)
     VALUES ($1,$2,$3,$4,'COMPLETED',FALSE,$5,$6,$7)
     ON CONFLICT (id) DO NOTHING`,
    [assign2Id, SEED_IDS.mission2, SEED_IDS.ambC4, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -85), addMinutes(SIM_CLOCK, -83), addMinutes(SIM_CLOCK, -10)]
  );

  // Versioned 2-leg Route Plan (v1 to Northgate -> v2 rerouted to Riverview after decline)
  const rplan2Id = deterministicUuid('rplan:m2');
  const rv1Id = deterministicUuid('rver:m2:1');
  const rv2Id = deterministicUuid('rver:m2:2');
  await tx.query(
    `INSERT INTO route_plans (id, care_mission_id, ambulance_assignment_id, plan_code, active_version_number, created_at, updated_at)
     VALUES ($1,$2,$3,'RPLAN-DEMO-002',2,$4,$5) ON CONFLICT (plan_code) DO NOTHING`,
    [rplan2Id, SEED_IDS.mission2, assign2Id, addMinutes(SIM_CLOCK, -82), addMinutes(SIM_CLOCK, -45)]
  );
  await tx.query(
    `INSERT INTO route_versions (id, route_plan_id, version_number, routing_provider, data_source, confidence, is_simulated, change_reason, calculated_at)
     VALUES
       ($1,$3,1,'SIMULATED_ROUTER','SIMULATION','HIGH',TRUE,'Initial 2-leg route to Northgate General.',$4),
       ($2,$3,2,'SIMULATED_ROUTER','SIMULATION','HIGH',TRUE,'Leg 2 rerouted after Northgate declined; Riverview accepted v2.',$5)
     ON CONFLICT (route_plan_id, version_number) DO NOTHING`,
    [rv1Id, rv2Id, rplan2Id, addMinutes(SIM_CLOCK, -82), addMinutes(SIM_CLOCK, -45)]
  );
  const leg2v2Id = deterministicUuid('rleg:m2:v2:2');
  await tx.query(
    `INSERT INTO route_legs (id, route_version_id, leg_sequence, leg_type, origin_label, origin_lat, origin_lng, destination_label, destination_lat, destination_lng, destination_hospital_id, geometry_geojson, distance_meters, estimated_duration_seconds, eta_min_seconds, eta_max_seconds, confidence, is_simulated)
     VALUES
       ($1,$5,1,'AMBULANCE_TO_PICKUP','EMS Base East',12.9890,77.6380,'East Corridor Bypass',12.9820,77.6300,NULL,'{"type":"LineString","coordinates":[[77.6380,12.9890],[77.6300,12.9820]]}'::jsonb,1800,300,240,390,'HIGH',TRUE),
       ($2,$5,2,'PICKUP_TO_HOSPITAL','East Corridor Bypass',12.9820,77.6300,'Northgate General Hospital',12.9960,77.6240,$7,'{"type":"LineString","coordinates":[[77.6300,12.9820],[77.6240,12.9960]]}'::jsonb,3200,540,480,660,'HIGH',TRUE),
       ($3,$6,1,'AMBULANCE_TO_PICKUP','EMS Base East',12.9890,77.6380,'East Corridor Bypass',12.9820,77.6300,NULL,'{"type":"LineString","coordinates":[[77.6380,12.9890],[77.6300,12.9820]]}'::jsonb,1800,300,240,390,'HIGH',TRUE),
       ($4,$6,2,'PICKUP_TO_HOSPITAL','East Corridor Bypass',12.9820,77.6300,'Riverview Tertiary Center',12.9875,77.6410,$8,'{"type":"LineString","coordinates":[[77.6300,12.9820],[77.6410,12.9875]]}'::jsonb,2600,420,360,540,'HIGH',TRUE)
     ON CONFLICT (route_version_id, leg_sequence) DO NOTHING`,
    [
      deterministicUuid('rleg:m2:v1:1'), deterministicUuid('rleg:m2:v1:2'),
      deterministicUuid('rleg:m2:v2:1'), leg2v2Id,
      rv1Id, rv2Id, SEED_IDS.hospNorthgate, SEED_IDS.hospRiverview,
    ]
  );

  // Route alternative + traffic observation + non-controlling traffic priority request
  await tx.query(
    `INSERT INTO route_alternatives (id, route_leg_id, alternative_label, distance_meters, estimated_duration_seconds, traffic_delay_seconds, is_selected, comparison_note)
     VALUES ($1,$2,'Outer Bypass Alternate',3400,510,60,FALSE,'Longer distance but avoids East Ring signal bottleneck.')
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('ralt:m2:1'), leg2v2Id]
  );
  await tx.query(
    `INSERT INTO traffic_observations (id, jurisdiction_code, corridor_label, congestion_level, delay_multiplier, source, is_simulated, observed_at, expires_at)
     VALUES ($1,'IN-DEMO-01','East Ring Rd Corridor','MODERATE',1.25,'SIMULATED_TRAFFIC_FEED',TRUE,$2,$3)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('traf:east-ring'), addMinutes(SIM_CLOCK, -45), addMinutes(SIM_CLOCK, -15)]
  );
  const tpreqId = deterministicUuid('tpreq:m2:1');
  await tx.query(
    `INSERT INTO traffic_priority_requests (id, care_mission_id, route_leg_id, requesting_user_id, intended_recipient_authority, reference_identifier, corridor_summary, reason, approval_state, requested_at)
     VALUES ($1,$2,$3,$4,'Demo Traffic Control Desk','TPR-DEMO-001','East Ring -> Riverview Approach','Critical transport ETA assistance request (no direct signal control).','ACKNOWLEDGED',$5)
     ON CONFLICT (reference_identifier) DO NOTHING`,
    [tpreqId, SEED_IDS.mission2, leg2v2Id, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -44)]
  );
  await tx.query(
    `INSERT INTO traffic_priority_responses (id, priority_request_id, responding_authority, response_state, reason, reference_identifier, responded_at)
     VALUES ($1,$2,'Demo Traffic Control Desk','ACKNOWLEDGED','Manual corridor monitoring logged.','TPRES-DEMO-001',$3)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('tpres:m2:1'), tpreqId, addMinutes(SIM_CLOCK, -42)]
  );

  // Referral Attempt 1 -> Northgate DECLINED
  const refReq1Id = deterministicUuid('refreq:m2:1');
  const pkt1Id = deterministicUuid('refpkt:m2:1');
  const pkt1v1Id = deterministicUuid('refpktv:m2:1:1');
  const tok1Id = deterministicUuid('reftok:m2:1');
  await tx.query(
    `INSERT INTO referral_requests (id, care_mission_id, sending_organization_id, created_by_user_id, receiving_hospital_id, assigned_ambulance_id, incident_category_code, required_capability_code, clinical_priority_basis, affordability_note, attempt_sequence, status, current_packet_version, capacity_confirmation_state, declined_by_user_id, declined_at, decline_reason_code, decline_explanation, eta_source, is_simulated_eta, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$7,$8,'ROAD_TRAUMA','CRITICAL_CARE','Trauma transport requiring ED + critical care readiness.','Secondary preference: LOW_COST',1,'DECLINED',1,'CONSTRAINED',$9,$6,'NO_CRITICAL_CARE_BED','All critical care bays occupied at decision time.','SIMULATED_HAVERSINE_FALLBACK',TRUE,$5,$6)
     ON CONFLICT (care_mission_id, attempt_sequence) DO NOTHING`,
    [refReq1Id, SEED_IDS.mission2, SEED_IDS.orgDispatch, SEED_IDS.userClinician1, addMinutes(SIM_CLOCK, -62), addMinutes(SIM_CLOCK, -55), SEED_IDS.hospNorthgate, SEED_IDS.ambC4, SEED_IDS.userHospNorthgate]
  );
  await tx.query(
    `INSERT INTO referral_packets (id, referral_request_id, care_mission_id, latest_version_number, created_at)
     VALUES ($1,$2,$3,1,$4) ON CONFLICT (referral_request_id) DO NOTHING`,
    [pkt1Id, refReq1Id, SEED_IDS.mission2, addMinutes(SIM_CLOCK, -62)]
  );
  await tx.query(
    `INSERT INTO referral_packet_versions (id, referral_packet_id, version_number, information_provenance, authored_by_user_id, summary_payload, change_reason, requires_reacknowledgement, created_at)
     VALUES ($1,$2,1,'CLINICIAN_ENTERED',$3,'{"summary":"Synthetic trauma coordination summary v1 (no real clinical data)."}'::jsonb,'Initial referral submission',TRUE,$4)
     ON CONFLICT (referral_packet_id, version_number) DO NOTHING`,
    [pkt1v1Id, pkt1Id, SEED_IDS.userClinician1, addMinutes(SIM_CLOCK, -62)]
  );
  await tx.query(
    `INSERT INTO referral_tokens (id, public_reference, token_hash, hash_algorithm, referral_request_id, care_mission_id, sending_organization_id, receiving_hospital_id, version_number, token_state, created_at, expires_at)
     VALUES ($1,'REF-DEMO-NG-001',$2,'SHA-256',$3,$4,$5,$6,1,'DECLINED',$7,$8)
     ON CONFLICT (public_reference) DO NOTHING`,
    [tok1Id, hashReferralSecret('demo-secret-ng-001-never-stored'), refReq1Id, SEED_IDS.mission2, SEED_IDS.orgDispatch, SEED_IDS.hospNorthgate, addMinutes(SIM_CLOCK, -62), addMinutes(SIM_CLOCK, -2)]
  );
  await tx.query(
    `INSERT INTO referral_recipients (id, referral_request_id, referral_token_id, hospital_id, department_id, priority_rank, suitability_rationale, recipient_status, sent_at, responded_at)
     VALUES ($1,$2,$3,$4,$5,1,'Evaluated first based on ETA; 0 critical care beds observed.', 'DECLINED', $6, $7)
     ON CONFLICT (referral_request_id, hospital_id) DO NOTHING`,
    [deterministicUuid('refrec:m2:ng'), refReq1Id, tok1Id, SEED_IDS.hospNorthgate, deterministicUuid('dept:HOSP-NORTH-02:ED'), addMinutes(SIM_CLOCK, -62), addMinutes(SIM_CLOCK, -55)]
  );
  await tx.query(
    `INSERT INTO referral_decisions (id, referral_request_id, referral_token_id, hospital_id, decided_by_user_id, acknowledged_version_number, decision, decline_reason_code, reason_detail, decided_at)
     VALUES ($1,$2,$3,$4,$5,1,'DECLINED','NO_CRITICAL_CARE_BED','All critical care bays occupied at decision time.',$6)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('refdec:m2:ng'), refReq1Id, tok1Id, SEED_IDS.hospNorthgate, SEED_IDS.userHospNorthgate, addMinutes(SIM_CLOCK, -55)]
  );

  // Referral Attempt 2 -> Riverview ACCEPTED (version 2 packet!) & HANDOVER_ACKNOWLEDGED
  const refReq2Id = deterministicUuid('refreq:m2:2');
  const pkt2Id = deterministicUuid('refpkt:m2:2');
  const pkt2v1Id = deterministicUuid('refpktv:m2:2:1');
  const pkt2v2Id = deterministicUuid('refpktv:m2:2:2');
  const tok2Id = deterministicUuid('reftok:m2:2');
  await tx.query(
    `INSERT INTO referral_requests (id, care_mission_id, sending_organization_id, created_by_user_id, receiving_hospital_id, assigned_ambulance_id, incident_category_code, required_capability_code, clinical_priority_basis, affordability_note, attempt_sequence, status, current_packet_version, capacity_confirmation_state, capacity_confirmation_source, capacity_confirmed_at, accepted_by_user_id, accepted_at, receiving_instructions, arrival_status, eta_source, is_simulated_eta, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$7,$8,'ROAD_TRAUMA','CRITICAL_CARE','Clinical capability + verified 5 critical care beds prioritized over cost.','Low-cost band aligns as secondary bonus.',2,'HANDOVER_ACKNOWLEDGED',2,'CONFIRMED_AVAILABLE','VERIFIED_CAPACITY_OBSERVATION',$5,$9,$5,'ED Bay 3 reserved pending arrival; packet v2 acknowledged.','HANDOVER_COMPLETED','SIMULATED_HAVERSINE_FALLBACK',TRUE,$5,$6)
     ON CONFLICT (care_mission_id, attempt_sequence) DO NOTHING`,
    [refReq2Id, SEED_IDS.mission2, SEED_IDS.orgDispatch, SEED_IDS.userClinician1, addMinutes(SIM_CLOCK, -52), addMinutes(SIM_CLOCK, -10), SEED_IDS.hospRiverview, SEED_IDS.ambC4, SEED_IDS.userHospRiverview]
  );
  await tx.query(
    `INSERT INTO referral_packets (id, referral_request_id, care_mission_id, latest_version_number, created_at)
     VALUES ($1,$2,$3,2,$4) ON CONFLICT (referral_request_id) DO NOTHING`,
    [pkt2Id, refReq2Id, SEED_IDS.mission2, addMinutes(SIM_CLOCK, -52)]
  );
  await tx.query(
    `INSERT INTO referral_packet_versions (id, referral_packet_id, version_number, information_provenance, authored_by_user_id, summary_payload, change_reason, requires_reacknowledgement, created_at)
     VALUES
       ($1,$3,1,'CLINICIAN_ENTERED',$4,'{"summary":"Synthetic trauma coordination summary v1."}'::jsonb,'Initial referral to Riverview',TRUE,$5),
       ($2,$3,2,'CLINICIAN_ENTERED',$4,'{"summary":"Updated handover ETA and escort notes v2."}'::jsonb,'Revised ETA & arrival notes — requires fresh hospital ack',TRUE,$6)
     ON CONFLICT (referral_packet_id, version_number) DO NOTHING`,
    [pkt2v1Id, pkt2v2Id, pkt2Id, SEED_IDS.userClinician1, addMinutes(SIM_CLOCK, -52), addMinutes(SIM_CLOCK, -48)]
  );
  await tx.query(
    `INSERT INTO referral_authorship_records (id, referral_packet_version_id, clinician_id, authorship_role, signed_at)
     VALUES ($1,$2,$3,'PRIMARY_AUTHOR',$4) ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('rauth:m2:v2'), pkt2v2Id, SEED_IDS.clinician1, addMinutes(SIM_CLOCK, -48)]
  );
  await tx.query(
    `INSERT INTO referral_review_records (id, referral_packet_version_id, reviewer_user_id, review_outcome, review_note, reviewed_at)
     VALUES ($1,$2,$3,'APPROVED','Clinician author reviewed packet v2 before acceptance.',$4) ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('rrev:m2:v2'), pkt2v2Id, SEED_IDS.userClinician1, addMinutes(SIM_CLOCK, -47)]
  );
  await tx.query(
    `INSERT INTO referral_tokens (id, public_reference, token_hash, hash_algorithm, referral_request_id, care_mission_id, sending_organization_id, receiving_hospital_id, version_number, token_state, created_at, expires_at)
     VALUES ($1,'REF-DEMO-RV-002',$2,'SHA-256',$3,$4,$5,$6,2,'HANDOVER_ACKNOWLEDGED',$7,$8)
     ON CONFLICT (public_reference) DO NOTHING`,
    [tok2Id, hashReferralSecret('demo-secret-rv-002-never-stored'), refReq2Id, SEED_IDS.mission2, SEED_IDS.orgDispatch, SEED_IDS.hospRiverview, addMinutes(SIM_CLOCK, -48), addMinutes(SIM_CLOCK, 120)]
  );
  await tx.query(
    `INSERT INTO referral_recipients (id, referral_request_id, referral_token_id, hospital_id, department_id, priority_rank, suitability_rationale, affordability_secondary_note, recipient_status, sent_at, responded_at)
     VALUES ($1,$2,$3,$4,$5,1,'Verified tertiary critical care capability and 5 available beds.','LOW_COST band secondary bonus.','HANDOVER_ACKNOWLEDGED',$6,$7)
     ON CONFLICT (referral_request_id, hospital_id) DO NOTHING`,
    [deterministicUuid('refrec:m2:rv'), refReq2Id, tok2Id, SEED_IDS.hospRiverview, deterministicUuid('dept:HOSP-RIVER-03:ED'), addMinutes(SIM_CLOCK, -48), addMinutes(SIM_CLOCK, -44)]
  );
  await tx.query(
    `INSERT INTO referral_decisions (id, referral_request_id, referral_token_id, hospital_id, decided_by_user_id, acknowledged_version_number, decision, conditions_note, decided_at)
     VALUES ($1,$2,$3,$4,$5,2,'ACCEPTED','ED Bay 3 reserved pending arrival; packet v2 acknowledged.',$6)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('refdec:m2:rv'), refReq2Id, tok2Id, SEED_IDS.hospRiverview, SEED_IDS.userHospRiverview, addMinutes(SIM_CLOCK, -44)]
  );
  await tx.query(
    `INSERT INTO referral_handover_records (id, care_mission_id, referral_request_id, referral_token_id, receiving_hospital_id, acknowledged_by_user_id, handed_over_by_user_id, handover_status, handover_notes, handed_over_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'ACKNOWLEDGED','Patient handed over at Riverview ED Bay 3 using REF-DEMO-RV-002.',$8)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('handover:m2'), SEED_IDS.mission2, refReq2Id, tok2Id, SEED_IDS.hospRiverview, SEED_IDS.userHospRiverview, SEED_IDS.userCrewC4, addMinutes(SIM_CLOCK, -10)]
  );
  await tx.query(
    `INSERT INTO mission_closures (id, care_mission_id, closure_type, closed_by_user_id, closure_evidence_ref, summary, closed_at)
     VALUES ($1,$2,'HANDOVER_COMPLETED',$3,'HANDOVER:REF-DEMO-RV-002','Completed following Northgate decline and Riverview accepted handover.',$4)
     ON CONFLICT (care_mission_id) DO NOTHING`,
    [deterministicUuid('closure:m2'), SEED_IDS.mission2, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -5)]
  );

  // ===========================================================================
  // SCENARIO 3: Rural landmark-only location & offline sync deduplication
  // ===========================================================================
  const loc3Id = deterministicUuid('loc:msn-3');
  const req3Id = deterministicUuid('req:msn-3');
  await tx.query(
    `INSERT INTO incident_location_records (id, tenant_id, location_label, village_or_locality, landmark_description, jurisdiction_code, latitude, longitude, coordinate_accuracy_meters, location_confidence, location_source, is_rural_area, captured_at)
     VALUES ($1,$2,'Kaveri Hamlet (Landmark Only) [DEMO]','Kaveri North Village','Behind Old Banyan Water Tank near Bus Stop 4','IN-DEMO-01',NULL,NULL,NULL,'NONE','LANDMARK_ONLY',TRUE,$3)
     ON CONFLICT (id) DO NOTHING`,
    [loc3Id, SEED_IDS.tenantDemo, addMinutes(SIM_CLOCK, -70)]
  );
  await tx.query(
    `INSERT INTO emergency_requests (id, tenant_id, request_ref, requester_user_id, patient_profile_id, incident_category_id, location_record_id, request_source, reported_severity, severity_source, request_status, operational_notes, is_demo, data_origin, requested_at, created_at)
     VALUES ($1,$2,'REQ-DEMO-003',$3,$4,$5,$6,'OFFLINE_RELAY','MODERATE','CALLER_REPORTED','LINKED_TO_MISSION','Scenario 3: Rural landmark location with no GPS and queued offline events.',TRUE,'simulation',$7,$7)
     ON CONFLICT (request_ref) DO NOTHING`,
    [req3Id, SEED_IDS.tenantDemo, SEED_IDS.userPatient2, SEED_IDS.patient2, deterministicUuid('inc-cat:GENERAL_EMERGENCY'), loc3Id, addMinutes(SIM_CLOCK, -70)]
  );
  await tx.query(
    `INSERT INTO care_missions (id, tenant_id, mission_code, emergency_request_id, patient_profile_id, location_record_id, service_zone_id, source, jurisdiction_code, current_state, created_by_user_id, responsible_dispatcher_id, data_origin, is_demo, created_at, updated_at)
     VALUES ($1,$2,'MSN-DEMO-003',$3,$4,$5,$6,'OFFLINE_RELAY','IN-DEMO-01','TRANSPORTING',$7,$8,'simulation',TRUE,$9,$10)
     ON CONFLICT (mission_code) DO NOTHING`,
    [SEED_IDS.mission3, SEED_IDS.tenantDemo, req3Id, SEED_IDS.patient2, loc3Id, SEED_IDS.zoneRural, SEED_IDS.userPatient2, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -70), addMinutes(SIM_CLOCK, -25)]
  );
  await tx.query(
    `INSERT INTO ambulance_assignments (id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status, is_override, assigned_at, acknowledged_at)
     VALUES ($1,$2,$3,$4,'TRANSPORTING',FALSE,$5,$6) ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('assign:m3:h1'), SEED_IDS.mission3, SEED_IDS.ambH1, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -65), addMinutes(SIM_CLOCK, -62)]
  );

  // Idempotency + Offline Sync Batch (duplicate pickup event submitted twice!)
  await tx.query(
    `INSERT INTO event_idempotency_records (id, tenant_id, idempotency_key, event_scope, original_event_id, result_entity_type, result_entity_id, first_received_at)
     VALUES ($1,$2,'idem-rural-pickup-001','MISSION_EVENT','cli-ev-101','care_mission',$3,$4)
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
    [deterministicUuid('idem:rural-pickup'), SEED_IDS.tenantDemo, SEED_IDS.mission3, addMinutes(SIM_CLOCK, -30)]
  );
  const batchId = deterministicUuid('syncbatch:m3');
  await tx.query(
    `INSERT INTO offline_sync_batches (id, tenant_id, submitted_by_user_id, ambulance_id, device_reference, batch_status, events_submitted, events_applied, events_deduplicated, events_conflicted, received_at)
     VALUES ($1,$2,$3,$4,'DEV-RURAL-H1-01','PARTIAL_CONFLICT',2,1,1,1,$5) ON CONFLICT (id) DO NOTHING`,
    [batchId, SEED_IDS.tenantDemo, SEED_IDS.userOpHorizonMgr, SEED_IDS.ambH1, addMinutes(SIM_CLOCK, -25)]
  );
  await tx.query(
    `INSERT INTO offline_sync_events (id, batch_id, care_mission_id, client_event_id, idempotency_key, event_type, payload, event_occurred_at, server_received_at, sync_state)
     VALUES
       ($1,$3,$4,'cli-ev-101','idem-rural-pickup-001','PATIENT_PICKED_UP','{"landmark":"Old Banyan Water Tank"}'::jsonb,$5,$6,'APPLIED'),
       ($2,$3,$4,'cli-ev-101-retry','idem-rural-pickup-001','PATIENT_PICKED_UP','{"landmark":"Old Banyan Water Tank"}'::jsonb,$5,$7,'DEDUPLICATED')
     ON CONFLICT (batch_id, client_event_id) DO NOTHING`,
    [deterministicUuid('syncev:m3:1'), deterministicUuid('syncev:m3:2'), batchId, SEED_IDS.mission3, addMinutes(SIM_CLOCK, -42), addMinutes(SIM_CLOCK, -30), addMinutes(SIM_CLOCK, -25)]
  );
  await tx.query(
    `INSERT INTO synchronization_conflicts (id, offline_sync_event_id, care_mission_id, conflict_type, server_state_snapshot, client_payload_snapshot, resolution_status, detected_at)
     VALUES ($1,$2,$3,'DUPLICATE_EXCLUSIVE_ACTION','{"state":"TRANSPORTING"}'::jsonb,'{"event":"PATIENT_PICKED_UP"}'::jsonb,'PENDING_HUMAN_REVIEW',$4)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('syncconf:m3:1'), deterministicUuid('syncev:m3:2'), SEED_IDS.mission3, addMinutes(SIM_CLOCK, -25)]
  );

  // ===========================================================================
  // SCENARIO 4: No eligible resource (all nearby fail mandatory gates -> escalated)
  // ===========================================================================
  const loc4Id = deterministicUuid('loc:msn-4');
  const req4Id = deterministicUuid('req:msn-4');
  await tx.query(
    `INSERT INTO incident_location_records (id, tenant_id, location_label, landmark_description, jurisdiction_code, latitude, longitude, coordinate_accuracy_meters, location_confidence, location_source, is_rural_area, captured_at)
     VALUES ($1,$2,'North Sector Highway Mile 19 [DEMO]','Near Toll Plaza South','IN-DEMO-01',13.0600,77.5780,25,'MEDIUM','CALLER_PIN',TRUE,$3)
     ON CONFLICT (id) DO NOTHING`,
    [loc4Id, SEED_IDS.tenantDemo, addMinutes(SIM_CLOCK, -12)]
  );
  await tx.query(
    `INSERT INTO emergency_requests (id, tenant_id, request_ref, requester_user_id, incident_category_id, location_record_id, request_source, reported_severity, severity_source, request_status, operational_notes, is_demo, data_origin, requested_at, created_at)
     VALUES ($1,$2,'REQ-DEMO-004',$3,$4,$5,'CALL_CENTER','CRITICAL','DISPATCHER_RECORDED','LINKED_TO_MISSION','Scenario 4: All nearby resources excluded; escalated without auto-dispatch.',TRUE,'simulation',$6,$6)
     ON CONFLICT (request_ref) DO NOTHING`,
    [req4Id, SEED_IDS.tenantDemo, SEED_IDS.userDispatcher, deterministicUuid('inc-cat:ROAD_TRAUMA'), loc4Id, addMinutes(SIM_CLOCK, -12)]
  );
  await tx.query(
    `INSERT INTO care_missions (id, tenant_id, mission_code, emergency_request_id, location_record_id, service_zone_id, source, jurisdiction_code, current_state, created_by_user_id, responsible_dispatcher_id, data_origin, is_demo, created_at, updated_at)
     VALUES ($1,$2,'MSN-DEMO-004',$3,$4,$5,'CALL_CENTER','IN-DEMO-01','ESCALATED_NO_ELIGIBLE_RESOURCE',$6,$6,'simulation',TRUE,$7,$7)
     ON CONFLICT (mission_code) DO NOTHING`,
    [SEED_IDS.mission4, SEED_IDS.tenantDemo, req4Id, loc4Id, SEED_IDS.zoneRural, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -12)]
  );
  const rec4Id = deterministicUuid('rec:msn-4');
  await tx.query(
    `INSERT INTO ambulance_recommendations (id, care_mission_id, rule_set_id, requested_by_user_id, eligible_count, excluded_count, has_no_eligible_resource, escalation_required, ranking_weights, explanation_summary, evaluated_at)
     VALUES ($1,$2,$3,$4,0,2,TRUE,TRUE,'{"roadEta":0.4,"capabilityFit":0.25,"freshness":0.2,"coverageImpact":0.15}'::jsonb,'No eligible rural resource passed mandatory gates (AMB-M5 OUT_OF_SERVICE, AMB-H1 already TRANSPORTING). Escalated to authorized supervisor.',$5)
     ON CONFLICT (id) DO NOTHING`,
    [rec4Id, SEED_IDS.mission4, ruleSetId, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -10)]
  );
  await tx.query(
    `INSERT INTO recommendation_candidates (id, recommendation_id, ambulance_id, is_eligible, rank_position, readiness_freshness_state, exclusion_reason)
     VALUES
       ($1,$3,$4,FALSE,NULL,'STALE','Excluded: AMB-M5 is OUT_OF_SERVICE with stale readiness.'),
       ($2,$3,$5,FALSE,NULL,'REPORTED','Excluded: AMB-H1 is currently TRANSPORTING on MSN-DEMO-003.')
     ON CONFLICT (recommendation_id, ambulance_id) DO NOTHING`,
    [deterministicUuid('cand:m4:m5'), deterministicUuid('cand:m4:h1'), rec4Id, SEED_IDS.ambM5, SEED_IDS.ambH1]
  );

  // ===========================================================================
  // SCENARIO 5: Repeated operator decline pattern monitoring (flag only, no auto-suspend)
  // ===========================================================================
  const thresholdId = deterministicUuid('pdpt:horizon-24h');
  await tx.query(
    `INSERT INTO provider_decline_policy_thresholds (id, tenant_id, policy_name, window_hours, review_threshold_declines, auto_suspend_allowed, is_active, created_at)
     VALUES ($1,$2,'Operator 24h Decline Review Threshold',24,3,FALSE,TRUE,$3)
     ON CONFLICT (tenant_id, policy_name) DO NOTHING`,
    [thresholdId, SEED_IDS.tenantDemo, addMinutes(SIM_CLOCK, -1440)]
  );
  await tx.query(
    `INSERT INTO provider_decline_reviews (id, tenant_id, operator_id, threshold_id, window_start, window_end, decline_count, reason_code_breakdown, operator_acknowledgement_status, admin_review_state, review_note, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,4,'{"OPERATOR_UNAVAILABLE":2,"MECHANICAL_ISSUE":1,"MISSING_REQUIRED_EQUIPMENT":1}'::jsonb,'PENDING','FLAGGED_FOR_REVIEW','Horizon Lifeline Fleet recorded 4 declines in 24h (threshold: 3). Flagged for human admin review; no automatic suspension performed.',$6,$6)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('pdr:horizon-24h'), SEED_IDS.tenantDemo, SEED_IDS.opHorizon, thresholdId, addMinutes(SIM_CLOCK, -1440), SIM_CLOCK]
  );

  // ===========================================================================
  // Append-only Mission Events, Notifications & Audit Events
  // ===========================================================================
  const missionEvents = [
    [deterministicUuid('mev:m1:1'), SEED_IDS.mission1, 'MISSION_CREATED', SEED_IDS.userPatient1, 'PATIENT', 'idem-m1-create', -18, false],
    [deterministicUuid('mev:m1:2'), SEED_IDS.mission1, 'RECOMMENDATION_EVALUATED', SEED_IDS.userDispatcher, 'DISPATCHER', 'idem-m1-rec', -15, false],
    [deterministicUuid('mev:m1:3'), SEED_IDS.mission1, 'AMBULANCE_ASSIGNED_BY_HUMAN', SEED_IDS.userDispatcher, 'DISPATCHER', 'idem-m1-assign', -14, false],
    [deterministicUuid('mev:m2:1'), SEED_IDS.mission2, 'REFERRAL_DECLINED_NORTHGATE', SEED_IDS.userHospNorthgate, 'HOSPITAL', 'idem-m2-decl', -55, false],
    [deterministicUuid('mev:m2:2'), SEED_IDS.mission2, 'REFERRAL_ACCEPTED_RIVERVIEW_V2', SEED_IDS.userHospRiverview, 'HOSPITAL', 'idem-m2-acc', -44, false],
    [deterministicUuid('mev:m2:3'), SEED_IDS.mission2, 'HANDOVER_ACKNOWLEDGED', SEED_IDS.userHospRiverview, 'HOSPITAL', 'idem-m2-ho', -10, false],
    [deterministicUuid('mev:m3:1'), SEED_IDS.mission3, 'PATIENT_PICKED_UP', SEED_IDS.userOpHorizonMgr, 'AMBULANCE_CREW', 'idem-rural-pickup-001', -42, true],
    [deterministicUuid('mev:m4:1'), SEED_IDS.mission4, 'ESCALATED_NO_ELIGIBLE_RESOURCE', SEED_IDS.userDispatcher, 'DISPATCHER', 'idem-m4-esc', -10, false],
  ] as const;

  for (const [evId, mId, type, actor, role, idemKey, offsetMin, offline] of missionEvents) {
    await tx.query(
      `INSERT INTO mission_events (id, care_mission_id, event_type, actor_user_id, actor_role, idempotency_key, event_occurred_at, received_at, is_offline_origin)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO NOTHING`,
      [evId, mId, type, actor, role, idemKey, addMinutes(SIM_CLOCK, offsetMin), offline ? addMinutes(SIM_CLOCK, offsetMin + 12) : addMinutes(SIM_CLOCK, offsetMin), offline]
    );
  }

  // Notifications
  await tx.query(
    `INSERT INTO notification_records (id, tenant_id, recipient_user_id, care_mission_id, channel, event_type, title, body, is_read, created_at)
     VALUES
       ($1,$4,$5,$6,'IN_APP','ASSIGNMENT_OFFERED','Ambulance Assigned','Dispatch assigned unit AMB-C3 to your request REQ-DEMO-001.',FALSE,$7),
       ($2,$4,$5,$8,'IN_APP','DESTINATION_ACCEPTED','Hospital Confirmed','Riverview Tertiary Center accepted referral REF-DEMO-RV-002 (v2).',TRUE,$9),
       ($3,$4,$10,NULL,'IN_APP','PROVIDER_DECLINE_FLAG','Review Flag Raised','Horizon Lifeline Fleet crossed the 24h decline review threshold (4/3).',FALSE,$7)
     ON CONFLICT (id) DO NOTHING`,
    [
      deterministicUuid('notif:1'), deterministicUuid('notif:2'), deterministicUuid('notif:3'),
      SEED_IDS.tenantDemo, SEED_IDS.userPatient1, SEED_IDS.mission1, SIM_CLOCK,
      SEED_IDS.mission2, addMinutes(SIM_CLOCK, -44), SEED_IDS.userAdmin,
    ]
  );

  // Immutable Audit Events
  const audits = [
    ['aud:1', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'ASSIGNMENT_DECIDED', 'ambulance_assignments', deterministicUuid('assign:m1:c3'), 'Authorized AMB-C3 after excluding AMB-A1 (OOS) and AMB-B2 (stale crew).'],
    ['aud:2', SEED_IDS.userHospNorthgate, 'HOSPITAL', SEED_IDS.orgHospNorthgate, 'REFERRAL_DECLINED', 'referral_requests', refReq1Id, 'Declined with NO_CRITICAL_CARE_BED.'],
    ['aud:3', SEED_IDS.userHospRiverview, 'HOSPITAL', SEED_IDS.orgHospRiverview, 'REFERRAL_ACCEPTED', 'referral_requests', refReq2Id, 'Accepted packet version 2.'],
    ['aud:4', SEED_IDS.userAdmin, 'ADMIN', SEED_IDS.orgAdmin, 'DECLINE_REVIEW_FLAGGED', 'provider_decline_reviews', deterministicUuid('pdr:horizon-24h'), 'Threshold reached; human review required (no auto-suspend).'],
  ] as const;

  for (const [key, actor, role, org, action, entityType, entityId, reason] of audits) {
    await tx.query(
      `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp, received_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'SEED',$10,$10)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(key), SEED_IDS.tenantDemo, actor, role, org, action, entityType, entityId, reason, SIM_CLOCK]
    );
  }
}
