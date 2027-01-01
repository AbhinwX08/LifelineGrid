import crypto from 'node:crypto';
import type { DatabaseClient } from '../config/database.js';
import { renewDemoReadiness } from './renew-demo-readiness.js';
import { seedDemoUrbanCapacity } from './seed-demo-urban-capacity.js';
import { SEED_IDS } from './seed-ids.js';

/**
 * Repeatable, non-destructive HAPPY-PATH synthetic demo reset.
 *
 * Keeps all 6 intentional Edge Case / Failure Testing showcase ambulances UNTOUCHED:
 *   AMB-A1 (SUSPENDED), AMB-B2 (STALE), AMB-H1 (REPORTED),
 *   AMB-H2 (SUSPENDED), AMB-H3 (UNKNOWN), AMB-M5 (STALE)
 *
 * Strictly NEVER:
 * - Drops/truncates tables or deletes historical missions/audit logs
 * - Weakens eligibility gates, reserve minimums (Urban Central stays 2), RBAC, or audit logging
 * - Touches non-demo data or runs when NODE_ENV=production
 */
const HAPPY_PATH_URBAN_CODES = ['AMB-C3', 'AMB-M4', 'AMB-U1', 'AMB-U2', 'AMB-U3'] as const;
const HAPPY_PATH_ALL_CODES = [...HAPPY_PATH_URBAN_CODES, 'AMB-C4'] as const;
const EDGE_CASE_CODES = ['AMB-A1', 'AMB-B2', 'AMB-H1', 'AMB-H2', 'AMB-H3', 'AMB-M5'] as const;
const HAPPY_PATH_HOSPITALS = ['HOSP-NORTH-02', 'HOSP-CITY-01'] as const;

export interface HappyPathDemoResetResult {
  resetTag: string;
  addedUrbanUnits: string[];
  releasedStaleAssignments: number;
  resetAvailableUnits: string[];
  renewedVehicles: string[];
  validityExpiresAt: string;
  urbanReserveCheck: {
    zoneCode: string;
    minRecommendedActiveUnits: number;
    availableVerifiedUnits: number;
    remainingAfterOneDispatch: number;
    reserveBreachRisk: boolean;
  };
  readyHospitals: Array<{
    facilityCode: string;
    operatingStatus: string;
    availableEdBeds: number;
  }>;
  edgeCaseUnitsPreserved: readonly string[];
}

export async function resetHappyPathDemo(tx: DatabaseClient): Promise<HappyPathDemoResetResult> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error(
      'SAFETY BLOCK: Happy-path demo reset must never run when NODE_ENV=production.'
    );
  }

  const nowIso = new Date().toISOString();
  const resetTag = crypto.randomUUID().slice(0, 8).toUpperCase();

  // 1. Ensure the 3 Urban Central synthetic reserve units exist (idempotent)
  const capacityRes = await seedDemoUrbanCapacity(tx);

  // 2. Cancel lingering demo OFFERED/ACCEPTED assignments on happy-path demo units ONLY
  //    (never deletes historical mission/assignment rows — preserves full audit history).
  const cancelledRes = await tx.query<{ id: string }>(
    `UPDATE ambulance_assignments aa
     SET assignment_status = 'CANCELLED',
         decline_note = $3
     FROM ambulances a, care_missions cm, tenants t
     WHERE aa.ambulance_id = a.id
       AND aa.care_mission_id = cm.id
       AND a.tenant_id = t.id
       AND t.id = $1
       AND t.is_demo = TRUE
       AND a.is_demo = TRUE
       AND cm.is_demo = TRUE
       AND a.vehicle_code = ANY($2::text[])
       AND aa.assignment_status IN ('OFFERED', 'ACCEPTED')
     RETURNING aa.id`,
    [SEED_IDS.tenantDemo, [...HAPPY_PATH_ALL_CODES], `DEMO_HAPPY_PATH_RESET_${resetTag}`]
  );

  // 3. Return happy-path demo units to AVAILABLE (with status history rows)
  const unitsRes = await tx.query<{
    id: string;
    vehicle_code: string;
    operational_status: string;
  }>(
    `SELECT a.id, a.vehicle_code, a.operational_status
     FROM ambulances a
     JOIN tenants t ON t.id = a.tenant_id
     WHERE a.tenant_id = $1
       AND t.is_demo = TRUE
       AND a.is_demo = TRUE
       AND a.vehicle_code = ANY($2::text[])
       AND a.readiness_state <> 'SUSPENDED_OUT_OF_SERVICE'
     ORDER BY a.vehicle_code ASC`,
    [SEED_IDS.tenantDemo, [...HAPPY_PATH_ALL_CODES]]
  );

  const resetAvailableUnits: string[] = [];
  for (const unit of unitsRes.rows) {
    if (unit.operational_status !== 'AVAILABLE') {
      await tx.query(
        `UPDATE ambulances
         SET operational_status = 'AVAILABLE',
             last_location_at = $2,
             updated_at = $2
         WHERE id = $1 AND is_demo = TRUE`,
        [unit.id, nowIso]
      );
      await tx.query(
        `INSERT INTO ambulance_status_history (
           ambulance_id, previous_status, new_status, changed_by_user_id, reason, source, changed_at
         ) VALUES ($1,$2,'AVAILABLE',$3,$4,'SEED',$5)`,
        [
          unit.id,
          unit.operational_status,
          SEED_IDS.userAdmin,
          `Happy-path synthetic demo reset #${resetTag}`,
          nowIso,
        ]
      );
    } else {
      // Refresh simulated location timestamp so location freshness gate never stalls.
      await tx.query(
        `UPDATE ambulances SET last_location_at = $2, updated_at = $2 WHERE id = $1 AND is_demo = TRUE`,
        [unit.id, nowIso]
      );
    }
    resetAvailableUnits.push(unit.vehicle_code);
  }

  // 4. Legitimately renew TRUSTNET passports & crew shift check-ins for 8 hours (480m max)
  const renewed = await renewDemoReadiness(tx, { validityMinutes: 480 });

  // 5. Ensure happy-path demo receiving hospitals are OPERATIONAL with available synthetic ED beds
  const readyHospitals: HappyPathDemoResetResult['readyHospitals'] = [];
  for (const code of HAPPY_PATH_HOSPITALS) {
    const hRes = await tx.query<{ id: string; facility_code: string; operating_status: string }>(
      `UPDATE hospitals h
       SET operating_status = 'OPERATIONAL',
           last_updated_at = $3
       FROM tenants t
       WHERE h.tenant_id = t.id
         AND t.id = $1
         AND t.is_demo = TRUE
         AND h.is_demo = TRUE
         AND h.facility_code = $2
       RETURNING h.id, h.facility_code, h.operating_status`,
      [SEED_IDS.tenantDemo, code, nowIso]
    );
    const hosp = hRes.rows[0];
    if (!hosp) continue;

    // Ensure an EMERGENCY_ED department exists and has synthetic ED capacity (>= 4 available beds)
    const deptRes = await tx.query<{ id: string }>(
      `SELECT id FROM hospital_departments
       WHERE hospital_id = $1 AND is_active = TRUE
       ORDER BY (department_code = 'EMERGENCY_ED') DESC, department_code ASC
       LIMIT 1`,
      [hosp.id]
    );
    const deptId = deptRes.rows[0]?.id;
    let availableEdBeds = 0;

    if (deptId) {
      const ledgerRes = await tx.query<{
        id: string;
        total_beds: number;
        reserved_beds: number;
        occupied_beds: number;
      }>(
        `INSERT INTO hospital_bed_ledger (
           tenant_id, hospital_id, department_id, bed_category,
           total_beds, reserved_beds, occupied_beds, is_synthetic, version_number, created_at, updated_at
         ) VALUES ($1,$2,$3,'ED',10,0,4,TRUE,1,$4,$4)
         ON CONFLICT (hospital_id, department_id, bed_category) DO UPDATE
           SET total_beds = GREATEST(hospital_bed_ledger.total_beds, 10),
               reserved_beds = 0,
               occupied_beds = LEAST(hospital_bed_ledger.occupied_beds, 5),
               updated_at = $4
         RETURNING id, total_beds, reserved_beds, occupied_beds`,
        [SEED_IDS.tenantDemo, hosp.id, deptId, nowIso]
      );
      const row = ledgerRes.rows[0];
      if (row) {
        availableEdBeds = Math.max(0, row.total_beds - row.reserved_beds - row.occupied_beds);
      }
    }

    readyHospitals.push({
      facilityCode: hosp.facility_code,
      operatingStatus: hosp.operating_status,
      availableEdBeds,
    });
  }

  // 6. Compute live Urban Central reserve check (never weakens min_recommended_active_units = 2!)
  const zoneRes = await tx.query<{
    min_recommended_active_units: number;
    available_verified: number;
  }>(
    `SELECT z.min_recommended_active_units,
            (SELECT count(*)::int
             FROM ambulances a
             JOIN trustnet_passports tp ON tp.resource_type = 'AMBULANCE' AND tp.resource_id = a.id
             WHERE a.service_zone_id = z.id
               AND a.is_demo = TRUE
               AND a.operational_status = 'AVAILABLE'
               AND a.readiness_state = 'VERIFIED_CURRENT'
               AND tp.verification_status = 'VERIFIED_CURRENT'
               AND tp.expiry_timestamp > NOW()) AS available_verified
     FROM ambulance_service_zones z
     WHERE z.tenant_id = $1 AND z.zone_code = 'ZONE-URBAN-CENTRAL'`,
    [SEED_IDS.tenantDemo]
  );
  const minUnits = zoneRes.rows[0]?.min_recommended_active_units ?? 2;
  const availVerified = zoneRes.rows[0]?.available_verified ?? 0;
  const remainingAfter = Math.max(0, availVerified - 1);

  return {
    resetTag,
    addedUrbanUnits: capacityRes.addedVehicles,
    releasedStaleAssignments: cancelledRes.rowCount ?? 0,
    resetAvailableUnits,
    renewedVehicles: renewed.renewedVehicles,
    validityExpiresAt: renewed.expiresAt,
    urbanReserveCheck: {
      zoneCode: 'ZONE-URBAN-CENTRAL',
      minRecommendedActiveUnits: minUnits,
      availableVerifiedUnits: availVerified,
      remainingAfterOneDispatch: remainingAfter,
      reserveBreachRisk: remainingAfter < minUnits,
    },
    readyHospitals,
    edgeCaseUnitsPreserved: EDGE_CASE_CODES,
  };
}
