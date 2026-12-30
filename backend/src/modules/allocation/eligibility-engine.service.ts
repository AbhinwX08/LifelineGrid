import type { DatabaseClient } from '../../config/database.js';
import {
  isSuspendedState,
  toTrustnetTruthState,
  type TrustnetTruthState,
} from '../trustnet/trustnet.states.js';
import type {
  AmbulanceCandidateRow,
  CapabilityMatchDetail,
  ExclusionCode,
  GateResult,
  MissionRequirements,
} from './allocation.types.js';

interface RawCandidateQueryRow {
  ambulance_id: string;
  tenant_id: string;
  vehicle_code: string;
  registration_reference: string;
  operator_id: string;
  operator_name: string;
  organization_id: string;
  operator_auth_status: string;
  ambulance_type_code: string;
  tier_rank: number;
  service_zone_id: string;
  zone_code: string;
  zone_name: string;
  zone_jurisdiction_code: string;
  min_recommended_active_units: number;
  cross_district_support_allowed: boolean;
  operational_status: string;
  readiness_state: string;
  current_latitude: number | null;
  current_longitude: number | null;
  service_capabilities: string[] | null;
  passport_status: string | null;
  passport_expiry: string | null;
  passport_reason: string | null;
  has_active_assignment: boolean;
  has_blocking_maintenance: boolean;
  active_crew_count: number | string;
  active_shift_status: string | null;
  active_shift_checkin_status: string | null;
  active_shift_next_due: string | null;
  equipment_items: Array<{ code: string; condition: string; isMandatory: boolean }> | null;
}

/**
 * Discovers candidate ambulances strictly from the relational database.
 * PGlite & PostgreSQL 16+ compatible (no PostGIS-only functions required here).
 * PostGIS spatial pre-filtering can be plugged in behind this service later.
 */
export async function discoverAmbulanceCandidates(
  db: DatabaseClient,
  tenantId: string,
  options?: { zoneId?: string }
): Promise<AmbulanceCandidateRow[]> {
  const params: unknown[] = [tenantId];
  let zoneFilter = '';
  if (options?.zoneId) {
    params.push(options.zoneId);
    zoneFilter = ` AND a.service_zone_id = $${params.length}`;
  }

  const res = await db.query<RawCandidateQueryRow>(
    `SELECT a.id AS ambulance_id,
            a.tenant_id,
            a.vehicle_code,
            a.registration_reference,
            ao.id AS operator_id,
            ao.operator_name,
            ao.organization_id,
            ao.authorization_status AS operator_auth_status,
            at.code AS ambulance_type_code,
            at.tier_rank,
            asz.id AS service_zone_id,
            asz.zone_code,
            asz.name AS zone_name,
            asz.jurisdiction_code AS zone_jurisdiction_code,
            asz.min_recommended_active_units,
            COALESCE(asz.cross_district_support_allowed, TRUE) AS cross_district_support_allowed,
            a.operational_status,
            a.readiness_state,
            a.current_latitude,
            a.current_longitude,
            a.service_capabilities,
            tp.verification_status AS passport_status,
            tp.expiry_timestamp AS passport_expiry,
            tp.status_reason AS passport_reason,
            EXISTS (
              SELECT 1 FROM ambulance_assignments aa
              WHERE aa.ambulance_id = a.id
                AND aa.assignment_status IN (
                  'OFFERED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP',
                  'AT_PICKUP', 'TRANSPORTING', 'AT_HOSPITAL'
                )
            ) AS has_active_assignment,
            EXISTS (
              SELECT 1 FROM ambulance_maintenance_records amr
              WHERE amr.tenant_id = a.tenant_id
                AND amr.ambulance_id = a.id
                AND amr.maintenance_status = 'IN_PROGRESS'
                AND amr.is_demo = FALSE
                AND amr.is_synthetic = FALSE
            ) AS has_blocking_maintenance,
            (
              SELECT COUNT(*)::int
              FROM ambulance_crews ac
              JOIN crew_members cm ON cm.crew_id = ac.id
              WHERE ac.ambulance_id = a.id
                AND ac.is_active = TRUE
                AND cm.status = 'ACTIVE'
            ) AS active_crew_count,
            sh.shift_status AS active_shift_status,
            sh.checkin_status AS active_shift_checkin_status,
            sh.next_checkin_due AS active_shift_next_due,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'code', eq.equipment_code,
                    'condition', eq.operational_condition,
                    'isMandatory', eq.is_mandatory
                  )
                  ORDER BY eq.equipment_code
                ),
                '[]'::json
              )
              FROM ambulance_equipment eq
              WHERE eq.ambulance_id = a.id
            ) AS equipment_items
     FROM ambulances a
     JOIN ambulance_operators ao ON ao.id = a.operator_id
     JOIN ambulance_types at ON at.id = a.ambulance_type_id
     JOIN ambulance_service_zones asz ON asz.id = a.service_zone_id
     LEFT JOIN trustnet_passports tp
       ON tp.tenant_id = a.tenant_id
      AND tp.resource_type = 'AMBULANCE'
      AND tp.resource_id = a.id
     LEFT JOIN LATERAL (
       SELECT csr.shift_status, csr.checkin_status, csr.next_checkin_due
       FROM crew_shift_records csr
       JOIN ambulance_crews ac ON ac.id = csr.crew_id
       WHERE csr.ambulance_id = a.id
         AND ac.is_active = TRUE
       ORDER BY
         CASE WHEN csr.shift_status = 'ACTIVE' THEN 0 ELSE 1 END,
         csr.shift_start DESC
       LIMIT 1
     ) sh ON TRUE
     WHERE a.tenant_id = $1${zoneFilter}
     ORDER BY a.vehicle_code ASC`,
    params
  );

  return res.rows.map((r) => ({
    ...r,
    service_capabilities: Array.isArray(r.service_capabilities) ? r.service_capabilities : [],
    active_crew_count: Number(r.active_crew_count ?? 0),
    equipment_items: Array.isArray(r.equipment_items) ? r.equipment_items : [],
  }));
}

export interface CandidateEligibilityEvaluation {
  isEligible: boolean;
  trustnetState: TrustnetTruthState;
  gates: GateResult[];
  failedGateCodes: GateResult['gateCode'][];
  exclusionCodes: ExclusionCode[];
  exclusionReasons: string[];
  capabilityMatch: CapabilityMatchDetail;
  isCrossDistrict: boolean;
}

/**
 * Evaluates all 8 mandatory eligibility gates for a single candidate ambulance.
 * Low ETA or proximity NEVER compensates for a failed mandatory gate.
 * All failures are collected so secondary exclusion reasons are never hidden.
 */
export function evaluateCandidateEligibility(
  candidate: AmbulanceCandidateRow,
  requirements: Pick<
    MissionRequirements,
    | 'jurisdictionCode'
    | 'serviceZoneId'
    | 'requiredMinTierRank'
    | 'requiredVehicleCategory'
    | 'requiredCapabilities'
    | 'requiredEquipmentCodes'
  >,
  now: Date = new Date()
): CandidateEligibilityEvaluation {
  const gates: GateResult[] = [];
  const exclusionCodes = new Set<ExclusionCode>();
  const exclusionReasons: string[] = [];

  const nowMs = now.getTime();
  const baseTruth = toTrustnetTruthState(candidate.passport_status ?? candidate.readiness_state);
  const passportExpiryMs = candidate.passport_expiry
    ? new Date(candidate.passport_expiry).getTime()
    : null;
  const isPassportExpired =
    baseTruth === 'VERIFIED_CURRENT' && passportExpiryMs !== null && passportExpiryMs <= nowMs;
  const effectiveTruth: TrustnetTruthState = isPassportExpired ? 'STALE' : baseTruth;

  // 1. AUTHORIZED_OPERATOR
  const opAuthorized = candidate.operator_auth_status === 'AUTHORIZED';
  gates.push({
    gateCode: 'AUTHORIZED_OPERATOR',
    passed: opAuthorized,
    observedValue: candidate.operator_auth_status,
    expectedValue: 'AUTHORIZED',
    detail: opAuthorized
      ? `Operator ${candidate.operator_name} is authorized.`
      : `Operator ${candidate.operator_name} status is ${candidate.operator_auth_status}.`,
    exclusionCodes: opAuthorized ? [] : ['RESOURCE_NOT_REGISTERED'],
  });

  // 2. SERVICE_AREA_MATCH (allows cross-district support when policy permits)
  const isCrossDistrict = candidate.service_zone_id !== requirements.serviceZoneId;
  const sameJurisdiction = candidate.zone_jurisdiction_code === requirements.jurisdictionCode;
  const serviceAreaOk =
    sameJurisdiction && (!isCrossDistrict || candidate.cross_district_support_allowed);
  gates.push({
    gateCode: 'SERVICE_AREA_MATCH',
    passed: serviceAreaOk,
    observedValue: `${candidate.zone_code} (${candidate.zone_jurisdiction_code})`,
    expectedValue: isCrossDistrict
      ? `${requirements.jurisdictionCode} with cross-district support allowed`
      : requirements.jurisdictionCode,
    detail: !sameJurisdiction
      ? `Resource jurisdiction ${candidate.zone_jurisdiction_code} is not authorized for ${requirements.jurisdictionCode}.`
      : isCrossDistrict
        ? candidate.cross_district_support_allowed
          ? `Cross-district support from ${candidate.zone_code} is authorized by zone policy.`
          : `Cross-district dispatch from ${candidate.zone_code} is disallowed by zone policy.`
        : `Home service zone ${candidate.zone_code} matches mission zone.`,
    exclusionCodes: serviceAreaOk ? [] : ['JURISDICTION_NOT_AUTHORISED'],
  });

  // 3. VEHICLE_CATEGORY_MATCH (checks tier rank from DB, never ambulance name string)
  const categoryOk = candidate.tier_rank >= requirements.requiredMinTierRank;
  gates.push({
    gateCode: 'VEHICLE_CATEGORY_MATCH',
    passed: categoryOk,
    observedValue: `${candidate.ambulance_type_code} (tier ${candidate.tier_rank})`,
    expectedValue: `${requirements.requiredVehicleCategory} (tier >= ${requirements.requiredMinTierRank})`,
    detail: categoryOk
      ? `Vehicle category ${candidate.ambulance_type_code} meets minimum tier ${requirements.requiredMinTierRank}.`
      : `Vehicle category ${candidate.ambulance_type_code} (tier ${candidate.tier_rank}) is below required ${requirements.requiredVehicleCategory} (tier ${requirements.requiredMinTierRank}).`,
    exclusionCodes: categoryOk ? [] : ['REQUIRED_CAPABILITY_MISSING'],
  });

  // 4. CREW_DUTY_READY (active crew + active shift + unexpired acknowledgement)
  const crewExclusions: ExclusionCode[] = [];
  let crewDetail = 'Active crew assigned with current shift readiness acknowledgement.';
  const shiftDueMs = candidate.active_shift_next_due
    ? new Date(candidate.active_shift_next_due).getTime()
    : null;
  const shiftAckCurrent =
    (candidate.active_shift_checkin_status === 'ACKNOWLEDGED' ||
      candidate.active_shift_checkin_status === 'RENEWED') &&
    shiftDueMs !== null &&
    shiftDueMs > nowMs;

  if (candidate.active_crew_count <= 0) {
    crewExclusions.push('CREW_NOT_ASSIGNED');
    crewDetail = 'No active crew member is assigned to this ambulance.';
  } else if (candidate.active_shift_status !== 'ACTIVE') {
    crewExclusions.push('CREW_SHIFT_INACTIVE');
    crewDetail = `Assigned crew shift is not active (${candidate.active_shift_status ?? 'NONE'}).`;
  } else if (!shiftAckCurrent) {
    crewExclusions.push('CREW_READINESS_STALE');
    crewDetail =
      shiftDueMs !== null && shiftDueMs <= nowMs
        ? 'Crew shift readiness acknowledgement has expired.'
        : `Crew shift check-in is ${candidate.active_shift_checkin_status ?? 'UNCONFIRMED'}.`;
  }

  gates.push({
    gateCode: 'CREW_DUTY_READY',
    passed: crewExclusions.length === 0,
    observedValue: `${candidate.active_crew_count} crew / shift ${candidate.active_shift_status ?? 'NONE'} / checkin ${candidate.active_shift_checkin_status ?? 'NONE'}`,
    expectedValue: '>=1 active crew, ACTIVE shift, current unexpired check-in',
    detail: crewDetail,
    exclusionCodes: crewExclusions,
  });

  // 5. REQUIRED_EQUIPMENT (actual ambulance_equipment rows, never assumed)
  const eqByCode = new Map(candidate.equipment_items.map((e) => [e.code, e]));
  const missingEq: string[] = [];
  const degradedEq: string[] = [];
  for (const reqCode of requirements.requiredEquipmentCodes) {
    const item = eqByCode.get(reqCode);
    if (!item) {
      missingEq.push(reqCode);
    } else if (item.condition !== 'OPERATIONAL') {
      degradedEq.push(`${reqCode} (${item.condition})`);
    }
  }
  const failedMandatory = candidate.equipment_items
    .filter((e) => e.isMandatory && e.condition !== 'OPERATIONAL')
    .map((e) => `${e.code} (${e.condition})`);
  const uniqueFailedEq = Array.from(new Set([...degradedEq, ...failedMandatory]));
  const eqOk = missingEq.length === 0 && uniqueFailedEq.length === 0;
  gates.push({
    gateCode: 'REQUIRED_EQUIPMENT',
    passed: eqOk,
    observedValue: eqOk
      ? 'All required & mandatory equipment operational'
      : [
          missingEq.length ? `missing: ${missingEq.join(', ')}` : '',
          uniqueFailedEq.length ? `not ready: ${uniqueFailedEq.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('; '),
    expectedValue:
      requirements.requiredEquipmentCodes.length > 0
        ? requirements.requiredEquipmentCodes.join(', ')
        : 'All mandatory onboard equipment operational',
    detail: eqOk
      ? 'Onboard required and mandatory equipment items are recorded as OPERATIONAL.'
      : `Equipment readiness check failed (${[
          missingEq.length ? `missing ${missingEq.join(', ')}` : '',
          uniqueFailedEq.length ? `degraded/failed ${uniqueFailedEq.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('; ')}).`,
    exclusionCodes: eqOk ? [] : ['EQUIPMENT_NOT_READY'],
  });

  // 6. OPERATIONAL_STATE_AVAILABLE (not suspended, not OOS, not already committed)
  const opExclusions: ExclusionCode[] = [];
  const opIssues: string[] = [];
  if (candidate.operational_status === 'SUSPENDED' || isSuspendedState(candidate.readiness_state)) {
    opExclusions.push('RESOURCE_SUSPENDED');
    opIssues.push('vehicle is operationally suspended');
  } else if (candidate.operational_status === 'OUT_OF_SERVICE') {
    opExclusions.push('RESOURCE_UNAVAILABLE');
    opIssues.push('vehicle is OUT_OF_SERVICE');
  } else if (candidate.operational_status !== 'AVAILABLE') {
    opExclusions.push('RESOURCE_UNAVAILABLE');
    opIssues.push(`vehicle operational status is ${candidate.operational_status}`);
  }
  if (candidate.has_active_assignment) {
    opExclusions.push('RESOURCE_ALREADY_ASSIGNED');
    opIssues.push('vehicle is already committed to another active mission');
  }
  if (candidate.has_blocking_maintenance) {
    opExclusions.push('RESOURCE_UNAVAILABLE');
    opIssues.push('vehicle has an active non-synthetic IN_PROGRESS maintenance restriction');
  }
  const opStateOk = opExclusions.length === 0;
  gates.push({
    gateCode: 'OPERATIONAL_STATE_AVAILABLE',
    passed: opStateOk,
    observedValue: `${candidate.operational_status}${candidate.has_active_assignment ? ' (ACTIVE_ASSIGNMENT)' : ''}`,
    expectedValue: 'AVAILABLE with no active assignment',
    detail: opStateOk
      ? 'Vehicle is AVAILABLE and uncommitted.'
      : `Operational restriction: ${opIssues.join('; ')}.`,
    exclusionCodes: opExclusions,
  });

  // 7. EVIDENCE_FRESHNESS (canonical TRUSTNET dual-layer truth state evaluation)
  let trustOk = effectiveTruth === 'VERIFIED_CURRENT';
  const trustExclusions: ExclusionCode[] = [];
  let trustDetail = 'TRUSTNET evidence passport is VERIFIED_CURRENT and unexpired.';
  if (!trustOk) {
    switch (effectiveTruth) {
      case 'SUSPENDED':
        trustExclusions.push('RESOURCE_SUSPENDED');
        trustDetail = candidate.passport_reason || 'Resource TRUSTNET passport is SUSPENDED.';
        break;
      case 'STALE':
        trustExclusions.push('TRUSTNET_STALE');
        trustDetail = isPassportExpired
          ? 'TRUSTNET evidence validity period has expired; re-verification required.'
          : candidate.passport_reason || 'TRUSTNET evidence is STALE.';
        break;
      case 'REPORTED':
        trustExclusions.push('TRUSTNET_REPORTED');
        trustDetail =
          candidate.passport_reason ||
          'Information is self-REPORTED and has not completed verification.';
        break;
      case 'UNKNOWN':
      default:
        trustExclusions.push('TRUSTNET_UNKNOWN');
        trustDetail =
          candidate.passport_reason || 'Insufficient TRUSTNET evidence to confirm readiness.';
        break;
    }
  }
  gates.push({
    gateCode: 'EVIDENCE_FRESHNESS',
    passed: trustOk,
    observedValue: effectiveTruth,
    expectedValue: 'VERIFIED_CURRENT (unexpired)',
    detail: trustDetail,
    exclusionCodes: trustExclusions,
  });

  // 8. SERVICE_CAPABILITY_MATCH (actual DB capability array + verified evidence!)
  const presentCaps: string[] = [];
  const missingCaps: string[] = [];
  const capSet = new Set(candidate.service_capabilities);
  for (const cap of requirements.requiredCapabilities) {
    if (capSet.has(cap)) {
      presentCaps.push(cap);
    } else {
      missingCaps.push(cap);
    }
  }

  let capStatus: CapabilityMatchDetail['status'] = 'COMPLETE';
  const capExclusions: ExclusionCode[] = [];
  let capDetail =
    requirements.requiredCapabilities.length > 0
      ? `Required capabilities verified: ${presentCaps.join(', ')}.`
      : 'No specialized extra service capability required beyond vehicle category.';

  if (missingCaps.length > 0) {
    capStatus = 'INCOMPLETE';
    capExclusions.push('REQUIRED_CAPABILITY_MISSING');
    capDetail = `Missing required service capability: ${missingCaps.join(', ')}.`;
  } else if (requirements.requiredCapabilities.length > 0 && effectiveTruth !== 'VERIFIED_CURRENT') {
    capStatus = 'UNKNOWN';
    capExclusions.push('CAPABILITY_NOT_VERIFIED');
    capDetail = `Listed capability (${presentCaps.join(', ')}) is not backed by VERIFIED_CURRENT evidence (${effectiveTruth}).`;
  }

  const capabilityMatch: CapabilityMatchDetail = {
    status: capStatus,
    required: requirements.requiredCapabilities,
    present: presentCaps,
    missing: missingCaps,
    verificationState: effectiveTruth,
    detail: capDetail,
  };

  gates.push({
    gateCode: 'SERVICE_CAPABILITY_MATCH',
    passed: capExclusions.length === 0,
    observedValue: `${candidate.service_capabilities.join(', ') || 'NONE'} (${effectiveTruth})`,
    expectedValue: requirements.requiredCapabilities.join(', ') || 'Standard category capability',
    detail: capDetail,
    exclusionCodes: capExclusions,
  });

  const failedGateCodes: GateResult['gateCode'][] = [];
  for (const gate of gates) {
    if (!gate.passed) {
      failedGateCodes.push(gate.gateCode);
      exclusionReasons.push(`${gate.gateCode}: ${gate.detail}`);
      for (const code of gate.exclusionCodes) {
        exclusionCodes.add(code);
      }
    }
  }

  return {
    isEligible: failedGateCodes.length === 0,
    trustnetState: effectiveTruth,
    gates,
    failedGateCodes,
    exclusionCodes: Array.from(exclusionCodes),
    exclusionReasons,
    capabilityMatch,
    isCrossDistrict,
  };
}
