import type { DatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { toTrustnetTruthState } from '../trustnet/trustnet.states.js';
import { estimateTravelFeasibility } from '../allocation/travel-estimation.service.js';
import type {
  CapabilityTruthState,
  CapacityConfirmationState,
  HospitalRecommendationItem,
  ReferralStatus,
} from './referral.types.js';

interface RawHospitalRow {
  id: string;
  organization_id: string;
  facility_code: string;
  name: string;
  facility_type: string;
  jurisdiction_code: string;
  latitude: number | null;
  longitude: number | null;
  operating_status: string;
  affordability_band: string | null;
  passport_status: string | null;
  passport_expiry: string | null;
  capabilities: Array<{ code: string; state: string }> | null;
  latest_capacity_status: string | null;
  latest_capacity_state: string | null;
  latest_capacity_observed_at: string | null;
  latest_capacity_expires_at: string | null;
  latest_available_beds: number | null;
  existing_referral_status: string | null;
}

function mapCapabilityTruthState(
  rawState: string | null | undefined,
  passportExpiry: string | null,
  nowMs: number
): CapabilityTruthState {
  const truth = toTrustnetTruthState(rawState);
  if (truth === 'VERIFIED_CURRENT') {
    if (passportExpiry && new Date(passportExpiry).getTime() <= nowMs) {
      return 'STALE_CAPABILITY';
    }
    return 'VERIFIED_CAPABILITY';
  }
  if (truth === 'REPORTED') return 'REPORTED_CAPABILITY';
  if (truth === 'STALE') return 'STALE_CAPABILITY';
  return 'UNKNOWN_CAPABILITY';
}

function mapCapacityConfirmation(
  capStatus: string | null,
  capVerState: string | null,
  capObservedAt: string | null,
  capExpiresAt: string | null,
  availableBeds: number | null,
  nowMs: number
): {
  state: CapacityConfirmationState;
  ageMinutes: number | null;
  note: string;
} {
  if (!capObservedAt || !capStatus) {
    return {
      state: 'UNCONFIRMED',
      ageMinutes: null,
      note: 'CAPACITY UNCONFIRMED — no capacity observation recorded.',
    };
  }

  const ageMinutes = Math.max(0, Math.round((nowMs - new Date(capObservedAt).getTime()) / 60_000));
  const isExpired = capExpiresAt ? new Date(capExpiresAt).getTime() <= nowMs : true;

  if (isExpired || capVerState !== 'VERIFIED_CURRENT') {
    return {
      state: 'UNCONFIRMED',
      ageMinutes,
      note: isExpired
        ? `CAPACITY UNCONFIRMED — last observation (${ageMinutes}m ago) expired.`
        : `CAPACITY UNCONFIRMED — observation state is ${capVerState ?? 'UNKNOWN'}.`,
    };
  }

  if (capStatus === 'DIVERTING') {
    return {
      state: 'DIVERTING',
      ageMinutes,
      note: 'Facility reported active diversion.',
    };
  }
  if (capStatus === 'CONSTRAINED' || availableBeds === 0) {
    return {
      state: 'CONSTRAINED',
      ageMinutes,
      note: `Facility capacity reported constrained (${availableBeds ?? 0} beds observed ${ageMinutes}m ago).`,
    };
  }
  return {
    state: 'CONFIRMED_AVAILABLE',
    ageMinutes,
    note: `Verified capacity snapshot (${availableBeds ?? 'n/a'} beds observed ${ageMinutes}m ago) — does not guarantee case acceptance.`,
  };
}

/**
 * Generates an explainable, DB-backed shortlist of potential receiving hospitals.
 * Strictly separates capability verification from time-sensitive capacity confirmation.
 * Never auto-selects or auto-refers — dispatcher retains decision authority.
 */
export async function getHospitalRecommendationsForMission(
  db: DatabaseClient,
  tenantId: string,
  missionId: string,
  options?: { requiredCapabilityCode?: string }
): Promise<{
  missionId: string;
  missionCode: string;
  requiredCapabilityCode: string;
  originLocationLabel: string;
  hospitals: HospitalRecommendationItem[];
}> {
  const mRes = await db.query<{
    id: string;
    mission_code: string;
    jurisdiction_code: string;
    category_code: string;
    location_label: string;
    latitude: number | null;
    longitude: number | null;
    assessed_capability: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.jurisdiction_code,
            ic.code AS category_code,
            loc.location_label, loc.latitude, loc.longitude,
            ea.required_capability_code AS assessed_capability
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     JOIN incident_categories ic ON ic.id = er.incident_category_id
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     LEFT JOIN LATERAL (
       SELECT required_capability_code
       FROM emergency_assessments a
       WHERE a.emergency_request_id = er.id
       ORDER BY a.recorded_at DESC
       LIMIT 1
     ) ea ON TRUE
     WHERE cm.id = $1 AND cm.tenant_id = $2`,
    [missionId, tenantId]
  );

  const mission = mRes.rows[0];
  if (!mission) {
    throw Errors.notFound('Care Mission not found.');
  }

  const requiredCapabilityCode =
    options?.requiredCapabilityCode ||
    mission.assessed_capability ||
    (mission.category_code === 'CARDIAC_EVENT' ? 'CRITICAL_CARE' : 'EMERGENCY_ED');

  const nowMs = Date.now();
  const hRes = await db.query<RawHospitalRow>(
    `SELECT h.id, h.organization_id, h.facility_code, h.name, h.facility_type,
            h.jurisdiction_code, h.latitude, h.longitude, h.operating_status,
            h.affordability_band,
            tp.verification_status AS passport_status,
            tp.expiry_timestamp AS passport_expiry,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object('code', fc.capability_code, 'state', fc.verification_state)
                  ORDER BY fc.capability_code
                ),
                '[]'::json
              )
              FROM facility_capabilities fc
              WHERE fc.hospital_id = h.id
            ) AS capabilities,
            cap.capacity_status AS latest_capacity_status,
            cap.verification_state AS latest_capacity_state,
            cap.observed_at AS latest_capacity_observed_at,
            cap.expires_at AS latest_capacity_expires_at,
            cap.available_beds AS latest_available_beds,
            rr.status AS existing_referral_status
     FROM hospitals h
     LEFT JOIN trustnet_passports tp
       ON tp.tenant_id = h.tenant_id
      AND tp.resource_type = 'HOSPITAL'
      AND tp.resource_id = h.id
     LEFT JOIN LATERAL (
       SELECT capacity_status, verification_state, observed_at, expires_at, available_beds
       FROM facility_capacity_records fcr
       WHERE fcr.hospital_id = h.id
       ORDER BY fcr.observed_at DESC
       LIMIT 1
     ) cap ON TRUE
     LEFT JOIN LATERAL (
       SELECT status
       FROM referral_requests req
       WHERE req.care_mission_id = $2
         AND req.receiving_hospital_id = h.id
       ORDER BY req.attempt_sequence DESC
       LIMIT 1
     ) rr ON TRUE
     WHERE h.tenant_id = $1
     ORDER BY h.name ASC`,
    [tenantId, missionId]
  );

  const items: HospitalRecommendationItem[] = hRes.rows.map((h) => {
    const caps = Array.isArray(h.capabilities) ? h.capabilities : [];
    const matchingCap = caps.find((c) => c.code === requiredCapabilityCode);
    const hasRequiredCapability = Boolean(matchingCap);

    // Effective capability truth prefers the specific capability record, intersected with passport staleness
    const capTruth: CapabilityTruthState = matchingCap
      ? mapCapabilityTruthState(matchingCap.state, h.passport_expiry, nowMs)
      : 'UNKNOWN_CAPABILITY';

    const capacity = mapCapacityConfirmation(
      h.latest_capacity_status,
      h.latest_capacity_state,
      h.latest_capacity_observed_at,
      h.latest_capacity_expires_at,
      h.latest_available_beds,
      nowMs
    );

    const travel = estimateTravelFeasibility(
      mission.latitude,
      mission.longitude,
      h.latitude,
      h.longitude
    );

    const jurisdictionEligible = h.jurisdiction_code === mission.jurisdiction_code;
    const isOperational =
      h.operating_status === 'OPERATIONAL' || h.operating_status === 'LIMITED_DIVERSION';

    const inclusionReasons: string[] = [];
    const exclusionReasons: string[] = [];

    if (jurisdictionEligible) {
      inclusionReasons.push(`Authorized in jurisdiction ${h.jurisdiction_code}.`);
    } else {
      exclusionReasons.push(`Outside mission jurisdiction (${h.jurisdiction_code} ≠ ${mission.jurisdiction_code}).`);
    }

    if (h.operating_status === 'CLOSED' || h.operating_status === 'FULL_DIVERSION') {
      exclusionReasons.push(`Hospital operating status is ${h.operating_status}.`);
    } else if (h.operating_status === 'LIMITED_DIVERSION') {
      inclusionReasons.push('Operating with LIMITED_DIVERSION notice; explicit hospital review required.');
    } else {
      inclusionReasons.push(`Operating status: ${h.operating_status}.`);
    }

    if (!hasRequiredCapability) {
      exclusionReasons.push(`Required capability ${requiredCapabilityCode} is not listed for this facility.`);
    } else if (capTruth === 'VERIFIED_CAPABILITY') {
      inclusionReasons.push(`${requiredCapabilityCode} is VERIFIED_CAPABILITY.`);
    } else {
      exclusionReasons.push(`${requiredCapabilityCode} evidence is ${capTruth} (not currently verified).`);
    }

    if (capacity.state === 'UNCONFIRMED') {
      inclusionReasons.push('Capacity is UNCONFIRMED (separate from capability verification).');
    } else if (capacity.state === 'DIVERTING' || capacity.state === 'CONSTRAINED') {
      exclusionReasons.push(capacity.note);
    }

    const eligibleForReferral =
      jurisdictionEligible && isOperational && hasRequiredCapability;

    return {
      hospitalId: h.id,
      organizationId: h.organization_id,
      facilityCode: h.facility_code,
      hospitalName: h.name,
      facilityType: h.facility_type,
      jurisdictionCode: h.jurisdiction_code,
      operatingStatus: h.operating_status,
      affordabilityBand: h.affordability_band,
      capabilityTruthState: capTruth,
      trustnetPassportStatus: toTrustnetTruthState(h.passport_status),
      requiredCapabilityCode,
      matchingCapabilities: caps.map((c) => c.code),
      hasRequiredCapability,
      capacityConfirmationState: capacity.state,
      capacityObservationAgeMinutes: capacity.ageMinutes,
      capacitySourceNote: capacity.note,
      distanceMeters: travel.distanceMeters,
      etaSeconds: travel.etaSeconds,
      etaMinSeconds: travel.etaMinSeconds,
      etaMaxSeconds: travel.etaMaxSeconds,
      etaRangeLabel: travel.etaRangeLabel,
      etaSource: travel.etaSource,
      isSimulatedEta: true,
      routeConfidence: travel.routeConfidence,
      jurisdictionEligible,
      existingReferralStatus: (h.existing_referral_status as ReferralStatus | null) ?? null,
      eligibleForReferral,
      inclusionReasons,
      exclusionReasons,
    };
  });

  // Sort deterministically: eligible first, verified capability first, then ETA, then name
  items.sort((a, b) => {
    if (a.eligibleForReferral !== b.eligibleForReferral) return a.eligibleForReferral ? -1 : 1;
    const capOrder = (s: CapabilityTruthState) =>
      s === 'VERIFIED_CAPABILITY' ? 0 : s === 'REPORTED_CAPABILITY' ? 1 : s === 'STALE_CAPABILITY' ? 2 : 3;
    const cDiff = capOrder(a.capabilityTruthState) - capOrder(b.capabilityTruthState);
    if (cDiff !== 0) return cDiff;
    const etaA = a.etaSeconds ?? Number.POSITIVE_INFINITY;
    const etaB = b.etaSeconds ?? Number.POSITIVE_INFINITY;
    if (etaA !== etaB) return etaA - etaB;
    return a.hospitalName.localeCompare(b.hospitalName);
  });

  return {
    missionId: mission.id,
    missionCode: mission.mission_code,
    requiredCapabilityCode,
    originLocationLabel: mission.location_label,
    hospitals: items,
  };
}
