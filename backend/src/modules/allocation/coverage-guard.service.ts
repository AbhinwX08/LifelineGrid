import type { DatabaseClient } from '../../config/database.js';
import { isSuspendedState, toTrustnetTruthState } from '../trustnet/trustnet.states.js';
import type {
  AmbulanceCandidateRow,
  CoverageImpactEvaluation,
} from './allocation.types.js';
import { discoverAmbulanceCandidates } from './eligibility-engine.service.js';

export interface DistrictCoverageSummary {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  zoneType: string;
  jurisdictionCode: string;
  crossDistrictSupportAllowed: boolean;
  registeredCount: number;
  operationallyAvailableCount: number;
  committedCount: number;
  suspendedOrOosCount: number;
  verifiedEligibleCount: number;
  minReserveUnits: number;
  reserveMargin: number;
  coverageStatus: 'ADEQUATE' | 'AT_MINIMUM' | 'BELOW_RESERVE' | 'NO_ELIGIBLE_UNITS';
  guardSeverity: 'NONE' | 'ADVISORY' | 'WARNING' | 'CRITICAL_GAP';
}

interface ZoneRow {
  id: string;
  zone_code: string;
  name: string;
  zone_type: string;
  jurisdiction_code: string;
  min_recommended_active_units: number;
  cross_district_support_allowed: boolean;
}

export function isBaselineVerifiedEligible(
  candidate: AmbulanceCandidateRow,
  nowMs: number = Date.now()
): boolean {
  if (candidate.operator_auth_status !== 'AUTHORIZED') return false;
  if (candidate.operational_status !== 'AVAILABLE') return false;
  if (candidate.has_active_assignment) return false;
  if (candidate.has_blocking_maintenance) return false;
  if (isSuspendedState(candidate.readiness_state)) return false;

  const truth = toTrustnetTruthState(candidate.passport_status ?? candidate.readiness_state);
  if (truth !== 'VERIFIED_CURRENT') return false;
  if (candidate.passport_expiry && new Date(candidate.passport_expiry).getTime() <= nowMs) {
    return false;
  }

  if (candidate.active_crew_count <= 0) return false;
  if (candidate.active_shift_status !== 'ACTIVE') return false;
  if (
    candidate.active_shift_checkin_status !== 'ACKNOWLEDGED' &&
    candidate.active_shift_checkin_status !== 'RENEWED'
  ) {
    return false;
  }
  if (
    !candidate.active_shift_next_due ||
    new Date(candidate.active_shift_next_due).getTime() <= nowMs
  ) {
    return false;
  }

  const hasFailedMandatoryEq = candidate.equipment_items.some(
    (e) => e.isMandatory && e.condition !== 'OPERATIONAL'
  );
  if (hasFailedMandatoryEq) return false;

  return true;
}

function classifyZoneStatus(
  verifiedEligibleCount: number,
  minReserveUnits: number
): DistrictCoverageSummary['coverageStatus'] {
  if (verifiedEligibleCount === 0) return 'NO_ELIGIBLE_UNITS';
  if (verifiedEligibleCount < minReserveUnits) return 'BELOW_RESERVE';
  if (verifiedEligibleCount === minReserveUnits) return 'AT_MINIMUM';
  return 'ADEQUATE';
}

function toGuardSeverity(
  status: DistrictCoverageSummary['coverageStatus']
): DistrictCoverageSummary['guardSeverity'] {
  if (status === 'NO_ELIGIBLE_UNITS') return 'CRITICAL_GAP';
  if (status === 'BELOW_RESERVE') return 'WARNING';
  if (status === 'AT_MINIMUM') return 'ADVISORY';
  return 'NONE';
}

/**
 * Computes real-time district coverage from DB fleet & TRUSTNET state.
 * Distinguishes registered units vs operationally available vs actually verified eligible!
 */
export async function computeDistrictCoverage(
  db: DatabaseClient,
  tenantId: string,
  options?: { zoneId?: string; now?: Date }
): Promise<DistrictCoverageSummary[]> {
  const nowMs = (options?.now ?? new Date()).getTime();
  const params: unknown[] = [tenantId];
  let whereZone = '';
  if (options?.zoneId) {
    params.push(options.zoneId);
    whereZone = ` AND id = $${params.length}`;
  }

  const zonesRes = await db.query<ZoneRow>(
    `SELECT id, zone_code, name, zone_type, jurisdiction_code,
            min_recommended_active_units,
            COALESCE(cross_district_support_allowed, TRUE) AS cross_district_support_allowed
     FROM ambulance_service_zones
     WHERE tenant_id = $1${whereZone}
     ORDER BY zone_code ASC`,
    params
  );

  const candidates = await discoverAmbulanceCandidates(db, tenantId, {
    zoneId: options?.zoneId,
  });

  const byZone = new Map<string, AmbulanceCandidateRow[]>();
  for (const c of candidates) {
    const list = byZone.get(c.service_zone_id) ?? [];
    list.push(c);
    byZone.set(c.service_zone_id, list);
  }

  return zonesRes.rows.map((z) => {
    const units = byZone.get(z.id) ?? [];
    const registeredCount = units.length;
    const operationallyAvailableCount = units.filter(
      (u) => u.operational_status === 'AVAILABLE' && !u.has_active_assignment
    ).length;
    const committedCount = units.filter(
      (u) =>
        u.has_active_assignment ||
        ['ASSIGNED', 'EN_ROUTE_TO_PATIENT', 'AT_PICKUP_LOCATION', 'TRANSPORTING'].includes(
          u.operational_status
        )
    ).length;
    const suspendedOrOosCount = units.filter(
      (u) =>
        u.operational_status === 'OUT_OF_SERVICE' ||
        u.operational_status === 'SUSPENDED' ||
        isSuspendedState(u.readiness_state)
    ).length;
    const verifiedEligibleCount = units.filter((u) => isBaselineVerifiedEligible(u, nowMs)).length;

      const coverageStatus = classifyZoneStatus(verifiedEligibleCount, z.min_recommended_active_units);
    return {
      zoneId: z.id,
      zoneCode: z.zone_code,
      zoneName: z.name,
      zoneType: z.zone_type,
      jurisdictionCode: z.jurisdiction_code,
      crossDistrictSupportAllowed: Boolean(z.cross_district_support_allowed),
      registeredCount,
      operationallyAvailableCount,
      committedCount,
      suspendedOrOosCount,
      verifiedEligibleCount,
      minReserveUnits: z.min_recommended_active_units,
      reserveMargin: verifiedEligibleCount - z.min_recommended_active_units,
      coverageStatus,
      guardSeverity: toGuardSeverity(coverageStatus),
    };
  });
}

/**
 * Evaluates the Coverage Guard impact if a specific candidate ambulance is dispatched.
 * Strictly advisory — never auto-holds, auto-moves, or auto-dispatches units.
 */
export function evaluateCoverageImpact(
  candidate: AmbulanceCandidateRow,
  eligibleBeforeInZone: number,
  isCandidateEligible: boolean
): CoverageImpactEvaluation {
  const minReserve = candidate.min_recommended_active_units;
  const eligibleAfter = isCandidateEligible
    ? Math.max(0, eligibleBeforeInZone - 1)
    : eligibleBeforeInZone;
  const reserveBreached = isCandidateEligible && eligibleAfter < minReserve;

  let impactLevel: CoverageImpactEvaluation['impactLevel'] = 'NONE';
  let severity: CoverageImpactEvaluation['severity'] = 'NONE';
  let warningMessage = `${candidate.zone_name} remains above minimum reserve (${eligibleBeforeInZone} -> ${eligibleAfter}, min ${minReserve}).`;

  if (!isCandidateEligible) {
    impactLevel = 'NONE';
    severity = 'NONE';
    warningMessage = `Candidate is ineligible; dispatching is blocked regardless of ${candidate.zone_name} reserve (${eligibleBeforeInZone}, min ${minReserve}).`;
  } else if (eligibleAfter === 0 && minReserve > 0) {
    impactLevel = 'HIGH';
    severity = 'CRITICAL_GAP';
    warningMessage = `CRITICAL GAP: Assigning ${candidate.vehicle_code} leaves ${candidate.zone_name} with 0 verified eligible units (minimum reserve: ${minReserve}). Explicit coverage override required.`;
  } else if (reserveBreached) {
    impactLevel = 'MODERATE';
    severity = 'WARNING';
    warningMessage = `RESERVE BREACH: Assigning ${candidate.vehicle_code} reduces ${candidate.zone_name} from ${eligibleBeforeInZone} to ${eligibleAfter} verified eligible unit(s) (minimum reserve: ${minReserve}). Explicit coverage override required.`;
  } else if (eligibleAfter === minReserve) {
    impactLevel = 'LOW';
    severity = 'ADVISORY';
    warningMessage = `ADVISORY: Assigning ${candidate.vehicle_code} brings ${candidate.zone_name} to its minimum reserve (${eligibleBeforeInZone} -> ${eligibleAfter}, min ${minReserve}).`;
  }

  return {
    homeZoneId: candidate.service_zone_id,
    homeZoneCode: candidate.zone_code,
    homeZoneName: candidate.zone_name,
    eligibleBefore: eligibleBeforeInZone,
    eligibleAfter,
    minReserveUnits: minReserve,
    reserveBreached,
    impactLevel,
    severity,
    warningMessage,
  };
}
