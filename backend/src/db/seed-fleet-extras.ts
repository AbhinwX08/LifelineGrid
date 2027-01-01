import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { addMinutes, deterministicUuid, SEED_IDS, SIM_CLOCK } from './seed-ids.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';

/**
 * Prompt 06A (P0-3): Completes missing operational records for
 * AMB-H2, AMB-H3, AMB-M4, and AMB-M5 without modifying unrelated fleet fixtures.
 * Every VERIFIED_CURRENT resource is backed by matching evidence & verification records.
 */
export async function seedMissingFleetRecords(tx: DatabaseClient): Promise<void> {
  const demoPasswordHash = await hashPassword(resolveDemoSeedPassword());

  const units = [
    {
      ambId: SEED_IDS.ambH2,
      code: 'AMB-H2',
      opId: SEED_IDS.opHorizon,
      orgId: SEED_IDS.orgOpHorizon,
      crewCode: 'CREW-H2',
      userId: deterministicUuid('user:crew-h2'),
      email: 'crew.h2@demo.lifeline.test',
      name: 'Karan Mehta [DEMO]',
      certRole: 'PARAMEDIC',
      dutyStatus: 'OFF_DUTY',
      checkinStatus: 'UNCONFIRMED',
      shiftStatus: 'ACTIVE',
      confirmedOffset: -720,
      checkStatus: 'FAILED',
      checkNotes: 'Compliance document hold; operational suspension in effect.',
      eqItems: [['OXYGEN_CYLINDER', 'OPERATIONAL'], ['DEFIBRILLATOR', 'OPERATIONAL']] as const,
      evidence: null, // AMB-H2 already has ev:h2:doc (SUSPENDED_OUT_OF_SERVICE)
    },
    {
      ambId: SEED_IDS.ambH3,
      code: 'AMB-H3',
      opId: SEED_IDS.opHorizon,
      orgId: SEED_IDS.orgOpHorizon,
      crewCode: 'CREW-H3',
      userId: deterministicUuid('user:crew-h3'),
      email: 'crew.h3@demo.lifeline.test',
      name: 'Pooja Iyer [DEMO]',
      certRole: 'EMT_BASIC',
      dutyStatus: 'UNCONFIRMED',
      checkinStatus: 'UNCONFIRMED',
      shiftStatus: 'ACTIVE',
      confirmedOffset: null,
      checkStatus: 'INCOMPLETE',
      checkNotes: 'No equipment checklist submitted yet for active shift.',
      eqItems: [['OXYGEN_CYLINDER', 'OPERATIONAL'], ['FIRST_AID_KIT', 'OPERATIONAL']] as const,
      evidence: null, // AMB-H3 already has ev:h3:equip (UNKNOWN)
    },
    {
      ambId: SEED_IDS.ambM4,
      code: 'AMB-M4',
      opId: SEED_IDS.opMetro,
      orgId: SEED_IDS.orgOpMetro,
      crewCode: 'CREW-M4',
      userId: deterministicUuid('user:crew-m4'),
      email: 'crew.m4@demo.lifeline.test',
      name: 'Dr. Kavita Rao [DEMO]',
      certRole: 'CRITICAL_CARE_NURSE',
      dutyStatus: 'ON_DUTY',
      checkinStatus: 'ACKNOWLEDGED',
      shiftStatus: 'ACTIVE',
      confirmedOffset: -15,
      checkStatus: 'PASSED',
      checkNotes: 'Neonatal incubator and oxygen verified before shift.',
      eqItems: [['INCUBATOR', 'OPERATIONAL'], ['OXYGEN_CYLINDER', 'OPERATIONAL']] as const,
      evidence: {
        key: 'ev:m4:ready',
        typeCode: 'VEHICLE_READINESS',
        state: 'VERIFIED_CURRENT',
        verifiedOffset: -15,
        expiresOffset: 225,
        verifierId: SEED_IDS.userDispatcher,
        summary: '[SIMULATED DEMO] Neonatal unit readiness fixture (not real-world verification).',
      },
    },
    {
      ambId: SEED_IDS.ambM5,
      code: 'AMB-M5',
      opId: SEED_IDS.opMetro,
      orgId: SEED_IDS.orgOpMetro,
      crewCode: 'CREW-M5',
      userId: deterministicUuid('user:crew-m5'),
      email: 'crew.m5@demo.lifeline.test',
      name: 'Deepak Yadav [DEMO]',
      certRole: 'DRIVER_EMT',
      dutyStatus: 'OFF_DUTY',
      checkinStatus: 'EXPIRED',
      shiftStatus: 'ACTIVE',
      confirmedOffset: -360,
      checkStatus: 'INCOMPLETE',
      checkNotes: 'Rural first responder readiness expired; awaiting re-check.',
      eqItems: [['OXYGEN_PORTABLE', 'DEGRADED']] as const,
      evidence: {
        key: 'ev:m5:ready',
        typeCode: 'VEHICLE_READINESS',
        state: 'STALE',
        verifiedOffset: -360,
        expiresOffset: -120,
        verifierId: SEED_IDS.userDispatcher,
        summary: 'Prior rural responder readiness exceeded 4-hour validity window.',
      },
    },
  ] as const;

  for (const unit of units) {
    // 1. Fictional crew user + role + org membership
    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',TRUE,$7,$7)
       ON CONFLICT (email) DO NOTHING`,
      [unit.userId, SEED_IDS.tenantDemo, unit.email, `+91-00000-${unit.userId.slice(-4)}`, unit.name, demoPasswordHash, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, granted_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT DO NOTHING`,
      [
        deterministicUuid(`ur:${unit.email}:AMBULANCE_CREW`),
        unit.userId,
        deterministicUuid('role:AMBULANCE_CREW'),
        unit.orgId,
        SEED_IDS.userAdmin,
        SIM_CLOCK,
      ]
    );
    await tx.query(
      `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, sub_role, job_title, joined_at)
       VALUES ($1,$2,$3,'ACTIVE','CREW_MEMBER',$4,$5)
       ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [deterministicUuid(`mem:${unit.email}:${unit.orgId}`), unit.orgId, unit.userId, unit.certRole, SIM_CLOCK]
    );

    // 2. Crew + Crew member + Shift
    const crewId = deterministicUuid(`crew:${unit.crewCode}`);
    const shiftId = deterministicUuid(`shift:${unit.crewCode}`);
    await tx.query(
      `INSERT INTO ambulance_crews (id, ambulance_id, crew_code, shift_label, is_active, created_at)
       VALUES ($1,$2,$3,'DAY-SHIFT-B',TRUE,$4)
       ON CONFLICT (crew_code) DO NOTHING`,
      [crewId, unit.ambId, unit.crewCode, addMinutes(SIM_CLOCK, -480)]
    );
    await tx.query(
      `INSERT INTO crew_members (id, operator_id, user_id, crew_id, display_name, certification_role, credential_reference, status, is_demo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE',TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`cm:${unit.crewCode}`), unit.opId, unit.userId, crewId, unit.name, unit.certRole, `DEMO-CRED-${unit.crewCode}`]
    );
    await tx.query(
      `INSERT INTO crew_shift_records (
         id, crew_id, ambulance_id, assigned_supervisor_id, duty_status,
         shift_start, confirmed_by_user_id, confirmed_at, checkin_status,
         last_checkin_at, next_checkin_due, shift_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8,$10,$11)
       ON CONFLICT (id) DO NOTHING`,
      [
        shiftId,
        crewId,
        unit.ambId,
        SEED_IDS.userDispatcher,
        unit.dutyStatus,
        addMinutes(SIM_CLOCK, -300),
        unit.confirmedOffset === null ? null : unit.userId,
        unit.confirmedOffset === null ? null : addMinutes(SIM_CLOCK, unit.confirmedOffset),
        unit.checkinStatus,
        unit.confirmedOffset === null ? null : addMinutes(SIM_CLOCK, unit.confirmedOffset + 120),
        unit.shiftStatus,
      ]
    );

    // 3. Equipment + Equipment Check
    for (const [eqCode, cond] of unit.eqItems) {
      await tx.query(
        `INSERT INTO ambulance_equipment (id, ambulance_id, equipment_code, equipment_name, is_mandatory, quantity, operational_condition)
         VALUES ($1,$2,$3,$4,TRUE,1,$5)
         ON CONFLICT (ambulance_id, equipment_code) DO NOTHING`,
        [deterministicUuid(`eq:${unit.code}:${eqCode}`), unit.ambId, eqCode, eqCode.replace(/_/g, ' '), cond]
      );
    }
    await tx.query(
      `INSERT INTO ambulance_equipment_checks (id, ambulance_id, checked_by_user_id, check_status, checklist_notes, checked_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`eqcheck:${unit.crewCode}`),
        unit.ambId,
        unit.userId,
        unit.checkStatus,
        unit.checkNotes,
        unit.confirmedOffset === null ? SIM_CLOCK : addMinutes(SIM_CLOCK, unit.confirmedOffset),
      ]
    );

    // 4. TRUSTNET evidence, verification record, expiry (when STALE), and state history
    if (unit.evidence) {
      const evId = deterministicUuid(unit.evidence.key);
      const srcId = deterministicUuid('vsrc:SRC-OPS-PORTAL');
      const polId = deterministicUuid(`vpol:${unit.evidence.typeCode}`);
      const verifiedAt = addMinutes(SIM_CLOCK, unit.evidence.verifiedOffset);
      const expiresAt = addMinutes(SIM_CLOCK, unit.evidence.expiresOffset);

      await tx.query(
        `INSERT INTO resource_evidence (
           id, tenant_id, organization_id, resource_kind, resource_id, evidence_type_id,
           verification_source_id, policy_id, assertion_summary, verification_state,
           submitted_by_user_id, verified_by_user_id, verified_at, expires_at, review_due_at,
           review_decision, audit_reference, created_at
         ) VALUES ($1,$2,$3,'AMBULANCE',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$15,$16)
         ON CONFLICT (id) DO NOTHING`,
        [
          evId,
          SEED_IDS.tenantDemo,
          unit.orgId,
          unit.ambId,
          deterministicUuid(`etype:${unit.evidence.typeCode}`),
          srcId,
          polId,
          unit.evidence.summary,
          unit.evidence.state,
          unit.userId,
          unit.evidence.verifierId,
          verifiedAt,
          expiresAt,
          unit.evidence.state === 'VERIFIED_CURRENT' ? 'APPROVED' : 'PENDING',
          `AUDIT-${unit.evidence.key.toUpperCase()}`,
          SIM_CLOCK,
        ]
      );
      await tx.query(
        `INSERT INTO verification_records (id, evidence_id, verifier_user_id, source_id, previous_state, resulting_state, verification_notes, recorded_at)
         VALUES ($1,$2,$3,$4,NULL,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [deterministicUuid(`vrec:${unit.evidence.key}`), evId, unit.evidence.verifierId, srcId, unit.evidence.state, unit.evidence.summary, verifiedAt]
      );
      if (unit.evidence.state === 'STALE') {
        await tx.query(
          `INSERT INTO evidence_expiry_records (id, evidence_id, policy_id, expired_at, detected_at, previous_state, new_state, resolution_status)
           VALUES ($1,$2,$3,$4,$5,'VERIFIED_CURRENT','STALE','OPEN')
           ON CONFLICT (id) DO NOTHING`,
          [deterministicUuid(`exp:${unit.evidence.key}`), evId, polId, expiresAt, SIM_CLOCK]
        );
      }
      await tx.query(
        `INSERT INTO resource_state_history (tenant_id, resource_kind, resource_id, previous_state, new_state, trigger_evidence_id, reason, changed_at)
         SELECT $1,'AMBULANCE',$2,NULL,$3,$4,$5,$6
         WHERE NOT EXISTS (SELECT 1 FROM resource_state_history WHERE trigger_evidence_id = $4)`,
        [SEED_IDS.tenantDemo, unit.ambId, unit.evidence.state, evId, unit.evidence.summary, SIM_CLOCK]
      );
      await tx.query(
        `UPDATE trustnet_passports
         SET evidence_reference = $1, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_id = $2 AND resource_type = 'AMBULANCE' AND resource_id = $3 AND evidence_reference IS NULL`,
        [`EVIDENCE:${unit.evidence.key.toUpperCase()}`, SEED_IDS.tenantDemo, unit.ambId]
      );
    }
  }
}
