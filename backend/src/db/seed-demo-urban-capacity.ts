import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';
import { addMinutes, deterministicUuid, SEED_IDS } from './seed-ids.js';

/**
 * Adds 3 complete, internally consistent synthetic demo ambulances in Urban Central District
 * (AMB-U1 BLS, AMB-U2 ALS, AMB-U3 ALS) so that:
 * - Ordinary medical emergencies have multiple eligible Urban Central candidates
 * - Dispatching 1 unit preserves Urban Central's minimum reserve (min_recommended_active_units = 2)
 * - Specialized NEONATAL missions remain restricted to AMB-M4
 * - Intentionally excluded showcase vehicles (AMB-A1, AMB-B2, AMB-H1, AMB-H2, AMB-H3, AMB-M5) remain untouched
 *
 * Strictly opt-in (DEMO_DATASET_PROFILE=demo-capacity or CLI `seed:demo-capacity`).
 * Hard-blocked when NODE_ENV=production. Never modifies the core 9-unit baseline used by contract tests.
 */
export async function seedDemoUrbanCapacity(tx: DatabaseClient): Promise<{
  addedVehicles: string[];
}> {
  if (
    process.env['NODE_ENV'] === 'production' &&
    process.env['ALLOW_DEMO_SEED_IN_PROD'] !== 'true'
  ) {
    throw new Error(
      'SAFETY BLOCK: Synthetic demo capacity seeds must never run when NODE_ENV=production unless ALLOW_DEMO_SEED_IN_PROD=true is explicitly set for an isolated demo deployment.'
    );
  }

  const demoPasswordHash = await hashPassword(resolveDemoSeedPassword());
  const nowIso = new Date().toISOString();
  const verifiedAt = addMinutes(nowIso, -10);
  const expiresAt = addMinutes(nowIso, 240); // 4-hour synthetic demo validity window

  const urbanUnits = [
    {
      ambId: deterministicUuid('amb:U1-urban-bls'),
      code: 'AMB-U1',
      regRef: 'DM-01-EM-1011',
      typeCode: 'BLS',
      lat: 12.9725,
      lng: 77.5920,
      heading: 60,
      caps: ['BASIC_TRANSPORT'],
      crewCode: 'CREW-U1',
      userId: deterministicUuid('user:crew-u1'),
      email: 'crew.u1@demo.lifeline.test',
      name: 'Nikhil Verma [DEMO]',
      certRole: 'EMT_BASIC',
      eqItems: [
        ['OXYGEN_CYLINDER', 'OPERATIONAL'],
        ['FIRST_AID_KIT', 'OPERATIONAL'],
      ] as const,
      checkNotes: 'BLS readiness checklist verified before urban shift.',
      summary: '[SIMULATED DEMO] Urban Central BLS readiness fixture (not real-world verification).',
    },
    {
      ambId: deterministicUuid('amb:U2-urban-als'),
      code: 'AMB-U2',
      regRef: 'DM-01-EM-1012',
      typeCode: 'ALS',
      lat: 12.9698,
      lng: 77.5964,
      heading: 135,
      caps: ['CARDIAC_SUPPORT', 'TRAUMA'],
      crewCode: 'CREW-U2',
      userId: deterministicUuid('user:crew-u2'),
      email: 'crew.u2@demo.lifeline.test',
      name: 'Ananya Deshmukh [DEMO]',
      certRole: 'PARAMEDIC',
      eqItems: [
        ['OXYGEN_CYLINDER', 'OPERATIONAL'],
        ['DEFIBRILLATOR', 'OPERATIONAL'],
        ['CARDIAC_MONITOR', 'OPERATIONAL'],
      ] as const,
      checkNotes: 'ALS defibrillator, cardiac monitor, and oxygen verified before shift.',
      summary: '[SIMULATED DEMO] Urban Central ALS reserve unit #2 readiness fixture (not real-world verification).',
    },
    {
      ambId: deterministicUuid('amb:U3-urban-als'),
      code: 'AMB-U3',
      regRef: 'DM-01-EM-1013',
      typeCode: 'ALS',
      lat: 12.9741,
      lng: 77.5868,
      heading: 215,
      caps: ['CARDIAC_SUPPORT', 'TRAUMA'],
      crewCode: 'CREW-U3',
      userId: deterministicUuid('user:crew-u3'),
      email: 'crew.u3@demo.lifeline.test',
      name: 'Raghav Nair [DEMO]',
      certRole: 'CREW_LEAD',
      eqItems: [
        ['OXYGEN_CYLINDER', 'OPERATIONAL'],
        ['DEFIBRILLATOR', 'OPERATIONAL'],
        ['CARDIAC_MONITOR', 'OPERATIONAL'],
      ] as const,
      checkNotes: 'ALS equipment check passed and telemetry simulation initialized.',
      summary: '[SIMULATED DEMO] Urban Central ALS reserve unit #3 readiness fixture (not real-world verification).',
    },
  ] as const;

  const addedVehicles: string[] = [];

  for (const unit of urbanUnits) {
    // 1. Ambulance record
    const ambIns = await tx.query(
      `INSERT INTO ambulances (
         id, tenant_id, operator_id, ambulance_type_id, service_zone_id, vehicle_code, registration_reference,
         operational_status, readiness_state, current_latitude, current_longitude, current_heading_deg,
         location_source, last_location_at, last_verified_at, service_capabilities, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'AVAILABLE','VERIFIED_CURRENT',$8,$9,$10,'SIMULATION',$11,$12,$13,TRUE,$11,$11)
       ON CONFLICT (vehicle_code) DO NOTHING`,
      [
        unit.ambId,
        SEED_IDS.tenantDemo,
        SEED_IDS.opMetro,
        deterministicUuid(`amb-type:${unit.typeCode}`),
        SEED_IDS.zoneUrban,
        unit.code,
        unit.regRef,
        unit.lat,
        unit.lng,
        unit.heading,
        addMinutes(nowIso, -5),
        verifiedAt,
        [...unit.caps],
      ]
    );
    if ((ambIns.rowCount ?? 0) > 0) addedVehicles.push(unit.code);

    await tx.query(
      `INSERT INTO ambulance_status_history (ambulance_id, previous_status, new_status, changed_by_user_id, reason, source, changed_at)
       SELECT $1, NULL, 'AVAILABLE', $2, 'Initial synthetic urban reserve fleet state', 'SEED', $3
       WHERE NOT EXISTS (SELECT 1 FROM ambulance_status_history WHERE ambulance_id = $1)`,
      [unit.ambId, SEED_IDS.userAdmin, verifiedAt]
    );

    await tx.query(
      `INSERT INTO ambulance_location_history (ambulance_id, latitude, longitude, heading_deg, speed_kph, accuracy_meters, location_source, is_simulated, recorded_at, received_at)
       SELECT $1, $2, $3, $4, 0, 12, 'SIMULATION', TRUE, $5, $5
       WHERE NOT EXISTS (SELECT 1 FROM ambulance_location_history WHERE ambulance_id = $1)`,
      [unit.ambId, unit.lat, unit.lng, unit.heading, addMinutes(nowIso, -5)]
    );

    // 2. Fictional crew user + role + org membership
    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',TRUE,$7,$7)
       ON CONFLICT (email) DO NOTHING`,
      [
        unit.userId,
        SEED_IDS.tenantDemo,
        unit.email,
        `+91-00000-${unit.userId.slice(-4)}`,
        unit.name,
        demoPasswordHash,
        nowIso,
      ]
    );
    await tx.query(
      `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, granted_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT DO NOTHING`,
      [
        deterministicUuid(`ur:${unit.email}:AMBULANCE_CREW`),
        unit.userId,
        deterministicUuid('role:AMBULANCE_CREW'),
        SEED_IDS.orgOpMetro,
        SEED_IDS.userAdmin,
        nowIso,
      ]
    );
    await tx.query(
      `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, sub_role, job_title, joined_at)
       VALUES ($1,$2,$3,'ACTIVE','CREW_MEMBER',$4,$5)
       ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [
        deterministicUuid(`mem:${unit.email}:${SEED_IDS.orgOpMetro}`),
        SEED_IDS.orgOpMetro,
        unit.userId,
        unit.certRole,
        nowIso,
      ]
    );

    // 3. Crew + Crew member + Current Shift
    const crewId = deterministicUuid(`crew:${unit.crewCode}`);
    const shiftId = deterministicUuid(`shift:${unit.crewCode}`);
    await tx.query(
      `INSERT INTO ambulance_crews (id, ambulance_id, crew_code, shift_label, is_active, created_at)
       VALUES ($1,$2,$3,'DAY-SHIFT-URBAN',TRUE,$4)
       ON CONFLICT (crew_code) DO NOTHING`,
      [crewId, unit.ambId, unit.crewCode, addMinutes(nowIso, -120)]
    );
    await tx.query(
      `INSERT INTO crew_members (id, operator_id, user_id, crew_id, display_name, certification_role, credential_reference, status, is_demo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE',TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`cm:${unit.crewCode}`),
        SEED_IDS.opMetro,
        unit.userId,
        crewId,
        unit.name,
        unit.certRole,
        `DEMO-CRED-${unit.crewCode}`,
      ]
    );
    await tx.query(
      `INSERT INTO crew_shift_records (
         id, crew_id, ambulance_id, assigned_supervisor_id, duty_status,
         shift_start, confirmed_by_user_id, confirmed_at, checkin_status,
         last_checkin_at, next_checkin_due, shift_status
       ) VALUES ($1,$2,$3,$4,'ON_DUTY',$5,$6,$7,'ACKNOWLEDGED',$7,$8,'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [
        shiftId,
        crewId,
        unit.ambId,
        SEED_IDS.userDispatcher,
        addMinutes(nowIso, -120),
        unit.userId,
        verifiedAt,
        expiresAt,
      ]
    );

    // 4. Equipment + Equipment Check
    for (const [eqCode, cond] of unit.eqItems) {
      await tx.query(
        `INSERT INTO ambulance_equipment (id, ambulance_id, equipment_code, equipment_name, is_mandatory, quantity, operational_condition)
         VALUES ($1,$2,$3,$4,TRUE,1,$5)
         ON CONFLICT (ambulance_id, equipment_code) DO NOTHING`,
        [
          deterministicUuid(`eq:${unit.code}:${eqCode}`),
          unit.ambId,
          eqCode,
          eqCode.replace(/_/g, ' '),
          cond,
        ]
      );
    }
    await tx.query(
      `INSERT INTO ambulance_equipment_checks (id, ambulance_id, checked_by_user_id, check_status, checklist_notes, checked_at)
       VALUES ($1,$2,$3,'PASSED',$4,$5)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`eqcheck:${unit.crewCode}`),
        unit.ambId,
        unit.userId,
        unit.checkNotes,
        verifiedAt,
      ]
    );

    // 5. TRUSTNET Evidence, Verification Record, State History & Passport
    const evKey = `ev:${unit.code.toLowerCase()}:ready`;
    const evId = deterministicUuid(evKey);
    const srcId = deterministicUuid('vsrc:SRC-OPS-PORTAL');
    const polId = deterministicUuid('vpol:VEHICLE_READINESS');

    await tx.query(
      `INSERT INTO resource_evidence (
         id, tenant_id, organization_id, resource_kind, resource_id, evidence_type_id,
         verification_source_id, policy_id, assertion_summary, verification_state,
         submitted_by_user_id, verified_by_user_id, verified_at, expires_at, review_due_at,
         review_decision, audit_reference, created_at
       ) VALUES ($1,$2,$3,'AMBULANCE',$4,$5,$6,$7,$8,'VERIFIED_CURRENT',$9,$10,$11,$12,$12,'APPROVED',$13,$11)
       ON CONFLICT (id) DO NOTHING`,
      [
        evId,
        SEED_IDS.tenantDemo,
        SEED_IDS.orgOpMetro,
        unit.ambId,
        deterministicUuid('etype:VEHICLE_READINESS'),
        srcId,
        polId,
        unit.summary,
        unit.userId,
        SEED_IDS.userDispatcher,
        verifiedAt,
        expiresAt,
        `AUDIT-${evKey.toUpperCase()}`,
      ]
    );
    await tx.query(
      `INSERT INTO verification_records (id, evidence_id, verifier_user_id, source_id, previous_state, resulting_state, verification_notes, recorded_at)
       VALUES ($1,$2,$3,$4,NULL,'VERIFIED_CURRENT',$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`vrec:${evKey}`),
        evId,
        SEED_IDS.userDispatcher,
        srcId,
        unit.summary,
        verifiedAt,
      ]
    );
    await tx.query(
      `INSERT INTO resource_state_history (tenant_id, resource_kind, resource_id, previous_state, new_state, trigger_evidence_id, reason, changed_at)
       SELECT $1,'AMBULANCE',$2,NULL,'VERIFIED_CURRENT',$3,$4,$5
       WHERE NOT EXISTS (SELECT 1 FROM resource_state_history WHERE trigger_evidence_id = $3)`,
      [SEED_IDS.tenantDemo, unit.ambId, evId, unit.summary, verifiedAt]
    );
    await tx.query(
      `INSERT INTO trustnet_passports (
         tenant_id, organization_id, resource_id, resource_code, resource_type,
         verification_status, verification_category, evidence_reference, evidence_type,
         submitted_by_user_id, verified_by_user_id,
         verification_timestamp, expiry_timestamp, next_check_timestamp, last_reported_timestamp,
         source_channel, verification_method, suspension_reason, status_reason, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,'AMBULANCE','VERIFIED_CURRENT','VEHICLE_READINESS',$5,'VEHICLE_READINESS',$6,$7,$8,$9,$9,$8,'SIMULATION','SIMULATED_CREW_SHIFT_OR_SUPERVISOR',NULL,$10,$8,$8)
       ON CONFLICT (tenant_id, resource_type, resource_id) DO NOTHING`,
      [
        SEED_IDS.tenantDemo,
        SEED_IDS.orgOpMetro,
        unit.ambId,
        unit.code,
        `EVIDENCE:${evKey.toUpperCase()}`,
        unit.userId,
        SEED_IDS.userDispatcher,
        verifiedAt,
        expiresAt,
        unit.summary,
      ]
    );
  }

  return { addedVehicles };
}
