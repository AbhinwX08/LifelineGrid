import type { DatabaseClient } from '../config/database.js';
import { addMinutes, deterministicUuid, hashReferralSecret, SEED_IDS, SIM_CLOCK } from './seed-ids.js';

/**
 * Comprehensive, deterministic, synthetic Tricity (Chandigarh, Panchkula, Mohali)
 * demonstration dataset.
 *
 * SAFETY:
 * - Never runs when NODE_ENV=production.
 * - Never uses real identifiable patient data or live emergency locations.
 * - Triggered explicitly when DEMO_DATASET_PROFILE=tricity (preserving exact core
 *   row-count assertions for existing unit/integration tests!).
 */
export async function seedTricityDataset(tx: DatabaseClient): Promise<{
  zonesAdded: number;
  orgsAdded: number;
  hospitalsAdded: number;
  ambulancesAdded: number;
  missionsAdded: number;
  referralsAdded: number;
}> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Refusing to seed synthetic Tricity dataset in production.');
  }

  // 1. Tricity Service Zones (clearly labelled synthetic reference coordinates)
  const zones = [
    ['ZONE-CHANDIGARH', 'Chandigarh Central [DEMO]', 'URBAN', 3],
    ['ZONE-PANCHKULA', 'Panchkula Sector Belt [DEMO]', 'SEMI_URBAN', 2],
    ['ZONE-MOHALI', 'Mohali Phase Corridor [DEMO]', 'URBAN', 2],
  ] as const;

  for (const [code, name, zType, minUnits] of zones) {
    await tx.query(
      `INSERT INTO ambulance_service_zones (id, tenant_id, zone_code, name, jurisdiction_code, zone_type, min_recommended_active_units, cross_district_support_allowed, created_at)
       VALUES ($1,$2,$3,$4,'IN-DEMO-01',$5,$6,TRUE,$7)
       ON CONFLICT (zone_code) DO NOTHING`,
      [deterministicUuid(`tricity:zone:${code}`), SEED_IDS.tenantDemo, code, name, zType, minUnits, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO hospital_service_zones (id, tenant_id, zone_code, name, jurisdiction_code, created_at)
       VALUES ($1,$2,$3,$4,'IN-DEMO-01',$5)
       ON CONFLICT (zone_code) DO NOTHING`,
      [deterministicUuid(`tricity:hzone:${code}`), SEED_IDS.tenantDemo, `H-${code}`, `Hospital ${name}`, SIM_CLOCK]
    );
  }

  // 2. Five additional synthetic organizations (3 operators, 1 coordination center, 1 suspended operator)
  const orgDefs = [
    ['ORG-TRI-EMS', 'Tricity Rapid EMS [DEMO]', 'AMBULANCE_OPERATOR', 'ACTIVE'],
    ['ORG-SHIV-AMB', 'Shivalik Ambulance Network [DEMO]', 'AMBULANCE_OPERATOR', 'ACTIVE'],
    ['ORG-SUTL-AMB', 'Sutlej Fleet Partners [DEMO]', 'AMBULANCE_OPERATOR', 'UNDER_REVIEW'],
    ['ORG-NORTH-SUSP', 'Northline Suspended Ops [DEMO]', 'AMBULANCE_OPERATOR', 'SUSPENDED'],
    ['ORG-TRI-COORD', 'Tricity Coordination Cell [DEMO]', 'COORDINATION_CENTER', 'ACTIVE'],
  ] as const;

  for (const [code, name, oType, status] of orgDefs) {
    await tx.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,'IN-DEMO-01',$6,TRUE,$7,$7)
       ON CONFLICT (org_code) DO NOTHING`,
      [deterministicUuid(`tricity:org:${code}`), SEED_IDS.tenantDemo, code, name, oType, status, SIM_CLOCK]
    );
  }

  const extraOperators = [
    ['OP-TRI-EMS', 'ORG-TRI-EMS', 'Tricity Rapid EMS [DEMO]', 'AUTHORIZED'],
    ['OP-SHIV-AMB', 'ORG-SHIV-AMB', 'Shivalik Ambulance Network [DEMO]', 'AUTHORIZED'],
    ['OP-SUTL-AMB', 'ORG-SUTL-AMB', 'Sutlej Fleet Partners [DEMO]', 'UNDER_REVIEW'],
    ['OP-NORTH-SUSP', 'ORG-NORTH-SUSP', 'Northline Suspended Ops [DEMO]', 'SUSPENDED'],
  ] as const;

  for (const [opCode, orgCode, opName, authStatus] of extraOperators) {
    await tx.query(
      `INSERT INTO ambulance_operators (id, tenant_id, organization_id, operator_code, operator_name, authorization_status, license_reference, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,$8)
       ON CONFLICT (operator_code) DO NOTHING`,
      [
        deterministicUuid(`tricity:op:${opCode}`),
        SEED_IDS.tenantDemo,
        deterministicUuid(`tricity:org:${orgCode}`),
        opCode,
        opName,
        authStatus,
        `DEMO-LIC-${opCode}`,
        SIM_CLOCK,
      ]
    );
  }

  // 3. Nine additional synthetic hospitals across Chandigarh, Panchkula & Mohali
  const hospDefs = [
    ['H-CHD-16', 'Chandigarh Sector 16 General [DEMO]', 'ZONE-CHANDIGARH', 'GENERAL_HOSPITAL', 30.748, 76.774, 'OPERATIONAL', 'PUBLIC', 'VERIFIED_CURRENT'],
    ['H-CHD-32', 'Chandigarh Sector 32 Tertiary [DEMO]', 'ZONE-CHANDIGARH', 'TERTIARY_CENTER', 30.704, 76.778, 'OPERATIONAL', 'PUBLIC', 'VERIFIED_CURRENT'],
    ['H-CHD-PG', 'Chandigarh Regional Trauma Hub [DEMO]', 'ZONE-CHANDIGARH', 'TRAUMA_CENTER', 30.765, 76.775, 'LIMITED_DIVERSION', 'PUBLIC', 'VERIFIED_CURRENT'],
    ['H-PKL-06', 'Panchkula Civil Care [DEMO]', 'ZONE-PANCHKULA', 'GENERAL_HOSPITAL', 30.695, 76.854, 'OPERATIONAL', 'PUBLIC', 'REPORTED'],
    ['H-PKL-21', 'Panchkula Shivalik Specialty [DEMO]', 'ZONE-PANCHKULA', 'TERTIARY_CENTER', 30.684, 76.866, 'OPERATIONAL', 'MODERATE', 'VERIFIED_CURRENT'],
    ['H-PKL-CH', 'Panchkula Community Clinic [DEMO]', 'ZONE-PANCHKULA', 'COMMUNITY_HEALTH_CENTER', 30.712, 76.842, 'OPERATIONAL', 'PUBLIC', 'STALE'],
    ['H-MOH-66', 'Mohali Phase 6 Emergency [DEMO]', 'ZONE-MOHALI', 'GENERAL_HOSPITAL', 30.728, 76.716, 'OPERATIONAL', 'LOW_COST', 'VERIFIED_CURRENT'],
    ['H-MOH-70', 'Mohali Sector 70 Cardiac Care [DEMO]', 'ZONE-MOHALI', 'TERTIARY_CENTER', 30.698, 76.709, 'OPERATIONAL', 'PREMIUM', 'REPORTED'],
    ['H-MOH-82', 'Mohali Aero Urgent Center [DEMO]', 'ZONE-MOHALI', 'CLINIC', 30.668, 76.742, 'OPERATIONAL', 'MODERATE', 'UNKNOWN'],
  ] as const;

  for (const [code, name, zCode, fType, lat, lng, opStatus, affBand, verState] of hospDefs) {
    const orgId = deterministicUuid(`tricity:hosp-org:${code}`);
    const hospId = deterministicUuid(`tricity:hosp:${code}`);
    const deptId = deterministicUuid(`tricity:dept:${code}:ED`);

    await tx.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'HOSPITAL','IN-DEMO-01','ACTIVE',TRUE,$5,$5)
       ON CONFLICT (org_code) DO NOTHING`,
      [orgId, SEED_IDS.tenantDemo, `ORG-${code}`, name, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO hospitals (id, tenant_id, organization_id, service_zone_id, facility_code, name, facility_type, address_line, jurisdiction_code, latitude, longitude, operating_status, affordability_band, info_source, is_demo, last_updated_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IN-DEMO-01',$9,$10,$11,$12,'DEMO_TRICITY_SYNTHETIC',TRUE,$13,$13)
       ON CONFLICT (facility_code) DO NOTHING`,
      [hospId, SEED_IDS.tenantDemo, orgId, deterministicUuid(`tricity:hzone:${zCode}`), code, name, fType, `${code} Synthetic Sector Rd`, lat, lng, opStatus, affBand, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO hospital_departments (id, hospital_id, department_code, display_name, is_static_capability_listed, is_active)
       VALUES ($1,$2,'EMERGENCY_ED','Emergency Department',TRUE,TRUE)
       ON CONFLICT (hospital_id, department_code) DO NOTHING`,
      [deptId, hospId]
    );

    const mappedCapState = verState === 'VERIFIED_CURRENT' ? 'VERIFIED_CURRENT' : verState === 'REPORTED' ? 'REPORTED' : verState === 'STALE' ? 'STALE' : 'UNKNOWN';
    await tx.query(
      `INSERT INTO facility_capabilities (id, hospital_id, department_id, capability_code, capability_name, capability_category, verification_state, last_verified_at)
       VALUES ($1,$2,$3,'EMERGENCY_ED','Emergency Department','EMERGENCY',$4,$5)
       ON CONFLICT (hospital_id, capability_code) DO NOTHING`,
      [deterministicUuid(`tricity:cap:${code}:ED`), hospId, deptId, mappedCapState, addMinutes(SIM_CLOCK, mappedCapState === 'STALE' ? -1440 : -20)]
    );
    if (fType === 'TERTIARY_CENTER' || fType === 'TRAUMA_CENTER') {
      await tx.query(
        `INSERT INTO facility_capabilities (id, hospital_id, department_id, capability_code, capability_name, capability_category, verification_state, last_verified_at)
         VALUES ($1,$2,$3,'CRITICAL_CARE','Critical Care / ICU','CRITICAL_CARE',$4,$5)
         ON CONFLICT (hospital_id, capability_code) DO NOTHING`,
        [deterministicUuid(`tricity:cap:${code}:CC`), hospId, deptId, mappedCapState, addMinutes(SIM_CLOCK, -20)]
      );
    }

    await tx.query(
      `INSERT INTO trustnet_passports (
         tenant_id, organization_id, resource_id, resource_code, resource_type,
         verification_status, verification_category, evidence_type,
         verified_by_user_id, verification_timestamp, expiry_timestamp, next_check_timestamp,
         source_channel, verification_method, status_reason, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,'HOSPITAL',$5,'HOSPITAL_CAPABILITY','HOSPITAL_CAPABILITY',$6,$7,$8,$8,'SIMULATION','TRICITY_SEED',$9,$10,$10)
       ON CONFLICT (tenant_id, resource_type, resource_id) DO NOTHING`,
      [
        SEED_IDS.tenantDemo,
        orgId,
        hospId,
        code,
        verState,
        SEED_IDS.userAdmin,
        addMinutes(SIM_CLOCK, -20),
        addMinutes(SIM_CLOCK, verState === 'STALE' ? -120 : 180),
        `Synthetic Tricity hospital state: ${verState}.`,
        SIM_CLOCK,
      ]
    );
  }

  // 4. Twenty-seven additional synthetic ambulances across Tricity zones & categories
  const zoneCodes = ['ZONE-CHANDIGARH', 'ZONE-PANCHKULA', 'ZONE-MOHALI'] as const;
  const typeCodes = ['BLS', 'ALS', 'ICU', 'NEONATAL', 'FIRST_RESPONDER'] as const;
  const opCodes = ['OP-TRI-EMS', 'OP-SHIV-AMB', 'OP-SUTL-AMB', 'OP-NORTH-SUSP'] as const;
  const opStatuses = ['AVAILABLE', 'AVAILABLE', 'AVAILABLE', 'TRANSPORTING', 'OUT_OF_SERVICE', 'SUSPENDED'] as const;
  const truthStates = ['VERIFIED_CURRENT', 'VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED'] as const;
  const baseCoords = [
    [30.733, 76.779], // Chandigarh
    [30.694, 76.860], // Panchkula
    [30.704, 76.717], // Mohali
  ] as const;

  for (let i = 1; i <= 27; i += 1) {
    const zIdx = i % 3;
    const zCode = zoneCodes[zIdx]!;
    const tCode = typeCodes[i % typeCodes.length]!;
    const opCode = opCodes[i % 4 === 3 && i > 20 ? 3 : i % 2]!;
    const oStat = opCode === 'OP-NORTH-SUSP' ? 'SUSPENDED' : opStatuses[i % opStatuses.length]!;
    const pState = oStat === 'SUSPENDED' ? 'SUSPENDED' : truthStates[i % truthStates.length]!;
    const rState = pState === 'SUSPENDED' ? 'SUSPENDED_OUT_OF_SERVICE' : pState;
    const vCode = `AMB-TRI-${String(i).padStart(2, '0')}`;
    const ambId = deterministicUuid(`tricity:amb:${vCode}`);
    const lat = baseCoords[zIdx]![0] + (i % 7) * 0.004 - 0.012;
    const lng = baseCoords[zIdx]![1] + (i % 5) * 0.004 - 0.008;

    await tx.query(
      `INSERT INTO ambulances (
         id, tenant_id, operator_id, ambulance_type_id, service_zone_id, vehicle_code, registration_reference,
         operational_status, readiness_state, current_latitude, current_longitude, current_heading_deg,
         location_source, last_location_at, last_verified_at, service_capabilities, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'SIMULATION',$13,$13,$14,TRUE,$13,$13)
       ON CONFLICT (vehicle_code) DO NOTHING`,
      [
        ambId,
        SEED_IDS.tenantDemo,
        deterministicUuid(`tricity:op:${opCode}`),
        deterministicUuid(`amb-type:${tCode}`),
        deterministicUuid(`tricity:zone:${zCode}`),
        vCode,
        `CH-DEMO-${String(3000 + i)}`,
        oStat,
        rState,
        lat,
        lng,
        (i * 37) % 360,
        addMinutes(SIM_CLOCK, -10),
        tCode === 'ALS' || tCode === 'ICU' ? ['CARDIAC_SUPPORT', 'TRAUMA'] : ['BASIC_TRANSPORT'],
      ]
    );

    await tx.query(
      `INSERT INTO trustnet_passports (
         tenant_id, organization_id, resource_id, resource_code, resource_type,
         verification_status, verification_category, evidence_type,
         verified_by_user_id, verification_timestamp, expiry_timestamp, next_check_timestamp,
         source_channel, verification_method, status_reason, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,'AMBULANCE',$5,'CREW_DUTY','CREW_DUTY',$6,$7,$8,$8,'SIMULATION','TRICITY_SEED',$9,$10,$10)
       ON CONFLICT (tenant_id, resource_type, resource_id) DO NOTHING`,
      [
        SEED_IDS.tenantDemo,
        deterministicUuid(`tricity:org:${opCode === 'OP-TRI-EMS' ? 'ORG-TRI-EMS' : opCode === 'OP-SHIV-AMB' ? 'ORG-SHIV-AMB' : opCode === 'OP-SUTL-AMB' ? 'ORG-SUTL-AMB' : 'ORG-NORTH-SUSP'}`),
        ambId,
        vCode,
        pState,
        SEED_IDS.userDispatcher,
        addMinutes(SIM_CLOCK, pState === 'STALE' ? -300 : -20),
        addMinutes(SIM_CLOCK, pState === 'STALE' ? -120 : 120),
        `Synthetic Tricity fleet state: ${pState}.`,
        SIM_CLOCK,
      ]
    );

    await tx.query(
      `INSERT INTO ambulance_equipment (id, ambulance_id, equipment_code, equipment_name, is_mandatory, quantity, operational_condition)
       VALUES ($1,$2,'OXYGEN_CYLINDER','Oxygen Cylinder',TRUE,1,$3)
       ON CONFLICT (ambulance_id, equipment_code) DO NOTHING`,
      [deterministicUuid(`tricity:eq:${vCode}:O2`), ambId, oStat === 'OUT_OF_SERVICE' ? 'DEGRADED' : 'OPERATIONAL']
    );
  }

  // 5. 105 synthetic missions + 90 referrals + 10 family requests + chronological events
  const missionStates = [
    'CREATED',
    'AWAITING_ALLOCATION',
    'RESOURCE_RECOMMENDED',
    'RESOURCE_ASSIGNED',
    'CREW_ACKNOWLEDGED',
    'EN_ROUTE_TO_PATIENT',
    'ON_SCENE',
    'EN_ROUTE_TO_HOSPITAL',
    'FACILITY_COORDINATION_PENDING',
    'FACILITY_ACCEPTED',
    'ARRIVED_AT_HOSPITAL',
    'HANDOVER_IN_PROGRESS',
    'HANDOVER_COMPLETED',
    'MISSION_COMPLETED',
    'MISSION_CANCELLED',
  ] as const;

  const referralStates = [
    'PENDING',
    'ACCEPTED',
    'DECLINED',
    'NEEDS_CLARIFICATION',
    'CAPACITY_UNCONFIRMED',
    'EXPIRED',
    'CANCELLED',
    'SUPERSEDED',
  ] as const;

  const catCodes = ['MEDICAL_EMERGENCY', 'ROAD_INCIDENT', 'CARDIAC_EVENT', 'INJURY', 'GENERAL_EMERGENCY'] as const;
  const hospCodes = hospDefs.map((h) => h[0]);
  let referralsAdded = 0;

  for (let i = 1; i <= 105; i += 1) {
    const zIdx = i % 3;
    const zCode = zoneCodes[zIdx]!;
    const mCode = `CM-TRI-2026-${String(i).padStart(4, '0')}`;
    const mId = deterministicUuid(`tricity:mission:${mCode}`);
    const locId = deterministicUuid(`tricity:loc:${mCode}`);
    const reqId = deterministicUuid(`tricity:req:${mCode}`);
    const mState = missionStates[i % missionStates.length]!;
    const createdOffset = -(105 - i) * 35; // spread realistically over ~2.5 days
    const createdAt = addMinutes(SIM_CLOCK, createdOffset);
    const updatedAt = addMinutes(SIM_CLOCK, createdOffset + 12);
    const catCode = catCodes[i % catCodes.length]!;
    const lat = baseCoords[zIdx]![0] + ((i * 13) % 11) * 0.003;
    const lng = baseCoords[zIdx]![1] + ((i * 7) % 11) * 0.003;

    await tx.query(
      `INSERT INTO incident_location_records (id, tenant_id, location_label, landmark_description, jurisdiction_code, latitude, longitude, location_confidence, location_source, is_rural_area, captured_at)
       VALUES ($1,$2,$3,$4,'IN-DEMO-01',$5,$6,'MEDIUM','SIMULATION',$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [locId, SEED_IDS.tenantDemo, `${zCode} Sector ${(i % 45) + 1} [DEMO]`, `Synthetic Landmark #${i}`, lat, lng, zCode === 'ZONE-PANCHKULA', createdAt]
    );

    await tx.query(
      `INSERT INTO emergency_requests (id, tenant_id, request_ref, requester_user_id, incident_category_id, location_record_id, request_source, reported_severity, severity_source, request_status, is_demo, data_origin, requested_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'SIMULATION','UNSPECIFIED','CALLER_REPORTED','LINKED_TO_MISSION',TRUE,'simulation',$7,$7)
       ON CONFLICT (request_ref) DO NOTHING`,
      [reqId, SEED_IDS.tenantDemo, `REQ-${mCode}`, SEED_IDS.userDispatcher, deterministicUuid(`inc-cat:${catCode}`), locId, createdAt]
    );

    await tx.query(
      `INSERT INTO care_missions (
         id, tenant_id, mission_code, emergency_request_id, location_record_id, service_zone_id,
         source, jurisdiction_code, current_state, created_by_user_id, responsible_dispatcher_id,
         latest_eta_min_seconds, latest_eta_max_seconds, latest_eta_source, latest_eta_is_simulated, latest_eta_updated_at,
         has_active_escalation, active_escalation_category, data_origin, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'SIMULATION','IN-DEMO-01',$7,$8,$8,480,720,'SIMULATED_HAVERSINE_FALLBACK',TRUE,$9,$10,$11,'simulation',TRUE,$12,$9)
       ON CONFLICT (mission_code) DO NOTHING`,
      [
        mId,
        SEED_IDS.tenantDemo,
        mCode,
        reqId,
        locId,
        deterministicUuid(`tricity:zone:${zCode}`),
        mState,
        SEED_IDS.userDispatcher,
        updatedAt,
        i % 13 === 0,
        i % 13 === 0 ? 'OPERATIONAL_DELAY' : null,
        createdAt,
      ]
    );

    // Chronological append-only events (only insert when none exist for this mission so repeated runs stay idempotent!)
    await tx.query(
      `INSERT INTO mission_events (care_mission_id, tenant_id, event_type, actor_role, source, reason, previous_state, new_state, visibility_scope, event_occurred_at)
       SELECT $1,$2,'mission_created','DISPATCHER','SIMULATION','Synthetic Tricity mission intake.',NULL,'CREATED','PUBLIC_STATUS',$3
       WHERE NOT EXISTS (SELECT 1 FROM mission_events WHERE care_mission_id = $1 AND event_type = 'mission_created')`,
      [mId, SEED_IDS.tenantDemo, createdAt]
    );
    await tx.query(
      `INSERT INTO mission_events (care_mission_id, tenant_id, event_type, actor_role, source, reason, previous_state, new_state, visibility_scope, event_occurred_at)
       SELECT $1,$2,'state_updated','DISPATCHER','SIMULATION','Synthetic Tricity lifecycle progression.','CREATED',$3,'CARE_TEAM',$4
       WHERE NOT EXISTS (SELECT 1 FROM mission_events WHERE care_mission_id = $1 AND event_type = 'state_updated')`,
      [mId, SEED_IDS.tenantDemo, mState, updatedAt]
    );

    // Attach 90 referrals covering all states
    if (i <= 90) {
      const hCode = hospCodes[i % hospCodes.length]!;
      const hId = deterministicUuid(`tricity:hosp:${hCode}`);
      const rStat = referralStates[i % referralStates.length]!;
      const refId = deterministicUuid(`tricity:ref:${mCode}`);
      await tx.query(
        `INSERT INTO referral_requests (
           id, care_mission_id, sending_organization_id, created_by_user_id, receiving_hospital_id,
           incident_category_code, required_capability_code, clinical_priority_basis, attempt_sequence,
           status, capacity_confirmation_state, eta_min_seconds, eta_max_seconds, eta_source,
           is_simulated_eta, eta_updated_at, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,'EMERGENCY_ED','Synthetic Tricity referral.',1,$7,$8,480,720,'SIMULATED_HAVERSINE_FALLBACK',TRUE,$9,$9,$10)
         ON CONFLICT (care_mission_id, attempt_sequence) DO NOTHING`,
        [
          refId,
          mId,
          SEED_IDS.orgDispatch,
          SEED_IDS.userDispatcher,
          hId,
          catCode,
          rStat,
          rStat === 'ACCEPTED' && i % 2 === 0 ? 'CONFIRMED_AVAILABLE' : 'UNCONFIRMED',
          createdAt,
          updatedAt,
        ]
      );
      await tx.query(
        `INSERT INTO referral_tokens (public_reference, token_hash, hash_algorithm, referral_request_id, care_mission_id, sending_organization_id, receiving_hospital_id, version_number, token_state, created_at, expires_at)
         VALUES ($1,$2,'SHA-256',$3,$4,$5,$6,1,$7,$8,$9)
         ON CONFLICT (public_reference) DO NOTHING`,
        [
          `REF-TRI-${String(i).padStart(4, '0')}`,
          hashReferralSecret(`tricity-demo-token-${i}-never-plaintext`),
          refId,
          mId,
          SEED_IDS.orgDispatch,
          hId,
          rStat,
          createdAt,
          addMinutes(createdAt, 180),
        ]
      );
      referralsAdded += 1;

      // 10 family second-referral requests
      if (i <= 10) {
        const revStatuses = ['SUBMITTED', 'ACKNOWLEDGED', 'NEEDS_INFORMATION', 'DECLINED', 'CLOSED'] as const;
        await tx.query(
          `INSERT INTO family_referral_requests (
             id, tenant_id, request_reference, care_mission_id, original_referral_id,
             reason_category, explanation, review_status, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,'REQUEST_FOR_INDEPENDENT_REVIEW','Synthetic family request for review.',$6,$7,$8)
           ON CONFLICT (request_reference) DO NOTHING`,
          [
            deterministicUuid(`tricity:fam:${i}`),
            SEED_IDS.tenantDemo,
            `FAM-TRI-${String(i).padStart(3, '0')}`,
            mId,
            refId,
            revStatuses[i % revStatuses.length]!,
            addMinutes(createdAt, 5),
            updatedAt,
          ]
        );
      }
    }
  }

  return {
    zonesAdded: zones.length,
    orgsAdded: orgDefs.length + hospDefs.length,
    hospitalsAdded: hospDefs.length,
    ambulancesAdded: 27,
    missionsAdded: 105,
    referralsAdded,
  };
}
