import crypto from 'node:crypto';
import type { DatabaseClient } from '../config/database.js';
import { addMinutes, deterministicUuid, SEED_IDS } from './seed-ids.js';

/**
 * Legitimate, audited synthetic renewal for baseline-verified DEMO fleet units only
 * (AMB-C3, AMB-C4, AMB-M4, AMB-U1, AMB-U2, AMB-U3).
 *
 * Strictly NEVER touches:
 * - Non-demo records (enforced by is_demo = TRUE + tenant is_demo = TRUE)
 * - Intentionally excluded showcase vehicles (AMB-A1 SUSPENDED, AMB-B2 STALE,
 *   AMB-H1 REPORTED, AMB-H2 SUSPENDED, AMB-H3 UNKNOWN, AMB-M5 STALE)
 *
 * Records full audit trail: resource_evidence, verification_records,
 * resource_state_history, crew_shift_records renewal, and audit_events.
 * Hard-blocked when NODE_ENV=production.
 */
const RENEWABLE_DEMO_CODES = ['AMB-C3', 'AMB-C4', 'AMB-M4', 'AMB-U1', 'AMB-U2', 'AMB-U3'] as const;

export async function renewDemoReadiness(
  tx: DatabaseClient,
  options?: { validityMinutes?: number }
): Promise<{ renewedVehicles: string[]; expiresAt: string }> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Synthetic demo readiness renewal must never run when NODE_ENV=production.');
  }

  const validityMinutes = Math.min(Math.max(options?.validityMinutes ?? 240, 60), 480);
  const nowIso = new Date().toISOString();
  const expiresAt = addMinutes(nowIso, validityMinutes);
  const srcId = deterministicUuid('vsrc:SRC-OPS-PORTAL');
  const polId = deterministicUuid('vpol:VEHICLE_READINESS');
  const etypeId = deterministicUuid('etype:VEHICLE_READINESS');

  const unitsRes = await tx.query<{
    id: string;
    vehicle_code: string;
    organization_id: string;
    readiness_state: string;
  }>(
    `SELECT a.id, a.vehicle_code, ao.organization_id, a.readiness_state
     FROM ambulances a
     JOIN ambulance_operators ao ON ao.id = a.operator_id
     JOIN tenants t ON t.id = a.tenant_id
     WHERE a.tenant_id = $1
       AND t.is_demo = TRUE
       AND a.is_demo = TRUE
       AND a.vehicle_code = ANY($2::text[])
       AND a.readiness_state <> 'SUSPENDED_OUT_OF_SERVICE'
     ORDER BY a.vehicle_code ASC`,
    [SEED_IDS.tenantDemo, [...RENEWABLE_DEMO_CODES]]
  );

  const renewedVehicles: string[] = [];

  for (const unit of unitsRes.rows) {
    const renewalTag = crypto.randomUUID().slice(0, 8).toUpperCase();
    const summary = `[SIMULATED DEMO] Authorized synthetic readiness renewal #${renewalTag} (${validityMinutes}m validity; not real-world verification).`;

    // 1. Renew active crew shift acknowledgement legitimately
    await tx.query(
      `UPDATE crew_shift_records csr
       SET checkin_status = 'RENEWED',
           duty_status = 'ON_DUTY',
           shift_status = 'ACTIVE',
           last_checkin_at = $2,
           next_checkin_due = $3,
           confirmed_by_user_id = $4,
           confirmed_at = $2
       FROM ambulance_crews ac
       WHERE ac.id = csr.crew_id
         AND csr.ambulance_id = $1
         AND ac.is_active = TRUE`,
      [unit.id, nowIso, expiresAt, SEED_IDS.userDispatcher]
    );

    // 2. Insert new immutable verification evidence + verification record + state history
    const evRes = await tx.query<{ id: string }>(
      `INSERT INTO resource_evidence (
         tenant_id, organization_id, resource_kind, resource_id, evidence_type_id,
         verification_source_id, policy_id, assertion_summary, verification_state,
         submitted_by_user_id, verified_by_user_id, verified_at, expires_at, review_due_at,
         review_decision, audit_reference, created_at
       ) VALUES ($1,$2,'AMBULANCE',$3,$4,$5,$6,$7,'VERIFIED_CURRENT',$8,$8,$9,$10,$10,'APPROVED',$11,$9)
       RETURNING id`,
      [
        SEED_IDS.tenantDemo,
        unit.organization_id,
        unit.id,
        etypeId,
        srcId,
        polId,
        summary,
        SEED_IDS.userDispatcher,
        nowIso,
        expiresAt,
        `RENEW-DEMO-${unit.vehicle_code}-${renewalTag}`,
      ]
    );
    const evId = evRes.rows[0]!.id;

    await tx.query(
      `INSERT INTO verification_records (evidence_id, verifier_user_id, source_id, previous_state, resulting_state, verification_notes, recorded_at)
       VALUES ($1,$2,$3,$4,'VERIFIED_CURRENT',$5,$6)`,
      [evId, SEED_IDS.userDispatcher, srcId, unit.readiness_state, summary, nowIso]
    );

    await tx.query(
      `INSERT INTO resource_state_history (tenant_id, resource_kind, resource_id, previous_state, new_state, trigger_evidence_id, reason, changed_at)
       VALUES ($1,'AMBULANCE',$2,$3,'VERIFIED_CURRENT',$4,$5,$6)`,
      [SEED_IDS.tenantDemo, unit.id, unit.readiness_state, evId, summary, nowIso]
    );

    // 3. Update TRUSTNET passport + ambulance last_verified_at
    await tx.query(
      `UPDATE trustnet_passports
       SET verification_status = 'VERIFIED_CURRENT',
           evidence_reference = $3,
           verified_by_user_id = $4,
           verification_timestamp = $5,
           expiry_timestamp = $6,
           next_check_timestamp = $6,
           last_reported_timestamp = $5,
           status_reason = $7,
           updated_at = $5
       WHERE tenant_id = $1 AND resource_type = 'AMBULANCE' AND resource_id = $2`,
      [
        SEED_IDS.tenantDemo,
        unit.id,
        `EVIDENCE:RENEW-${unit.vehicle_code}-${renewalTag}`,
        SEED_IDS.userDispatcher,
        nowIso,
        expiresAt,
        summary,
      ]
    );

    await tx.query(
      `UPDATE ambulances
       SET readiness_state = 'VERIFIED_CURRENT',
           last_verified_at = $2,
           updated_at = $2
       WHERE id = $1 AND is_demo = TRUE`,
      [unit.id, nowIso]
    );

    // 4. Write audit event
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, new_state_ref, reason, source, event_timestamp
       ) VALUES ($1,$2,'DISPATCHER',$3,'DEMO_READINESS_RENEWED','ambulances',$4,$5::jsonb,$6,'CLI',$7)`,
      [
        SEED_IDS.tenantDemo,
        SEED_IDS.userDispatcher,
        unit.organization_id,
        unit.id,
        JSON.stringify({
          vehicleCode: unit.vehicle_code,
          evidenceId: evId,
          expiresAt,
          validityMinutes,
        }),
        summary,
        nowIso,
      ]
    );

    renewedVehicles.push(unit.vehicle_code);
  }

  return { renewedVehicles, expiresAt };
}
