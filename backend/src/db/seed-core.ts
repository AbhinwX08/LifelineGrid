import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { addMinutes, deterministicUuid, SEED_IDS, SIM_CLOCK } from './seed-ids.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';

export async function seedCoreEntities(tx: DatabaseClient): Promise<void> {
  const demoPasswordHash = await hashPassword(resolveDemoSeedPassword());

  // 1. Tenant (demo-metro)
  await tx.query(
    `INSERT INTO tenants (id, tenant_code, name, jurisdiction_code, status, is_demo, created_at, updated_at)
     VALUES ($1, 'demo-metro', 'Demo Metro Coordination Network [DEMO]', 'IN-DEMO-01', 'ACTIVE', TRUE, $2, $2)
     ON CONFLICT (tenant_code) DO NOTHING`,
    [SEED_IDS.tenantDemo, SIM_CLOCK]
  );

  // 2. Organizations (Admin, Coordination Center, 2 Operators, 6 Hospitals)
  const organizations = [
    [SEED_IDS.orgAdmin, 'ORG-ADMIN', 'Lifeline Grid Platform Admin [DEMO]', 'PLATFORM_ADMIN'],
    [SEED_IDS.orgDispatch, 'ORG-COORD', 'Metro Emergency Coordination Center [DEMO]', 'COORDINATION_CENTER'],
    [SEED_IDS.orgOpMetro, 'ORG-OP-METRO', 'Metro EMS Ambulance Services [DEMO]', 'AMBULANCE_OPERATOR'],
    [SEED_IDS.orgOpHorizon, 'ORG-OP-HORIZON', 'Horizon Lifeline Fleet [DEMO]', 'AMBULANCE_OPERATOR'],
    [SEED_IDS.orgHospCity, 'ORG-HOSP-CITY', 'City Central Medical Center [DEMO]', 'HOSPITAL'],
    [SEED_IDS.orgHospNorthgate, 'ORG-HOSP-NORTHGATE', 'Northgate General Hospital [DEMO]', 'HOSPITAL'],
    [SEED_IDS.orgHospRiverview, 'ORG-HOSP-RIVERVIEW', 'Riverview Tertiary Center [DEMO]', 'HOSPITAL'],
    [SEED_IDS.orgHospEastvale, 'ORG-HOSP-EASTVALE', 'Eastvale Trauma Institute [DEMO]', 'HOSPITAL'],
    [SEED_IDS.orgHospGreenfield, 'ORG-HOSP-GREENFIELD', 'Greenfield Community Health Center [DEMO]', 'HOSPITAL'],
    [SEED_IDS.orgHospOakridge, 'ORG-HOSP-OAKRIDGE', 'Oakridge Urgent Care Clinic [DEMO]', 'HOSPITAL'],
  ] as const;

  for (const [id, code, name, type] of organizations) {
    await tx.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status, contact_reference, is_demo, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'IN-DEMO-01', 'ACTIVE', $6, TRUE, $7, $7)
       ON CONFLICT (org_code) DO NOTHING`,
      [id, SEED_IDS.tenantDemo, code, name, type, `demo-ext-${code.toLowerCase()}`, SIM_CLOCK]
    );
  }

  // 3. Roles (6 distinct dashboard roles)
  const roles = [
    ['PATIENT', 'Patient / Caller', 'Tracks own emergency requests, mission status, and accepted hospital referral.', 'dashboard-patient'],
    ['DISPATCHER', 'Dispatcher', 'Reviews active mission queue, eligibility, TRUSTNET evidence, assignments, and overrides.', 'dashboard-dispatcher'],
    ['AMBULANCE_CREW', 'Ambulance / Crew', 'Manages readiness checklists, assigned missions, accept/decline decisions, and journey updates.', 'dashboard-ambulance'],
    ['HOSPITAL', 'Hospital Staff', 'Maintains availability, reviews incoming referral tokens, decides referrals, acknowledges handover.', 'dashboard-hospital'],
    ['CLINICIAN', 'Clinician / Referral Author', 'Prepares, reviews, versions, and authorises referral packets within granted scope.', 'dashboard-clinician'],
    ['ADMIN', 'Administrator', 'Oversees tenants, orgs, policies, zones, decline reviews, audits, and analytics.', 'dashboard-admin'],
  ] as const;

  for (const [code, name, desc, scope] of roles) {
    await tx.query(
      `INSERT INTO roles (id, code, name, description, dashboard_scope)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`role:${code}`), code, name, desc, scope]
    );
  }

  // 4. Permissions
  const permissions = [
    ['mission:read:own', 'missions', 'Read own Care Mission summary'],
    ['mission:read:all', 'missions', 'Read all tenant Care Missions'],
    ['mission:create', 'missions', 'Create emergency request / mission'],
    ['mission:close', 'missions', 'Close Care Mission with evidence or exception'],
    ['fleet:read', 'fleet', 'Read fleet inventory and readiness'],
    ['fleet:update:own', 'fleet', 'Update own ambulance status and checklists'],
    ['trustnet:read', 'trustnet', 'Inspect TRUSTNET resource evidence'],
    ['trustnet:verify', 'trustnet', 'Record verification evidence and freshness checks'],
    ['allocation:evaluate', 'allocation', 'Run eligibility-first recommendation evaluations'],
    ['assignment:decide', 'allocation', 'Authorise human ambulance assignment or override'],
    ['assignment:respond', 'allocation', 'Accept or decline assigned mission with reason'],
    ['facility:read', 'hospitals', 'View hospitals, capabilities, and capacity'],
    ['facility:update:own', 'hospitals', 'Update own facility availability observations'],
    ['referral:author', 'referrals', 'Author and version clinical referral packets'],
    ['referral.review', 'referrals', 'Review referral packet versions'],
    ['referral:decide', 'referrals', 'Accept, decline, or request clarification on referrals'],
    ['handover:acknowledge', 'referrals', 'Acknowledge patient handover at receiving facility'],
    ['sync:submit', 'sync', 'Submit offline sync event batches'],
    ['audit:read', 'audit', 'Read immutable audit event history'],
    ['policy:manage', 'admin', 'Configure verification and decline-monitoring policies'],
  ] as const;

  for (const [code, domain, desc] of permissions) {
    await tx.query(
      `INSERT INTO permissions (id, code, domain, description)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`perm:${code}`), code, domain, desc]
    );
  }

  const rolePermMap: Record<string, string[]> = {
    PATIENT: ['mission:read:own', 'mission:create'],
    DISPATCHER: [
      'mission:read:all',
      'mission:create',
      'mission:close',
      'fleet:read',
      'trustnet:read',
      'allocation:evaluate',
      'assignment:decide',
      'facility:read',
      'sync:submit',
    ],
    AMBULANCE_CREW: [
      'fleet:read',
      'fleet:update:own',
      'trustnet:read',
      'assignment:respond',
      'sync:submit',
    ],
    HOSPITAL: [
      'facility:read',
      'facility:update:own',
      'referral:decide',
      'handover:acknowledge',
    ],
    CLINICIAN: ['mission:read:all', 'facility:read', 'referral:author', 'referral.review'],
    ADMIN: permissions.map(([code]) => code),
  };

  for (const [roleCode, permCodes] of Object.entries(rolePermMap)) {
    for (const permCode of permCodes) {
      await tx.query(
        `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [deterministicUuid(`role:${roleCode}`), deterministicUuid(`perm:${permCode}`)]
      );
    }
  }

  // 5. Demo Users (12 fictional accounts covering all 6 dashboards)
  const users = [
    [SEED_IDS.userAdmin, 'admin@demo.lifeline.test', 'Admin Arjun Rao [DEMO]', 'ADMIN', SEED_IDS.orgAdmin, 'Platform Coordinator'],
    [SEED_IDS.userDispatcher, 'dispatch.maya@demo.lifeline.test', 'Dispatcher Maya Nair [DEMO]', 'DISPATCHER', SEED_IDS.orgDispatch, 'Senior Dispatcher'],
    [SEED_IDS.userPatient1, 'patient.kiran@demo.lifeline.test', 'Kiran Desai [DEMO]', 'PATIENT', null, null],
    [SEED_IDS.userPatient2, 'patient.meera@demo.lifeline.test', 'Meera Joshi [DEMO]', 'PATIENT', null, null],
    [SEED_IDS.userCrewA1, 'crew.a1@demo.lifeline.test', 'Ravi Sharma [DEMO]', 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'Driver-EMT'],
    [SEED_IDS.userCrewB2, 'crew.b2@demo.lifeline.test', 'Sonia Patel [DEMO]', 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'Paramedic'],
    [SEED_IDS.userCrewC3, 'crew.c3@demo.lifeline.test', 'Vikram Verma [DEMO]', 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'Crew Lead'],
    [SEED_IDS.userCrewC4, 'crew.c4@demo.lifeline.test', 'Anita Menon [DEMO]', 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'Critical Care Nurse'],
    [SEED_IDS.userOpHorizonMgr, 'ops.horizon@demo.lifeline.test', 'Rohan Kulkarni [DEMO]', 'AMBULANCE_CREW', SEED_IDS.orgOpHorizon, 'Fleet Supervisor'],
    [SEED_IDS.userHospNorthgate, 'ed.northgate@demo.lifeline.test', 'Desk Coordinator Northgate [DEMO]', 'HOSPITAL', SEED_IDS.orgHospNorthgate, 'ED Coordinator'],
    [SEED_IDS.userHospRiverview, 'ed.riverview@demo.lifeline.test', 'Dr. Priya Iyer [DEMO]', 'HOSPITAL', SEED_IDS.orgHospRiverview, 'Duty Physician'],
    [SEED_IDS.userClinician1, 'clinician.sanjay@demo.lifeline.test', 'Dr. Sanjay Kapoor [DEMO]', 'CLINICIAN', SEED_IDS.orgHospCity, 'Emergency Physician'],
  ] as const;

  for (const [id, email, name, roleCode, orgId, jobTitle] of users) {
    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', TRUE, $7, $7)
       ON CONFLICT (email) DO NOTHING`,
      [id, SEED_IDS.tenantDemo, email, `+91-00000-${id.slice(-4)}`, name, demoPasswordHash, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, granted_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING`,
      [deterministicUuid(`ur:${email}:${roleCode}`), id, deterministicUuid(`role:${roleCode}`), orgId, SEED_IDS.userAdmin, SIM_CLOCK]
    );
    if (orgId) {
      await tx.query(
        `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, job_title, joined_at)
         VALUES ($1, $2, $3, 'ACTIVE', $4, $5)
         ON CONFLICT (organization_id, user_id) DO NOTHING`,
        [deterministicUuid(`mem:${email}:${orgId}`), orgId, id, jobTitle, SIM_CLOCK]
      );
    }
  }

  // 6. Patient Profiles & Emergency Contacts (minimal data only — NO Aadhaar)
  await tx.query(
    `INSERT INTO patient_profiles (id, tenant_id, user_id, patient_ref_code, display_name, contact_reference, preferred_language, coordination_notes, affordability_preference, is_demo, created_at, updated_at)
     VALUES
       ($1, $3, $4, 'PAT-DEMO-001', 'Kiran Desai [DEMO]', 'demo-call-pat-001', 'en', 'Prefers English updates.', 'PUBLIC', TRUE, $6, $6),
       ($2, $3, $5, 'PAT-DEMO-002', 'Meera Joshi [DEMO]', 'demo-call-pat-002', 'hi', 'Landmark-assisted rural caller.', 'LOW_COST', TRUE, $6, $6)
     ON CONFLICT (patient_ref_code) DO NOTHING`,
    [SEED_IDS.patient1, SEED_IDS.patient2, SEED_IDS.tenantDemo, SEED_IDS.userPatient1, SEED_IDS.userPatient2, SIM_CLOCK]
  );

  await tx.query(
    `INSERT INTO emergency_contacts (id, patient_profile_id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at)
     VALUES
       ($1, $3, 'Neha Desai [DEMO]', 'Spouse', 'demo-ec-001', 'en', TRUE, $5),
       ($2, $4, 'Amit Joshi [DEMO]', 'Brother', 'demo-ec-002', 'hi', TRUE, $5)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('ec:1'), deterministicUuid('ec:2'), SEED_IDS.patient1, SEED_IDS.patient2, SIM_CLOCK]
  );

  // 7. Incident Categories
  const categories = [
    ['CARDIAC_EVENT', 'Suspected Cardiac Event', 'Non-diagnostic caller-reported chest discomfort or cardiac concern.', 'CRITICAL_CARE'],
    ['ROAD_TRAUMA', 'Road Traffic Injury', 'Collision or multi-vehicle trauma transport request.', 'TRAUMA_CARE'],
    ['STROKE_CONCERN', 'Suspected Stroke / Neurological', 'Caller-reported sudden neurological symptoms.', 'EMERGENCY_ED'],
    ['PEDIATRIC_URGENT', 'Pediatric Urgent Request', 'Urgent transport involving a minor.', 'GENERAL_MEDICINE'],
    ['GENERAL_EMERGENCY', 'General Medical Emergency', 'Unspecified urgent emergency transport request.', 'EMERGENCY_ED'],
  ] as const;

  for (const [code, name, desc, cap] of categories) {
    await tx.query(
      `INSERT INTO incident_categories (id, code, display_name, description, requires_capability_code, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`inc-cat:${code}`), code, name, desc, cap]
    );
  }

  // 8. Ambulance Operators, Types & Service Zones
  await tx.query(
    `INSERT INTO ambulance_operators (id, tenant_id, organization_id, operator_code, operator_name, authorization_status, license_reference, contact_reference, is_demo, created_at, updated_at)
     VALUES
       ($1, $3, $4, 'OP-METRO-EMS', 'Metro EMS Ambulance Services [DEMO]', 'AUTHORIZED', 'DEMO-LIC-EMS-101', 'demo-ops-metro', TRUE, $6, $6),
       ($2, $3, $5, 'OP-HORIZON', 'Horizon Lifeline Fleet [DEMO]', 'UNDER_REVIEW', 'DEMO-LIC-EMS-204', 'demo-ops-horizon', TRUE, $6, $6)
     ON CONFLICT (operator_code) DO NOTHING`,
    [SEED_IDS.opMetro, SEED_IDS.opHorizon, SEED_IDS.tenantDemo, SEED_IDS.orgOpMetro, SEED_IDS.orgOpHorizon, SIM_CLOCK]
  );

  const ambTypes = [
    ['FIRST_RESPONDER', 'First Responder Unit', 1, 'Rapid stabilization responder.', ['OXYGEN_PORTABLE']],
    ['BLS', 'Basic Life Support', 2, 'Basic emergency transport ambulance.', ['OXYGEN_CYLINDER', 'FIRST_AID_KIT']],
    ['ALS', 'Advanced Life Support', 3, 'Paramedic-staffed advanced monitoring unit.', ['OXYGEN_CYLINDER', 'DEFIBRILLATOR', 'CARDIAC_MONITOR']],
    ['ICU', 'Mobile ICU', 4, 'Critical care transport ambulance.', ['OXYGEN_CYLINDER', 'DEFIBRILLATOR', 'VENTILATOR', 'CARDIAC_MONITOR']],
    ['NEONATAL', 'Neonatal Transport Unit', 4, 'Specialized incubator transport unit.', ['INCUBATOR', 'OXYGEN_CYLINDER']],
  ] as const;

  for (const [code, name, rank, desc, eq] of ambTypes) {
    await tx.query(
      `INSERT INTO ambulance_types (id, code, display_name, tier_rank, description, required_equipment_codes)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`amb-type:${code}`), code, name, rank, desc, [...eq]]
    );
  }

  const zones = [
    [SEED_IDS.zoneUrban, 'ZONE-URBAN-CENTRAL', 'Urban Central District [DEMO]', 'URBAN', 2],
    [SEED_IDS.zoneSemiUrban, 'ZONE-SEMI-EAST', 'East Corridor District [DEMO]', 'SEMI_URBAN', 1],
    [SEED_IDS.zoneRural, 'ZONE-RURAL-NORTH', 'North Rural Sector [DEMO]', 'RURAL', 1],
  ] as const;

  for (const [id, code, name, type, minUnits] of zones) {
    await tx.query(
      `INSERT INTO ambulance_service_zones (id, tenant_id, zone_code, name, jurisdiction_code, zone_type, min_recommended_active_units, created_at)
       VALUES ($1, $2, $3, $4, 'IN-DEMO-01', $5, $6, $7)
       ON CONFLICT (zone_code) DO NOTHING`,
      [id, SEED_IDS.tenantDemo, code, name, type, minUnits, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO hospital_service_zones (id, tenant_id, zone_code, name, jurisdiction_code, created_at)
       VALUES ($1, $2, $3, $4, 'IN-DEMO-01', $5)
       ON CONFLICT (zone_code) DO NOTHING`,
      [deterministicUuid(`hzone:${code}`), SEED_IDS.tenantDemo, `H-${code}`, `Hospital ${name}`, SIM_CLOCK]
    );
  }

  // 9. Nine Ambulances covering Scenario 1–5 conditions
  const ambulances = [
    // Scenario 1 candidates: A1 closest (OUT_OF_SERVICE), B2 stale crew, C3 eligible winner
    [SEED_IDS.ambA1, SEED_IDS.opMetro, 'ALS', SEED_IDS.zoneUrban, 'AMB-A1', 'DM-01-EM-1001', 'OUT_OF_SERVICE', 'SUSPENDED_OUT_OF_SERVICE', 12.9718, 77.5948, 45, ['CARDIAC_SUPPORT', 'TRAUMA']],
    [SEED_IDS.ambB2, SEED_IDS.opMetro, 'ALS', SEED_IDS.zoneUrban, 'AMB-B2', 'DM-01-EM-1002', 'AVAILABLE', 'STALE', 12.9752, 77.6010, 90, ['CARDIAC_SUPPORT']],
    [SEED_IDS.ambC3, SEED_IDS.opMetro, 'ALS', SEED_IDS.zoneUrban, 'AMB-C3', 'DM-01-EM-1003', 'AVAILABLE', 'VERIFIED_CURRENT', 12.9685, 77.5880, 180, ['CARDIAC_SUPPORT', 'TRAUMA']],
    // Scenario 2 active unit (post-handover back to AVAILABLE / RETURNING)
    [SEED_IDS.ambC4, SEED_IDS.opMetro, 'ICU', SEED_IDS.zoneSemiUrban, 'AMB-C4', 'DM-01-EM-1004', 'AT_RECEIVING_FACILITY', 'VERIFIED_CURRENT', 12.9890, 77.6380, 270, ['CRITICAL_CARE', 'CARDIAC_SUPPORT']],
    // Scenario 3 & 5 Horizon units
    [SEED_IDS.ambH1, SEED_IDS.opHorizon, 'BLS', SEED_IDS.zoneRural, 'AMB-H1', 'DM-01-HL-2001', 'TRANSPORTING', 'REPORTED', 13.0650, 77.5910, 120, ['BASIC_TRANSPORT']],
    [SEED_IDS.ambH2, SEED_IDS.opHorizon, 'ALS', SEED_IDS.zoneSemiUrban, 'AMB-H2', 'DM-01-HL-2002', 'SUSPENDED', 'SUSPENDED_OUT_OF_SERVICE', 12.9810, 77.6200, 0, ['CARDIAC_SUPPORT']],
    [SEED_IDS.ambH3, SEED_IDS.opHorizon, 'BLS', SEED_IDS.zoneUrban, 'AMB-H3', 'DM-01-HL-2003', 'AVAILABLE', 'UNKNOWN', 12.9620, 77.6110, 315, ['BASIC_TRANSPORT']],
    // Additional specialized vehicles (fleet diversity)
    [SEED_IDS.ambM4, SEED_IDS.opMetro, 'NEONATAL', SEED_IDS.zoneUrban, 'AMB-M4', 'DM-01-EM-1005', 'AVAILABLE', 'VERIFIED_CURRENT', 12.9550, 77.5800, 20, ['NEONATAL_CARE']],
    [SEED_IDS.ambM5, SEED_IDS.opMetro, 'FIRST_RESPONDER', SEED_IDS.zoneRural, 'AMB-M5', 'DM-01-EM-1006', 'OUT_OF_SERVICE', 'STALE', 13.0580, 77.5750, 160, ['STABILIZATION']],
  ] as const;

  for (const [id, opId, typeCode, zoneId, vCode, regRef, status, readiness, lat, lng, heading, caps] of ambulances) {
    await tx.query(
      `INSERT INTO ambulances (
         id, tenant_id, operator_id, ambulance_type_id, service_zone_id, vehicle_code, registration_reference,
         operational_status, readiness_state, current_latitude, current_longitude, current_heading_deg,
         location_source, last_location_at, last_verified_at, service_capabilities, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'SIMULATION',$13,$14,$15,TRUE,$13,$13)
       ON CONFLICT (vehicle_code) DO NOTHING`,
      [
        id,
        SEED_IDS.tenantDemo,
        opId,
        deterministicUuid(`amb-type:${typeCode}`),
        zoneId,
        vCode,
        regRef,
        status,
        readiness,
        lat,
        lng,
        heading,
        addMinutes(SIM_CLOCK, -5),
        readiness === 'VERIFIED_CURRENT' ? addMinutes(SIM_CLOCK, -20) : addMinutes(SIM_CLOCK, -360),
        [...caps],
      ]
    );

    // Status history baseline
    await tx.query(
      `INSERT INTO ambulance_status_history (ambulance_id, previous_status, new_status, changed_by_user_id, reason, source, changed_at)
       SELECT $1, NULL, $2, $3, 'Initial synthetic fleet state', 'SEED', $4
       WHERE NOT EXISTS (SELECT 1 FROM ambulance_status_history WHERE ambulance_id = $1)`,
      [id, status, SEED_IDS.userAdmin, addMinutes(SIM_CLOCK, -60)]
    );

    // Location history baseline
    await tx.query(
      `INSERT INTO ambulance_location_history (ambulance_id, latitude, longitude, heading_deg, speed_kph, accuracy_meters, location_source, is_simulated, recorded_at, received_at)
       SELECT $1, $2, $3, $4, 0, 12, 'SIMULATION', TRUE, $5, $5
       WHERE NOT EXISTS (SELECT 1 FROM ambulance_location_history WHERE ambulance_id = $1)`,
      [id, lat, lng, heading, addMinutes(SIM_CLOCK, -5)]
    );

    // Standard equipment for ALS / ICU
    if (typeCode === 'ALS' || typeCode === 'ICU') {
      const items = ['OXYGEN_CYLINDER', 'DEFIBRILLATOR', 'CARDIAC_MONITOR'];
      for (const eqCode of items) {
        await tx.query(
          `INSERT INTO ambulance_equipment (id, ambulance_id, equipment_code, equipment_name, is_mandatory, quantity, operational_condition)
           VALUES ($1, $2, $3, $4, TRUE, 1, $5)
           ON CONFLICT (ambulance_id, equipment_code) DO NOTHING`,
          [
            deterministicUuid(`eq:${vCode}:${eqCode}`),
            id,
            eqCode,
            eqCode.replace(/_/g, ' '),
            vCode === 'AMB-A1' && eqCode === 'DEFIBRILLATOR' ? 'EXPIRED' : 'OPERATIONAL',
          ]
        );
      }
    }
  }

  // Crews & Shifts for key scenario ambulances
  const crewDefs = [
    [SEED_IDS.ambA1, 'CREW-A1', SEED_IDS.userCrewA1, 'Ravi Sharma [DEMO]', 'DRIVER_EMT', 'OFF_DUTY', -600],
    [SEED_IDS.ambB2, 'CREW-B2', SEED_IDS.userCrewB2, 'Sonia Patel [DEMO]', 'PARAMEDIC', 'UNCONFIRMED', -240],
    [SEED_IDS.ambC3, 'CREW-C3', SEED_IDS.userCrewC3, 'Vikram Verma [DEMO]', 'CREW_LEAD', 'ON_DUTY', -20],
    [SEED_IDS.ambC4, 'CREW-C4', SEED_IDS.userCrewC4, 'Anita Menon [DEMO]', 'CRITICAL_CARE_NURSE', 'ON_DUTY', -30],
    [SEED_IDS.ambH1, 'CREW-H1', SEED_IDS.userOpHorizonMgr, 'Rohan Kulkarni [DEMO]', 'DRIVER_EMT', 'ON_DUTY', -45],
  ] as const;

  for (const [ambId, crewCode, userId, name, certRole, dutyStatus, confirmedOffset] of crewDefs) {
    const crewId = deterministicUuid(`crew:${crewCode}`);
    await tx.query(
      `INSERT INTO ambulance_crews (id, ambulance_id, crew_code, shift_label, is_active, created_at)
       VALUES ($1, $2, $3, 'DAY-SHIFT-A', TRUE, $4)
       ON CONFLICT (crew_code) DO NOTHING`,
      [crewId, ambId, crewCode, addMinutes(SIM_CLOCK, -480)]
    );
    await tx.query(
      `INSERT INTO crew_members (id, operator_id, user_id, crew_id, display_name, certification_role, credential_reference, status, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE', TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`cm:${crewCode}`),
        ambId === SEED_IDS.ambH1 ? SEED_IDS.opHorizon : SEED_IDS.opMetro,
        userId,
        crewId,
        name,
        certRole,
        `DEMO-CRED-${crewCode}`,
      ]
    );
    await tx.query(
      `INSERT INTO crew_shift_records (id, crew_id, ambulance_id, duty_status, shift_start, confirmed_by_user_id, confirmed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`shift:${crewCode}`),
        crewId,
        ambId,
        dutyStatus,
        addMinutes(SIM_CLOCK, -300),
        userId,
        addMinutes(SIM_CLOCK, confirmedOffset),
      ]
    );
    await tx.query(
      `INSERT INTO ambulance_equipment_checks (id, ambulance_id, checked_by_user_id, check_status, checklist_notes, checked_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`eqcheck:${crewCode}`),
        ambId,
        userId,
        ambId === SEED_IDS.ambA1 ? 'FAILED' : 'PASSED',
        ambId === SEED_IDS.ambA1 ? 'Defibrillator battery test failed; unit placed OUT_OF_SERVICE.' : 'Routine shift check recorded.',
        addMinutes(SIM_CLOCK, confirmedOffset),
      ]
    );
  }

  // 10. Six Hospitals with separated static capabilities & capacity observations
  const hospitals = [
    [SEED_IDS.hospCity, SEED_IDS.orgHospCity, 'ZONE-URBAN-CENTRAL', 'HOSP-CITY-01', 'City Central Medical Center [DEMO]', 'TERTIARY_CENTER', 12.9712, 77.5905, 'OPERATIONAL', 'PUBLIC', 18, 6, 'VERIFIED_CURRENT'],
    [SEED_IDS.hospNorthgate, SEED_IDS.orgHospNorthgate, 'ZONE-SEMI-EAST', 'HOSP-NORTH-02', 'Northgate General Hospital [DEMO]', 'GENERAL_HOSPITAL', 12.9960, 77.6240, 'LIMITED_DIVERSION', 'MODERATE', 4, 0, 'VERIFIED_CURRENT'],
    [SEED_IDS.hospRiverview, SEED_IDS.orgHospRiverview, 'ZONE-SEMI-EAST', 'HOSP-RIVER-03', 'Riverview Tertiary Center [DEMO]', 'TERTIARY_CENTER', 12.9875, 77.6410, 'OPERATIONAL', 'LOW_COST', 14, 5, 'VERIFIED_CURRENT'],
    [SEED_IDS.hospEastvale, SEED_IDS.orgHospEastvale, 'ZONE-SEMI-EAST', 'HOSP-EAST-04', 'Eastvale Trauma Institute [DEMO]', 'TRAUMA_CENTER', 12.9590, 77.6510, 'OPERATIONAL', 'MODERATE', 9, 3, 'REPORTED'],
    [SEED_IDS.hospGreenfield, SEED_IDS.orgHospGreenfield, 'ZONE-RURAL-NORTH', 'HOSP-GREEN-05', 'Greenfield Community Health Center [DEMO]', 'COMMUNITY_HEALTH_CENTER', 13.0710, 77.5980, 'OPERATIONAL', 'PUBLIC', 7, 1, 'REPORTED'],
    [SEED_IDS.hospOakridge, SEED_IDS.orgHospOakridge, 'ZONE-URBAN-CENTRAL', 'HOSP-OAK-06', 'Oakridge Urgent Care Clinic [DEMO]', 'CLINIC', 12.9630, 77.5790, 'OPERATIONAL', 'LOW_COST', 3, 0, 'STALE'],
  ] as const;

  for (const [id, orgId, zCode, code, name, fType, lat, lng, opStatus, affBand, availBeds, ccBeds, verState] of hospitals) {
    await tx.query(
      `INSERT INTO hospitals (id, tenant_id, organization_id, service_zone_id, facility_code, name, facility_type, address_line, jurisdiction_code, latitude, longitude, operating_status, affordability_band, info_source, is_demo, last_updated_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IN-DEMO-01',$9,$10,$11,$12,'SIMULATED_DEMO_REGISTRY',TRUE,$13,$13)
       ON CONFLICT (facility_code) DO UPDATE SET
         info_source = 'SIMULATED_DEMO_REGISTRY',
         is_demo = TRUE
       WHERE hospitals.is_demo = TRUE`,
      [id, SEED_IDS.tenantDemo, orgId, deterministicUuid(`hzone:${zCode}`), code, name, fType, `${code} Synthetic Ave, Demo Metro`, lat, lng, opStatus, affBand, SIM_CLOCK]
    );

    const deptId = deterministicUuid(`dept:${code}:ED`);
    await tx.query(
      `INSERT INTO hospital_departments (id, hospital_id, department_code, display_name, is_static_capability_listed, is_active)
       VALUES ($1, $2, 'EMERGENCY_ED', 'Emergency Department', TRUE, TRUE)
       ON CONFLICT (hospital_id, department_code) DO NOTHING`,
      [deptId, id]
    );

    await tx.query(
      `INSERT INTO hospital_services (id, hospital_id, department_id, service_code, service_name, service_status)
       VALUES ($1, $2, $3, 'EMERGENCY_INTAKE', 'Emergency Intake Desk', $4)
       ON CONFLICT (hospital_id, service_code) DO NOTHING`,
      [deterministicUuid(`svc:${code}:INTAKE`), id, deptId, opStatus === 'OPERATIONAL' ? 'AVAILABLE' : 'LIMITED']
    );

    const capCodes = fType === 'TERTIARY_CENTER'
      ? [['EMERGENCY_ED', 'Emergency Department', 'EMERGENCY'], ['CRITICAL_CARE', 'Critical Care / ICU', 'CRITICAL_CARE'], ['DIAGNOSTIC_IMAGING', 'Diagnostic Imaging', 'DIAGNOSTIC']]
      : fType === 'TRAUMA_CENTER'
        ? [['EMERGENCY_ED', 'Emergency Department', 'EMERGENCY'], ['TRAUMA_CARE', 'Trauma Surgery', 'SURGICAL'], ['CRITICAL_CARE', 'Critical Care / ICU', 'CRITICAL_CARE']]
        : [['EMERGENCY_ED', 'Emergency Department', 'EMERGENCY'], ['GENERAL_MEDICINE', 'General Medicine', 'GENERAL_MEDICINE']];

    for (const [capCode, capName, capCat] of capCodes) {
      await tx.query(
        `INSERT INTO facility_capabilities (id, hospital_id, department_id, capability_code, capability_name, capability_category, verification_state, last_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (hospital_id, capability_code) DO NOTHING`,
        [deterministicUuid(`cap:${code}:${capCode}`), id, deptId, capCode, capName, capCat, verState, addMinutes(SIM_CLOCK, verState === 'STALE' ? -1440 : -15)]
      );
    }

    await tx.query(
      `INSERT INTO facility_operating_hours (id, hospital_id, department_id, day_of_week, is_24_hours)
       VALUES ($1, $2, $3, 1, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`hours:${code}:mon`), id, deptId]
    );

    await tx.query(
      `INSERT INTO facility_capacity_records (id, hospital_id, department_id, total_beds, available_beds, critical_care_beds_available, capacity_status, verification_state, source, observed_at, expires_at)
       VALUES ($1, $2, $3, 30, $4, $5, $6, $7, 'SIMULATED_DEMO_PORTAL', $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         source = 'SIMULATED_DEMO_PORTAL'
       WHERE EXISTS (
         SELECT 1 FROM hospitals h WHERE h.id = facility_capacity_records.hospital_id AND h.is_demo = TRUE
       )`,
      [
        deterministicUuid(`caprec:${code}`),
        id,
        deptId,
        availBeds,
        ccBeds,
        opStatus === 'LIMITED_DIVERSION' ? 'CONSTRAINED' : 'OPEN',
        verState,
        addMinutes(SIM_CLOCK, -10),
        addMinutes(SIM_CLOCK, 20),
      ]
    );

    await tx.query(
      `INSERT INTO facility_availability_observations (id, hospital_id, department_id, observation_type, reported_available_slots, is_verified_current, note, observed_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         note = EXCLUDED.note
       WHERE EXISTS (
         SELECT 1 FROM hospitals h WHERE h.id = facility_availability_observations.hospital_id AND h.is_demo = TRUE
       )`,
      [
        deterministicUuid(`avail:${code}`),
        id,
        deptId,
        verState === 'VERIFIED_CURRENT' ? 'DISPATCH_VERIFIED' : verState === 'STALE' ? 'TIMEOUT_STALE' : 'SELF_REPORTED',
        availBeds,
        verState === 'VERIFIED_CURRENT',
        'SIMULATED DEMO: Synthetic availability observation; not live hospital-confirmed capacity and does not guarantee case acceptance.',
        addMinutes(SIM_CLOCK, -10),
        addMinutes(SIM_CLOCK, 20),
      ]
    );
  }

  // Hospital staff assignments
  await tx.query(
    `INSERT INTO hospital_staff (id, hospital_id, user_id, department_id, staff_role, can_decide_referrals, can_acknowledge_handover, status)
     VALUES
       ($1, $3, $5, $7, 'ED_COORDINATOR', TRUE, TRUE, 'ACTIVE'),
       ($2, $4, $6, $8, 'DUTY_PHYSICIAN', TRUE, TRUE, 'ACTIVE')
     ON CONFLICT (hospital_id, user_id) DO NOTHING`,
    [
      deterministicUuid('hstaff:northgate'),
      deterministicUuid('hstaff:riverview'),
      SEED_IDS.hospNorthgate,
      SEED_IDS.hospRiverview,
      SEED_IDS.userHospNorthgate,
      SEED_IDS.userHospRiverview,
      deterministicUuid('dept:HOSP-NORTH-02:ED'),
      deterministicUuid('dept:HOSP-RIVER-03:ED'),
    ]
  );

  // 11. Clinician / Referral Author profile & authorizations
  await tx.query(
    `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
     VALUES ($1, $2, $3, $4, 'Dr. Sanjay Kapoor [DEMO]', 'Emergency Medicine', 'DEMO-MED-REG-9042', 'ACTIVE', TRUE, $5)
     ON CONFLICT (license_reference) DO NOTHING`,
    [SEED_IDS.clinician1, SEED_IDS.tenantDemo, SEED_IDS.userClinician1, SEED_IDS.orgHospCity, SIM_CLOCK]
  );
  await tx.query(
    `INSERT INTO professional_credentials (id, clinician_id, credential_code, issuing_body, verification_state, issued_at, expires_at)
     VALUES ($1, $2, 'EM_BOARD_CERT', 'Simulated Demo Registry (Not a Real Medical Council)', 'VERIFIED_CURRENT', '2024-01-15', '2029-01-15')
     ON CONFLICT (id) DO UPDATE SET
       issuing_body = EXCLUDED.issuing_body
     WHERE EXISTS (
       SELECT 1 FROM clinician_profiles c WHERE c.id = professional_credentials.clinician_id AND c.is_demo = TRUE
     )`,
    [deterministicUuid('cred:clinician-1'), SEED_IDS.clinician1]
  );
  await tx.query(
    `INSERT INTO clinical_authorizations (id, clinician_id, scope_code, granted_by_user_id, is_active, valid_from)
     VALUES
       ($1, $3, 'AUTHOR_REFERRAL_PACKET', $4, TRUE, $5),
       ($2, $3, 'REVIEW_REFERRAL_PACKET', $4, TRUE, $5)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('cauth:author'), deterministicUuid('cauth:review'), SEED_IDS.clinician1, SEED_IDS.userAdmin, SIM_CLOCK]
  );

  // 12. Decline & Rejection Reason Catalogs
  const assignDeclines = [
    ['MECHANICAL_ISSUE', 'Mechanical or Safety Issue', 'FLEET', true],
    ['CREW_FATIGUE_OR_SAFETY', 'Crew Safety / Fatigue Constraint', 'SAFETY', true],
    ['MISSING_REQUIRED_EQUIPMENT', 'Missing Required Equipment', 'EQUIPMENT', true],
    ['OPERATOR_UNAVAILABLE', 'Unit Unavailable / No Crew Response', 'CREW', true],
    ['ROUTE_BLOCKED', 'Route Impassable / Severe Hazard', 'TRAFFIC', false],
  ] as const;
  for (const [code, name, cat, counts] of assignDeclines) {
    await tx.query(
      `INSERT INTO assignment_decline_reasons (code, display_name, category, counts_toward_pattern_review, is_active)
       VALUES ($1, $2, $3, $4, TRUE) ON CONFLICT (code) DO NOTHING`,
      [code, name, cat, counts]
    );
  }

  const refRejections = [
    ['NO_CRITICAL_CARE_BED', 'No Critical Care / ICU Bed Available', 'CAPACITY'],
    ['NO_GENERAL_BED', 'No Emergency Bed Capacity', 'CAPACITY'],
    ['CAPABILITY_UNAVAILABLE', 'Required Specialist Capability Unavailable', 'CAPABILITY'],
    ['EQUIPMENT_MAINTENANCE', 'Diagnostic/Treatment Equipment Under Maintenance', 'EQUIPMENT'],
    ['SPECIALIST_TEAM_OCCUPIED', 'On-Call Specialist Team Currently Occupied', 'STAFFING'],
    ['FACILITY_DIVERSION', 'Facility Currently On Active Diversion', 'DIVERSION'],
    ['SERVICE_NOT_AVAILABLE', 'Required Service Not Available', 'CAPABILITY'],
    ['CAPABILITY_NOT_VERIFIED', 'Required Capability Not Currently Verified', 'CAPABILITY'],
    ['CAPACITY_NOT_CONFIRMED', 'Relevant Operational Capacity Not Confirmed', 'CAPACITY'],
    ['REFERRAL_INFORMATION_INCOMPLETE', 'Referral Information Incomplete', 'OTHER'],
    ['OPERATIONAL_CONSTRAINT', 'Temporary Operational Constraint', 'STAFFING'],
    ['WRONG_DESTINATION', 'Incorrect Destination / Facility Mismatch', 'OTHER'],
    ['OTHER', 'Other Documented Reason (Explanation Required)', 'OTHER'],
  ] as const;
  for (const [code, name, cat] of refRejections) {
    await tx.query(
      `INSERT INTO referral_rejection_reasons (code, display_name, category, is_active)
       VALUES ($1, $2, $3, TRUE) ON CONFLICT (code) DO NOTHING`,
      [code, name, cat]
    );
  }
}
