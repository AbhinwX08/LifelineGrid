import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { getRoutingProvider } from '../allocation/routing-provider.js';
import { estimateTravelFeasibility } from '../allocation/travel-estimation.service.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { isSuspendedState, toTrustnetTruthState } from '../trustnet/trustnet.states.js';
import type {
  CapabilityTruthState,
  CapacityConfirmationState,
  HospitalBedLedgerStatus,
  HospitalCapabilitySnapshotItem,
  HospitalCostDataStatus,
  HospitalDataFreshness,
  HospitalEligibilityReasonCode,
  HospitalEligibilityResult,
  HospitalEvaluationOptions,
  HospitalRecommendationItem,
  HospitalRecommendationResponse,
  HospitalResourceAvailabilitySummary,
  HospitalScoreBreakdown,
  HospitalVerificationSummary,
  ReferralStatus,
} from './referral.types.js';

export const HOSPITAL_RANKING_ALGORITHM_VERSION = 'hospital-suitability-v2.0';

/**
 * Clinical and operational suitability dominate; affordability is strictly secondary (0.05)
 * and missing cost data receives a neutral score (never treated as free/zero).
 */
export const HOSPITAL_RANKING_WEIGHTS = {
  clinicalCapability: 0.3,
  facilityAndSpecialist: 0.2,
  bedAndIcuAvailability: 0.18,
  operationalAndFreshness: 0.12,
  travelTime: 0.15,
  affordabilitySecondary: 0.05,
} as const;

const CAPABILITY_FRESHNESS_MAX_HOURS = 24;

interface RawCapabilityJson {
  code: string;
  name: string;
  category: string;
  state: string;
  lastVerifiedAt: string | null;
  departmentActive: boolean | null;
}

interface RawDepartmentJson {
  code: string;
  name: string;
  isActive: boolean;
}

interface RawServiceJson {
  code: string;
  name: string;
  status: string;
}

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
  info_source?: string | null;
  is_demo: boolean;
  passport_status: string | null;
  passport_expiry: string | null;
  capabilities: RawCapabilityJson[] | null;
  departments: RawDepartmentJson[] | null;
  services: RawServiceJson[] | null;
  active_staff_count: number | string;
  active_physician_count: number | string;
  latest_capacity_status: string | null;
  latest_capacity_state: string | null;
  latest_capacity_source?: string | null;
  latest_capacity_observed_at: string | null;
  latest_capacity_expires_at: string | null;
  latest_total_beds: number | null;
  latest_available_beds: number | null;
  latest_critical_care_beds: number | null;
  existing_referral_status: string | null;
}

interface BedLedgerAggregate {
  configured: boolean;
  totalBeds: number;
  reservedBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  icuTotalBeds: number | null;
  icuReservedBeds: number | null;
  icuOccupiedBeds: number | null;
  icuAvailableBeds: number | null;
  expiredReservationsCount: number;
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

function toSnapshotStatus(
  rawState: string,
  expired: boolean
): HospitalCapabilitySnapshotItem['status'] {
  if (rawState === 'SUSPENDED_OUT_OF_SERVICE') return 'VERIFIED_UNAVAILABLE';
  if (rawState === 'VERIFIED_CURRENT') return expired ? 'STALE' : 'VERIFIED_AVAILABLE';
  if (rawState === 'REPORTED') return 'REPORTED_UNVERIFIED';
  if (rawState === 'STALE') return 'STALE';
  return 'UNKNOWN';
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
 * Safely loads aggregated hospital_bed_ledger + expired reservation counts in ONE batched query.
 * Gracefully reports `LEDGER_UNAVAILABLE` if migration 0017 has not been applied to this DB.
 */
async function loadBedLedgersSafe(
  db: DatabaseClient,
  tenantId: string
): Promise<{
  status: 'LEDGER_AVAILABLE' | 'LEDGER_UNAVAILABLE';
  byHospitalId: Map<string, BedLedgerAggregate>;
}> {
  try {
    const tblCheck = await db.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_name = 'hospital_bed_ledger'
       ) AS exists`
    );
    if (!tblCheck.rows[0]?.exists) {
      return { status: 'LEDGER_UNAVAILABLE', byHospitalId: new Map() };
    }

    const [ledgerRes, expRes] = await Promise.all([
      db.query<{
        hospital_id: string;
        bed_category: string;
        total_beds: number;
        reserved_beds: number;
        occupied_beds: number;
      }>(
        `SELECT hospital_id, bed_category, total_beds, reserved_beds, occupied_beds
         FROM hospital_bed_ledger
         WHERE tenant_id = $1`,
        [tenantId]
      ),
      db.query<{ hospital_id: string; expired_count: string }>(
        `SELECT hospital_id, COUNT(*)::text AS expired_count
         FROM hospital_bed_reservations
         WHERE tenant_id = $1
           AND status = 'RESERVED'
           AND expires_at IS NOT NULL
           AND expires_at <= CURRENT_TIMESTAMP
         GROUP BY hospital_id`,
        [tenantId]
      ),
    ]);

    const expiredByHosp = new Map<string, number>();
    for (const r of expRes.rows) {
      expiredByHosp.set(r.hospital_id, Number(r.expired_count));
    }

    const byHospitalId = new Map<string, BedLedgerAggregate>();
    for (const row of ledgerRes.rows) {
      const agg = byHospitalId.get(row.hospital_id) ?? {
        configured: true,
        totalBeds: 0,
        reservedBeds: 0,
        occupiedBeds: 0,
        availableBeds: 0,
        icuTotalBeds: null,
        icuReservedBeds: null,
        icuOccupiedBeds: null,
        icuAvailableBeds: null,
        expiredReservationsCount: expiredByHosp.get(row.hospital_id) ?? 0,
      };
      const avail = Math.max(0, row.total_beds - row.reserved_beds - row.occupied_beds);
      agg.totalBeds += row.total_beds;
      agg.reservedBeds += row.reserved_beds;
      agg.occupiedBeds += row.occupied_beds;
      agg.availableBeds += avail;

      if (row.bed_category === 'ICU') {
        agg.icuTotalBeds = (agg.icuTotalBeds ?? 0) + row.total_beds;
        agg.icuReservedBeds = (agg.icuReservedBeds ?? 0) + row.reserved_beds;
        agg.icuOccupiedBeds = (agg.icuOccupiedBeds ?? 0) + row.occupied_beds;
        agg.icuAvailableBeds = (agg.icuAvailableBeds ?? 0) + avail;
      }
      byHospitalId.set(row.hospital_id, agg);
    }

    return { status: 'LEDGER_AVAILABLE', byHospitalId };
  } catch {
    return { status: 'LEDGER_UNAVAILABLE', byHospitalId: new Map() };
  }
}

export interface HospitalEligibilityContext {
  missionJurisdictionCode: string;
  requiredCapabilityCode: string;
  requiredDepartmentCode?: string;
  requiredServiceCodes?: string[];
  requireIcu?: boolean;
  requireSpecialistOnDuty?: boolean;
  nowMs: number;
  ledgerPoolStatus: 'LEDGER_AVAILABLE' | 'LEDGER_UNAVAILABLE';
  ledger: BedLedgerAggregate | undefined;
}

/**
 * Pure, deterministic hospital eligibility gate evaluation.
 * Executes strictly BEFORE ranking. Missing/unknown data is NEVER treated as confirmed availability.
 */
export function evaluateHospitalEligibility(
  h: RawHospitalRow,
  ctx: HospitalEligibilityContext
): {
  eligibility: HospitalEligibilityResult;
  capTruth: CapabilityTruthState;
  hasRequiredCapability: boolean;
  inclusionReasons: string[];
  jurisdictionEligible: boolean;
  isOperational: boolean;
} {
  const evaluatedAt = new Date(ctx.nowMs).toISOString();
  const caps = Array.isArray(h.capabilities) ? h.capabilities : [];
  const depts = Array.isArray(h.departments) ? h.departments : [];
  const services = Array.isArray(h.services) ? h.services : [];

  const passportTruth = toTrustnetTruthState(h.passport_status);
  const passportExpired = Boolean(
    h.passport_expiry && new Date(h.passport_expiry).getTime() <= ctx.nowMs
  );

  let verifiedCount = 0;
  let reportedCount = 0;
  let staleCount = 0;
  let unknownCount = 0;
  let suspendedCount = 0;

  const capabilitySnapshot: HospitalCapabilitySnapshotItem[] = caps.map((c) => {
    const lastVerMs = c.lastVerifiedAt ? new Date(c.lastVerifiedAt).getTime() : null;
    const isAgeStale =
      lastVerMs !== null &&
      ctx.nowMs - lastVerMs > CAPABILITY_FRESHNESS_MAX_HOURS * 60 * 60_000;
    const expired = Boolean(passportExpired || isAgeStale);
    const status = toSnapshotStatus(c.state, expired);

    if (status === 'VERIFIED_AVAILABLE') verifiedCount++;
    else if (status === 'REPORTED_UNVERIFIED') reportedCount++;
    else if (status === 'STALE') staleCount++;
    else if (status === 'VERIFIED_UNAVAILABLE') suspendedCount++;
    else unknownCount++;

    return {
      code: c.code,
      name: c.name,
      category: c.category,
      status,
      rawVerificationState: c.state,
      departmentActive: c.departmentActive,
      lastVerifiedAt: c.lastVerifiedAt,
      expired,
      isSynthetic: h.is_demo,
    };
  });

  const verificationSummary: HospitalVerificationSummary = {
    passportStatus: passportTruth,
    passportExpired,
    verifiedCount,
    reportedCount,
    staleCount,
    unknownCount,
    suspendedCount,
    isSynthetic: h.is_demo,
  };

  const capacity = mapCapacityConfirmation(
    h.latest_capacity_status,
    h.latest_capacity_state,
    h.latest_capacity_observed_at,
    h.latest_capacity_expires_at,
    h.latest_available_beds,
    ctx.nowMs
  );

  let bedLedgerStatus: HospitalBedLedgerStatus = 'LEDGER_UNAVAILABLE';
  let totalBeds: number | null = h.latest_total_beds;
  let occupiedBeds: number | null = null;
  let reservedBeds: number | null = null;
  let availableBeds: number | null = h.latest_available_beds;
  let icuTotalBeds: number | null = null;
  let icuReservedBeds: number | null = null;
  let icuOccupiedBeds: number | null = null;
  let icuAvailableBeds: number | null = h.latest_critical_care_beds;
  let expiredReservationsCount = 0;

  if (ctx.ledgerPoolStatus === 'LEDGER_AVAILABLE') {
    if (ctx.ledger?.configured) {
      bedLedgerStatus = 'LEDGER_ACTIVE';
      totalBeds = ctx.ledger.totalBeds;
      occupiedBeds = ctx.ledger.occupiedBeds;
      reservedBeds = ctx.ledger.reservedBeds;
      availableBeds = ctx.ledger.availableBeds;
      icuTotalBeds = ctx.ledger.icuTotalBeds;
      icuReservedBeds = ctx.ledger.icuReservedBeds;
      icuOccupiedBeds = ctx.ledger.icuOccupiedBeds;
      icuAvailableBeds = ctx.ledger.icuAvailableBeds;
      expiredReservationsCount = ctx.ledger.expiredReservationsCount;
    } else {
      bedLedgerStatus = 'NOT_CONFIGURED';
    }
  }

  const resourceAvailabilitySummary: HospitalResourceAvailabilitySummary = {
    bedLedgerStatus,
    totalBeds,
    occupiedBeds,
    reservedBeds,
    availableBeds,
    expiredReservationsCount,
    icuTotalBeds,
    icuReservedBeds,
    icuOccupiedBeds,
    icuAvailableBeds,
    capacityConfirmationState: capacity.state,
    observationAgeMinutes: capacity.ageMinutes,
    sourceNote:
      bedLedgerStatus === 'LEDGER_ACTIVE'
        ? `Synthetic bed ledger active (${availableBeds} available, ${reservedBeds} reserved, ${occupiedBeds} occupied${expiredReservationsCount > 0 ? `, ${expiredReservationsCount} expired hold(s)` : ''}).`
        : bedLedgerStatus === 'LEDGER_UNAVAILABLE'
          ? `${capacity.note} (Bed ledger table unavailable in this DB environment; capacity not fabricated.)`
          : capacity.note,
  };

  const reasonCodes: HospitalEligibilityReasonCode[] = [];
  const exclusionReasons: string[] = [];
  const inclusionReasons: string[] = [];
  let hardFail = false;
  let requiresHumanReview = false;

  // 1. Jurisdiction check
  const jurisdictionEligible = h.jurisdiction_code === ctx.missionJurisdictionCode;
  if (jurisdictionEligible) {
    inclusionReasons.push(`Authorized in jurisdiction ${h.jurisdiction_code}.`);
  } else {
    hardFail = true;
    reasonCodes.push('OUTSIDE_JURISDICTION');
    exclusionReasons.push(
      `Outside mission jurisdiction (${h.jurisdiction_code} ≠ ${ctx.missionJurisdictionCode}).`
    );
  }

  // 2. Hospital active / operational status check
  const isOperational =
    h.operating_status === 'OPERATIONAL' || h.operating_status === 'LIMITED_DIVERSION';
  if (h.operating_status === 'CLOSED') {
    hardFail = true;
    reasonCodes.push('HOSPITAL_INACTIVE', 'HOSPITAL_NOT_ACCEPTING_REFERRALS');
    exclusionReasons.push('Hospital operating status is CLOSED.');
  } else if (h.operating_status === 'FULL_DIVERSION') {
    hardFail = true;
    reasonCodes.push('HOSPITAL_FULL_DIVERSION', 'HOSPITAL_NOT_ACCEPTING_REFERRALS');
    exclusionReasons.push('Hospital operating status is FULL_DIVERSION.');
  } else if (h.operating_status === 'UNKNOWN') {
    hardFail = true;
    requiresHumanReview = true;
    reasonCodes.push('HOSPITAL_INACTIVE');
    exclusionReasons.push('Hospital operating status is UNKNOWN.');
  } else if (h.operating_status === 'LIMITED_DIVERSION') {
    requiresHumanReview = true;
    reasonCodes.push('LIMITED_DIVERSION_REVIEW_REQUIRED');
    inclusionReasons.push('Operating with LIMITED_DIVERSION notice; explicit hospital review required.');
  } else {
    inclusionReasons.push(`Operating status: ${h.operating_status}.`);
  }

  // 3. TRUSTNET passport status
  if (isSuspendedState(passportTruth)) {
    hardFail = true;
    reasonCodes.push('TRUSTNET_SUSPENDED');
    exclusionReasons.push('TRUSTNET hospital passport is SUSPENDED.');
  } else if (passportExpired) {
    requiresHumanReview = true;
    reasonCodes.push('TRUSTNET_PASSPORT_EXPIRED');
    exclusionReasons.push('TRUSTNET hospital passport verification has expired.');
  }

  // 4. Required capability check & freshness
  const matchingCap = caps.find((c) => c.code === ctx.requiredCapabilityCode);
  const matchingSnap = capabilitySnapshot.find((c) => c.code === ctx.requiredCapabilityCode);
  const hasRequiredCapability = Boolean(matchingCap);
  const capTruth: CapabilityTruthState = matchingCap
    ? mapCapabilityTruthState(matchingCap.state, h.passport_expiry, ctx.nowMs)
    : 'UNKNOWN_CAPABILITY';

  if (!matchingCap || !matchingSnap) {
    hardFail = true;
    reasonCodes.push('REQUIRED_CAPABILITY_MISSING');
    exclusionReasons.push(
      `Required capability ${ctx.requiredCapabilityCode} is not listed for this facility.`
    );
  } else if (matchingSnap.status === 'VERIFIED_UNAVAILABLE') {
    hardFail = true;
    reasonCodes.push('REQUIRED_FACILITY_UNAVAILABLE');
    exclusionReasons.push(
      `Required capability ${ctx.requiredCapabilityCode} is marked SUSPENDED_OUT_OF_SERVICE.`
    );
  } else if (matchingSnap.departmentActive === false) {
    hardFail = true;
    reasonCodes.push('REQUIRED_DEPARTMENT_INACTIVE');
    exclusionReasons.push(
      `Department backing ${ctx.requiredCapabilityCode} is currently inactive.`
    );
  } else if (matchingSnap.status === 'VERIFIED_AVAILABLE') {
    inclusionReasons.push(`${ctx.requiredCapabilityCode} is VERIFIED_CAPABILITY.`);
  } else if (matchingSnap.status === 'STALE') {
    requiresHumanReview = true;
    reasonCodes.push('CAPABILITY_DATA_STALE');
    exclusionReasons.push(
      `${ctx.requiredCapabilityCode} evidence is STALE (re-verification required).`
    );
  } else if (matchingSnap.status === 'REPORTED_UNVERIFIED') {
    requiresHumanReview = true;
    reasonCodes.push('CAPABILITY_UNVERIFIED');
    exclusionReasons.push(
      `${ctx.requiredCapabilityCode} is self-REPORTED and not yet independently verified.`
    );
  } else {
    requiresHumanReview = true;
    reasonCodes.push('CAPABILITY_UNVERIFIED');
    exclusionReasons.push(`${ctx.requiredCapabilityCode} verification state is UNKNOWN.`);
  }

  // 5. Required department check (explicit option)
  if (ctx.requiredDepartmentCode) {
    const dept = depts.find((d) => d.code === ctx.requiredDepartmentCode);
    if (!dept || !dept.isActive) {
      hardFail = true;
      reasonCodes.push('REQUIRED_DEPARTMENT_INACTIVE');
      exclusionReasons.push(
        `Required department ${ctx.requiredDepartmentCode} is missing or inactive.`
      );
    }
  }

  // 6. Required services check (explicit option)
  if (ctx.requiredServiceCodes && ctx.requiredServiceCodes.length > 0) {
    for (const svcCode of ctx.requiredServiceCodes) {
      const svc = services.find((s) => s.code === svcCode);
      if (!svc || svc.status === 'UNAVAILABLE') {
        hardFail = true;
        reasonCodes.push('REQUIRED_SERVICE_UNAVAILABLE');
        exclusionReasons.push(`Required service ${svcCode} is unavailable or not listed.`);
      } else if (svc.status === 'LIMITED' || svc.status === 'UNKNOWN') {
        requiresHumanReview = true;
      }
    }
  }

  // 7. Specialist / duty physician availability check
  const activePhysicians = Number(h.active_physician_count ?? 0);
  if (ctx.requireSpecialistOnDuty && activePhysicians <= 0) {
    hardFail = true;
    reasonCodes.push('SPECIALIST_UNAVAILABLE');
    exclusionReasons.push('No active on-duty physician/specialist staff recorded.');
  }

  // 8. Bed & ICU availability check (prefers atomic ledger when active)
  if (capacity.state === 'DIVERTING') {
    hardFail = true;
    reasonCodes.push('CAPACITY_DIVERTING', 'HOSPITAL_NOT_ACCEPTING_REFERRALS');
    exclusionReasons.push(capacity.note);
  } else if (capacity.state === 'UNCONFIRMED') {
    requiresHumanReview = true;
    reasonCodes.push('CAPACITY_UNCONFIRMED');
    inclusionReasons.push('Capacity is UNCONFIRMED (separate from capability verification).');
  } else if (capacity.state === 'CONSTRAINED') {
    requiresHumanReview = true;
    exclusionReasons.push(capacity.note);
  }

  if (bedLedgerStatus === 'LEDGER_ACTIVE') {
    if ((availableBeds ?? 0) <= 0) {
      hardFail = true;
      reasonCodes.push('BED_UNAVAILABLE', 'RESOURCE_RESERVATION_CONFLICT');
      exclusionReasons.push(
        `Bed ledger shows 0 available beds (${reservedBeds} reserved, ${occupiedBeds} occupied of ${totalBeds}).`
      );
    }
    if (ctx.requireIcu && (icuAvailableBeds === null || icuAvailableBeds <= 0)) {
      hardFail = true;
      reasonCodes.push('ICU_UNAVAILABLE');
      exclusionReasons.push(
        `ICU bed required, but bed ledger shows ${icuAvailableBeds ?? 'unconfigured'} available ICU beds.`
      );
    }
  } else if (ctx.requireIcu) {
    if (capacity.state === 'CONFIRMED_AVAILABLE' && (icuAvailableBeds ?? 0) <= 0) {
      hardFail = true;
      reasonCodes.push('ICU_UNAVAILABLE');
      exclusionReasons.push('ICU bed required, but confirmed capacity snapshot shows 0 critical-care beds.');
    } else if (capacity.state !== 'CONFIRMED_AVAILABLE') {
      requiresHumanReview = true;
      if (!reasonCodes.includes('CAPACITY_UNCONFIRMED')) {
        reasonCodes.push('CAPACITY_UNCONFIRMED');
      }
      exclusionReasons.push('ICU availability cannot be confirmed from current capacity data; human confirmation required.');
    }
  }

  // Freshness classification
  let dataFreshness: HospitalDataFreshness = 'UNKNOWN';
  if (
    capTruth === 'VERIFIED_CAPABILITY' &&
    !passportExpired &&
    (capacity.state === 'CONFIRMED_AVAILABLE' || bedLedgerStatus === 'LEDGER_ACTIVE')
  ) {
    dataFreshness = 'FRESH';
  } else if (capTruth === 'STALE_CAPABILITY' || passportExpired) {
    dataFreshness = 'STALE';
  } else if (
    capTruth === 'VERIFIED_CAPABILITY' ||
    capTruth === 'REPORTED_CAPABILITY' ||
    capacity.state === 'CONFIRMED_AVAILABLE'
  ) {
    dataFreshness = 'PARTIAL';
  }

  const eligible = !hardFail;

  return {
    eligibility: {
      eligible,
      reasonCodes: Array.from(new Set(reasonCodes)),
      exclusionReasons,
      evaluatedAt,
      capabilitySnapshot,
      verificationSummary,
      resourceAvailabilitySummary,
      dataFreshness,
      requiresHumanReview,
    },
    capTruth,
    hasRequiredCapability,
    inclusionReasons,
    jurisdictionEligible,
    isOperational,
  };
}

function scoreAffordabilitySecondary(band: string | null): number {
  if (!band) return 50; // Missing cost is neutral — NEVER treated as zero/free!
  if (band === 'PUBLIC') return 100;
  if (band === 'LOW_COST') return 85;
  if (band === 'MODERATE') return 60;
  if (band === 'PREMIUM') return 35;
  return 50;
}

function scoreTravel(etaSeconds: number | null): number {
  if (etaSeconds === null) return 35;
  const minutes = etaSeconds / 60;
  if (minutes <= 8) return 100;
  if (minutes >= 60) return 10;
  return Number((100 - ((minutes - 8) / 52) * 90).toFixed(2));
}

function computeScoreBreakdown(item: RankedInternal): HospitalScoreBreakdown {
  const capScore =
    item.capabilityTruthState === 'VERIFIED_CAPABILITY'
      ? 100
      : item.capabilityTruthState === 'REPORTED_CAPABILITY'
        ? 62
        : item.capabilityTruthState === 'STALE_CAPABILITY'
          ? 35
          : 10;

  const specialistBase = item.eligibilityFlagHelper?.hasPhysician ? 100 : 55;
  const facilityAndSpecialist = item.reasonCodes.includes('REQUIRED_DEPARTMENT_INACTIVE')
    ? 0
    : item.reasonCodes.includes('REQUIRED_SERVICE_UNAVAILABLE')
      ? 20
      : specialistBase;

  const res = item.resourceAvailabilitySummary;
  let bedAndIcuAvailability = 45;
  if (res.bedLedgerStatus === 'LEDGER_ACTIVE') {
    bedAndIcuAvailability =
      (res.availableBeds ?? 0) >= 5 ? 100 : (res.availableBeds ?? 0) >= 1 ? 80 : 0;
  } else if (res.capacityConfirmationState === 'CONFIRMED_AVAILABLE') {
    bedAndIcuAvailability = (res.availableBeds ?? 0) >= 5 ? 95 : 75;
  } else if (res.capacityConfirmationState === 'CONSTRAINED') {
    bedAndIcuAvailability = 35;
  }

  const operationalAndFreshness =
    item.operatingStatus === 'OPERATIONAL'
      ? item.dataFreshness === 'FRESH'
        ? 100
        : item.dataFreshness === 'PARTIAL'
          ? 70
          : 40
      : 45;

  const travelTime = scoreTravel(item.etaSeconds);
  const affordabilitySecondary = scoreAffordabilitySecondary(item.affordabilityBand);

  return {
    clinicalCapability: Number(capScore.toFixed(2)),
    facilityAndSpecialist: Number(facilityAndSpecialist.toFixed(2)),
    bedAndIcuAvailability: Number(bedAndIcuAvailability.toFixed(2)),
    operationalAndFreshness: Number(operationalAndFreshness.toFixed(2)),
    travelTime: Number(travelTime.toFixed(2)),
    affordabilitySecondary: Number(affordabilitySecondary.toFixed(2)),
  };
}

// Helper symbol to pass internal physician presence cleanly without polluting public JSON
type RankedInternal = HospitalRecommendationItem & {
  eligibilityFlagHelper?: { hasPhysician: boolean };
};

function finalizeScoreAndRank(items: RankedInternal[], preferAffordability = false): HospitalRecommendationItem[] {
  const weights = preferAffordability
    ? {
        // Even when affordability is preferred, clinical suitability stays overwhelmingly dominant!
        clinicalCapability: 0.28,
        facilityAndSpecialist: 0.19,
        bedAndIcuAvailability: 0.17,
        operationalAndFreshness: 0.11,
        travelTime: 0.15,
        affordabilitySecondary: 0.1,
      }
    : HOSPITAL_RANKING_WEIGHTS;

  const eligible: RankedInternal[] = [];
  const ineligible: RankedInternal[] = [];

  for (const item of items) {
    if (item.eligible) {
      const breakdown = computeScoreBreakdown(item);
      const total = Number(
        (
          breakdown.clinicalCapability * weights.clinicalCapability +
          breakdown.facilityAndSpecialist * weights.facilityAndSpecialist +
          breakdown.bedAndIcuAvailability * weights.bedAndIcuAvailability +
          breakdown.operationalAndFreshness * weights.operationalAndFreshness +
          breakdown.travelTime * weights.travelTime +
          breakdown.affordabilitySecondary * weights.affordabilitySecondary
        ).toFixed(4)
      );
      eligible.push({ ...item, scoreBreakdown: breakdown, suitabilityScore: total });
    } else {
      ineligible.push({
        ...item,
        rankPosition: null,
        suitabilityScore: null,
        scoreBreakdown: null,
        rankingExplanation: `Excluded from ranked recommendations: ${item.exclusionReasons.join(' ')}`.trim(),
      });
    }
  }

  const capOrder = (s: CapabilityTruthState) =>
    s === 'VERIFIED_CAPABILITY' ? 0 : s === 'REPORTED_CAPABILITY' ? 1 : s === 'STALE_CAPABILITY' ? 2 : 3;

  eligible.sort((a, b) => {
    const sDiff = (b.suitabilityScore ?? 0) - (a.suitabilityScore ?? 0);
    if (Math.abs(sDiff) > 0.0001) return sDiff;
    const cDiff = capOrder(a.capabilityTruthState) - capOrder(b.capabilityTruthState);
    if (cDiff !== 0) return cDiff;
    const etaA = a.etaSeconds ?? Number.POSITIVE_INFINITY;
    const etaB = b.etaSeconds ?? Number.POSITIVE_INFINITY;
    if (etaA !== etaB) return etaA - etaB;
    const dA = a.distanceMeters ?? Number.POSITIVE_INFINITY;
    const dB = b.distanceMeters ?? Number.POSITIVE_INFINITY;
    if (dA !== dB) return dA - dB;
    return a.hospitalName.localeCompare(b.hospitalName);
  });

  ineligible.sort((a, b) => {
    if (a.eligibleForReferral !== b.eligibleForReferral) return a.eligibleForReferral ? -1 : 1;
    const cDiff = capOrder(a.capabilityTruthState) - capOrder(b.capabilityTruthState);
    if (cDiff !== 0) return cDiff;
    const etaA = a.etaSeconds ?? Number.POSITIVE_INFINITY;
    const etaB = b.etaSeconds ?? Number.POSITIVE_INFINITY;
    if (etaA !== etaB) return etaA - etaB;
    return a.hospitalName.localeCompare(b.hospitalName);
  });

  const stripHelper = (x: RankedInternal): HospitalRecommendationItem => {
    const { eligibilityFlagHelper: _unused, ...rest } = x;
    return rest;
  };

  const rankedEligible = eligible.map((item, idx) => {
    const rank = idx + 1;
    const costFragment =
      item.costDataStatus === 'BAND_ONLY_ESTIMATED'
        ? `Affordability band (${item.affordabilityBand}) considered only after clinical suitability.`
        : 'Cost data unavailable (neutral weight; never treated as zero).';
    const reviewFragment = item.requiresHumanReview
      ? ' Human verification recommended due to stale/unconfirmed evidence or diversion notice.'
      : '';
    return stripHelper({
      ...item,
      rankPosition: rank,
      rankingExplanation: `Rank #${rank} (score ${item.suitabilityScore}): ${item.requiredCapabilityCode} is ${item.capabilityTruthState}, capacity is ${item.capacityConfirmationState} (ledger=${item.resourceAvailabilitySummary.bedLedgerStatus}), travel ${item.etaRangeLabel} (${item.etaSource}). ${costFragment}${reviewFragment}`,
    });
  });

  return [...rankedEligible, ...ineligible.map(stripHelper)];
}

/**
 * Generates an explainable, DB-backed shortlist of potential receiving hospitals.
 * Strictly evaluates mandatory eligibility gates BEFORE deterministic ranking.
 * Never auto-selects, auto-refers, or fabricates capacity/costs.
 */
export async function getHospitalRecommendationsForMission(
  db: DatabaseClient,
  tenantId: string,
  missionId: string,
  options?: HospitalEvaluationOptions
): Promise<HospitalRecommendationResponse> {
  const evaluationId = crypto.randomUUID();
  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const evaluatedAt = now.toISOString();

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

  const [hRes, ledgerData] = await Promise.all([
    db.query<RawHospitalRow>(
      `SELECT h.id, h.organization_id, h.facility_code, h.name, h.facility_type,
              h.jurisdiction_code, h.latitude, h.longitude, h.operating_status,
              h.affordability_band, h.info_source, h.is_demo,
              tp.verification_status AS passport_status,
              tp.expiry_timestamp AS passport_expiry,
              (
                SELECT COALESCE(
                  json_agg(
                    json_build_object(
                      'code', fc.capability_code,
                      'name', fc.capability_name,
                      'category', fc.capability_category,
                      'state', fc.verification_state,
                      'lastVerifiedAt', fc.last_verified_at,
                      'departmentActive', hd.is_active
                    )
                    ORDER BY fc.capability_code
                  ),
                  '[]'::json
                )
                FROM facility_capabilities fc
                LEFT JOIN hospital_departments hd ON hd.id = fc.department_id
                WHERE fc.hospital_id = h.id
              ) AS capabilities,
              (
                SELECT COALESCE(
                  json_agg(
                    json_build_object(
                      'code', d.department_code,
                      'name', d.display_name,
                      'isActive', d.is_active
                    )
                    ORDER BY d.department_code
                  ),
                  '[]'::json
                )
                FROM hospital_departments d
                WHERE d.hospital_id = h.id
              ) AS departments,
              (
                SELECT COALESCE(
                  json_agg(
                    json_build_object(
                      'code', hs.service_code,
                      'name', hs.service_name,
                      'status', hs.service_status
                    )
                    ORDER BY hs.service_code
                  ),
                  '[]'::json
                )
                FROM hospital_services hs
                WHERE hs.hospital_id = h.id
              ) AS services,
              (
                SELECT COUNT(*)::int FROM hospital_staff st
                WHERE st.hospital_id = h.id AND st.status = 'ACTIVE'
              ) AS active_staff_count,
              (
                SELECT COUNT(*)::int FROM hospital_staff st
                WHERE st.hospital_id = h.id
                  AND st.status = 'ACTIVE'
                  AND st.staff_role IN ('DUTY_PHYSICIAN', 'ED_COORDINATOR')
              ) AS active_physician_count,
              cap.capacity_status AS latest_capacity_status,
              cap.verification_state AS latest_capacity_state,
              cap.source AS latest_capacity_source,
              cap.observed_at AS latest_capacity_observed_at,
              cap.expires_at AS latest_capacity_expires_at,
              cap.total_beds AS latest_total_beds,
              cap.available_beds AS latest_available_beds,
              cap.critical_care_beds_available AS latest_critical_care_beds,
              rr.status AS existing_referral_status
       FROM hospitals h
       LEFT JOIN trustnet_passports tp
         ON tp.tenant_id = h.tenant_id
        AND tp.resource_type = 'HOSPITAL'
        AND tp.resource_id = h.id
       LEFT JOIN LATERAL (
         SELECT capacity_status, verification_state, source, observed_at, expires_at,
                total_beds, available_beds, critical_care_beds_available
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
    ),
    loadBedLedgersSafe(db, tenantId),
  ]);

  const routingProvider = options?.useRoutingProvider ? getRoutingProvider() : null;
  let routingSourceUsed = 'SIMULATED_HAVERSINE_FALLBACK';

  const evaluatedItems: RankedInternal[] = await Promise.all(
    hRes.rows.map(async (h) => {
      const { eligibility, capTruth, hasRequiredCapability, inclusionReasons, jurisdictionEligible, isOperational } =
        evaluateHospitalEligibility(h, {
          missionJurisdictionCode: mission.jurisdiction_code,
          requiredCapabilityCode,
          requiredDepartmentCode: options?.requiredDepartmentCode,
          requiredServiceCodes: options?.requiredServiceCodes,
          requireIcu: options?.requireIcu,
          requireSpecialistOnDuty: options?.requireSpecialistOnDuty,
          nowMs,
          ledgerPoolStatus: ledgerData.status,
          ledger: ledgerData.byHospitalId.get(h.id),
        });

      let distanceMeters: number | null = null;
      let etaSeconds: number | null = null;
      let etaMinSeconds: number | null = null;
      let etaMaxSeconds: number | null = null;
      let etaRangeLabel = 'ETA unavailable';
      let etaSource = 'SIMULATED_HAVERSINE_FALLBACK';
      let isSimulatedEta = true;
      let routeConfidence = 'UNKNOWN';
      let routingProviderName = 'SIMULATED_HAVERSINE_FALLBACK';
      let distanceBasis = 'STRAIGHT_LINE_SIMULATED';

      if (routingProvider && routingProvider.isVerifiedExternal) {
        try {
          const routed = await routingProvider.calculate({
            originLat: mission.latitude,
            originLng: mission.longitude,
            destLat: h.latitude,
            destLng: h.longitude,
          });
          distanceMeters = routed.distanceMeters;
          etaSeconds = routed.etaSeconds;
          etaMinSeconds = routed.etaMinSeconds;
          etaMaxSeconds = routed.etaMaxSeconds;
          etaRangeLabel = routed.etaRangeLabel;
          etaSource = routed.etaSource;
          isSimulatedEta = routed.isSimulated;
          routeConfidence = routed.routeConfidence;
          routingProviderName = routed.providerName;
          distanceBasis = routed.distanceBasis;
          routingSourceUsed = routed.etaSource;
        } catch {
          const fb = estimateTravelFeasibility(mission.latitude, mission.longitude, h.latitude, h.longitude);
          distanceMeters = fb.distanceMeters;
          etaSeconds = fb.etaSeconds;
          etaMinSeconds = fb.etaMinSeconds;
          etaMaxSeconds = fb.etaMaxSeconds;
          etaRangeLabel = fb.etaRangeLabel;
          etaSource = fb.etaSource;
          isSimulatedEta = fb.isSimulated;
          routeConfidence = fb.routeConfidence;
          distanceBasis = fb.distanceBasis;
        }
      } else {
        const fb = estimateTravelFeasibility(mission.latitude, mission.longitude, h.latitude, h.longitude);
        distanceMeters = fb.distanceMeters;
        etaSeconds = fb.etaSeconds;
        etaMinSeconds = fb.etaMinSeconds;
        etaMaxSeconds = fb.etaMaxSeconds;
        etaRangeLabel = fb.etaRangeLabel;
        etaSource = fb.etaSource;
        isSimulatedEta = fb.isSimulated;
        routeConfidence = fb.routeConfidence;
        distanceBasis = fb.distanceBasis;
      }

      const costDataStatus: HospitalCostDataStatus = h.affordability_band
        ? 'BAND_ONLY_ESTIMATED'
        : 'UNAVAILABLE';
      const costNote = h.affordability_band
        ? `Estimated affordability band (${h.affordability_band}) — secondary factor; actual charges unverified.`
        : 'No cost/tariff data recorded — treated as neutral, never zero.';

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
        costDataStatus,
        costNote,
        capabilityTruthState: capTruth,
        trustnetPassportStatus: toTrustnetTruthState(h.passport_status),
        requiredCapabilityCode,
        matchingCapabilities: (h.capabilities ?? []).map((c) => c.code),
        hasRequiredCapability,
        capacityConfirmationState: eligibility.resourceAvailabilitySummary.capacityConfirmationState,
        capacityObservationAgeMinutes: eligibility.resourceAvailabilitySummary.observationAgeMinutes,
        capacitySourceNote: h.is_demo
          ? `SIMULATED DEMO: ${eligibility.resourceAvailabilitySummary.sourceNote}`
          : eligibility.resourceAvailabilitySummary.sourceNote,
        isDemo: Boolean(h.is_demo),
        infoSource: h.info_source ?? 'UNKNOWN',
        capacitySource: h.latest_capacity_source ?? null,
        isSimulatedCapacity:
          Boolean(h.is_demo) ||
          /SIMULAT|DEMO/i.test(h.info_source ?? '') ||
          /SIMULAT|DEMO/i.test(h.latest_capacity_source ?? ''),
        distanceMeters,
        etaSeconds,
        etaMinSeconds,
        etaMaxSeconds,
        etaRangeLabel,
        etaSource,
        isSimulatedEta,
        routeConfidence,
        routingProviderName,
        distanceBasis,
        jurisdictionEligible,
        existingReferralStatus: (h.existing_referral_status as ReferralStatus | null) ?? null,
        eligibleForReferral,
        eligible: eligibility.eligible,
        reasonCodes: eligibility.reasonCodes,
        requiresHumanReview: eligibility.requiresHumanReview,
        dataFreshness: eligibility.dataFreshness,
        rankPosition: null,
        suitabilityScore: null,
        scoreBreakdown: null,
        rankingExplanation: '',
        capabilitySnapshot: eligibility.capabilitySnapshot,
        verificationSummary: eligibility.verificationSummary,
        resourceAvailabilitySummary: eligibility.resourceAvailabilitySummary,
        inclusionReasons,
        exclusionReasons: eligibility.exclusionReasons,
        eligibilityFlagHelper: { hasPhysician: Number(h.active_physician_count ?? 0) > 0 },
      };
    })
  );

  const rankedAll = finalizeScoreAndRank(evaluatedItems, Boolean(options?.preferAffordability));
  const eligibleCount = rankedAll.filter((h) => h.eligible).length;
  const requiresHumanReviewCount = rankedAll.filter((h) => h.requiresHumanReview).length;

  const offset = Math.max(0, options?.offset ?? 0);
  const limit =
    options?.limit !== undefined ? Math.min(Math.max(1, options.limit), 200) : rankedAll.length;
  const hospitals = rankedAll.slice(offset, offset + limit);

  return {
    evaluationId,
    evaluatedAt,
    algorithmVersion: HOSPITAL_RANKING_ALGORITHM_VERSION,
    routingSource: routingSourceUsed,
    disclaimer:
      'Synthetic prototype decision-support only. Not clinically validated or live hospital availability; human authorization required.',
    missionId: mission.id,
    missionCode: mission.mission_code,
    requiredCapabilityCode,
    originLocationLabel: mission.location_label,
    summary: {
      totalEvaluated: rankedAll.length,
      eligibleCount,
      ineligibleCount: rankedAll.length - eligibleCount,
      requiresHumanReviewCount,
      noSuitableHospitalIdentified: eligibleCount === 0,
    },
    hospitals,
  };
}

/**
 * Authorized manual reevaluation that records an immutable audit trail entry for reconstruction.
 */
export async function reevaluateHospitalRecommendations(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  options?: HospitalEvaluationOptions & { correlationId?: string; reason?: string }
): Promise<HospitalRecommendationResponse> {
  const result = await getHospitalRecommendationsForMission(db, principal.tenantId, missionId, options);
  const correlationId = options?.correlationId ?? result.evaluationId;

  await db.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, new_state_ref, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,'HOSPITAL_RECOMMENDATION_EVALUATED','CARE_MISSION',$5,$6::jsonb,$7,'HOSPITAL_MATCHING',$8)`,
    [
      principal.tenantId,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      missionId,
      JSON.stringify({
        evaluationId: result.evaluationId,
        correlationId,
        algorithmVersion: result.algorithmVersion,
        requiredCapabilityCode: result.requiredCapabilityCode,
        routingSource: result.routingSource,
        summary: result.summary,
        topHospitalIds: result.hospitals.slice(0, 5).map((h) => ({
          hospitalId: h.hospitalId,
          eligible: h.eligible,
          rankPosition: h.rankPosition,
          suitabilityScore: h.suitabilityScore,
          reasonCodes: h.reasonCodes,
        })),
      }),
      options?.reason ?? 'Authorized manual hospital recommendation reevaluation.',
      result.evaluatedAt,
    ]
  );

  return result;
}

export async function getHospitalCapabilitiesView(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string
) {
  const [capsRes, ledgerData] = await Promise.all([
    db.query<{
      id: string;
      capability_code: string;
      capability_name: string;
      capability_category: string;
      verification_state: string;
      last_verified_at: string | null;
      department_code: string | null;
      department_active: boolean | null;
    }>(
      `SELECT fc.id, fc.capability_code, fc.capability_name, fc.capability_category,
              fc.verification_state, fc.last_verified_at,
              hd.department_code, hd.is_active AS department_active
       FROM facility_capabilities fc
       LEFT JOIN hospital_departments hd ON hd.id = fc.department_id
       WHERE fc.hospital_id = $1
       ORDER BY fc.capability_category ASC, fc.capability_code ASC`,
      [hospitalId]
    ),
    loadBedLedgersSafe(db, tenantId),
  ]);

  const nowMs = Date.now();
  const capabilities = capsRes.rows.map((c) => {
    const expired = Boolean(
      c.last_verified_at &&
        nowMs - new Date(c.last_verified_at).getTime() > CAPABILITY_FRESHNESS_MAX_HOURS * 3_600_000
    );
    return {
      ...c,
      status: toSnapshotStatus(c.verification_state, expired),
      expired,
      isSynthetic: true,
    };
  });

  const ledger = ledgerData.byHospitalId.get(hospitalId);
  return {
    capturedAt: new Date(nowMs).toISOString(),
    hospitalId,
    bedLedgerStatus:
      ledgerData.status === 'LEDGER_UNAVAILABLE'
        ? 'LEDGER_UNAVAILABLE'
        : ledger?.configured
          ? 'LEDGER_ACTIVE'
          : 'NOT_CONFIGURED',
    bedLedgerSummary: ledger ?? null,
    capabilities,
  };
}

/**
 * Hospital self-report capability update.
 * Non-admin hospital users CANNOT self-stamp VERIFIED_CURRENT.
 */
export async function updateHospitalCapabilityStatus(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  input: {
    capabilityCode: string;
    verificationState: 'REPORTED' | 'UNKNOWN' | 'SUSPENDED_OUT_OF_SERVICE' | 'STALE';
    reason?: string;
  }
) {
  return db.withTransaction(async (tx) => {
    const prevRes = await tx.query<{
      id: string;
      verification_state: string;
      last_verified_at: string | null;
    }>(
      `SELECT id, verification_state, last_verified_at
       FROM facility_capabilities
       WHERE hospital_id = $1 AND capability_code = $2
       LIMIT 1`,
      [hospitalId, input.capabilityCode]
    );
    const prev = prevRes.rows[0];
    if (!prev) {
      throw Errors.notFound(`Capability ${input.capabilityCode} not found for this hospital.`);
    }

    const upd = await tx.query(
      `UPDATE facility_capabilities
       SET verification_state = $2
       WHERE id = $1
       RETURNING id, hospital_id, capability_code, capability_name, capability_category, verification_state, last_verified_at`,
      [prev.id, input.verificationState]
    );

    const nowIso = new Date().toISOString();
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, previous_state_ref, new_state_ref,
         reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'HOSPITAL_CAPABILITY_UPDATED','FACILITY_CAPABILITY',$5,$6::jsonb,$7::jsonb,$8,'HOSPITAL_PORTAL',$9)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        prev.id,
        JSON.stringify({ verification_state: prev.verification_state }),
        JSON.stringify({ verification_state: input.verificationState }),
        input.reason ?? 'Hospital capability status self-reported.',
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: {
        hospitalId,
        capabilityCode: input.capabilityCode,
        previousState: prev.verification_state,
        verificationState: input.verificationState,
      },
      isSimulated: true,
      occurredAt: nowIso,
    });

    return upd.rows[0];
  });
}

/**
 * Authorized ADMIN verification of a hospital capability (preserves provenance & audit trail).
 */
export async function verifyHospitalCapability(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  capabilityCode: string,
  input: {
    verificationState: 'VERIFIED_CURRENT' | 'STALE' | 'SUSPENDED_OUT_OF_SERVICE' | 'UNKNOWN';
    evidenceReference: string;
    reason?: string;
  }
) {
  if (principal.role !== 'ADMIN') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Only authorized administrators can verify hospital capabilities.',
    });
  }

  return db.withTransaction(async (tx) => {
    const hCheck = await tx.query<{ tenant_id: string; organization_id: string }>(
      `SELECT tenant_id, organization_id FROM hospitals WHERE id = $1 LIMIT 1`,
      [hospitalId]
    );
    const hosp = hCheck.rows[0];
    if (!hosp || hosp.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Hospital not found.');
    }

    const prevRes = await tx.query<{ id: string; verification_state: string }>(
      `SELECT id, verification_state
       FROM facility_capabilities
       WHERE hospital_id = $1 AND capability_code = $2
       LIMIT 1`,
      [hospitalId, capabilityCode]
    );
    const prev = prevRes.rows[0];
    if (!prev) {
      throw Errors.notFound(`Capability ${capabilityCode} not found for this hospital.`);
    }

    const nowIso = new Date().toISOString();
    const upd = await tx.query(
      `UPDATE facility_capabilities
       SET verification_state = $2,
           last_verified_at = CASE WHEN $2 = 'VERIFIED_CURRENT' THEN $3::timestamptz ELSE last_verified_at END
       WHERE id = $1
       RETURNING id, hospital_id, capability_code, capability_name, capability_category, verification_state, last_verified_at`,
      [prev.id, input.verificationState, nowIso]
    );

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, previous_state_ref, new_state_ref,
         reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'HOSPITAL_CAPABILITY_VERIFIED','FACILITY_CAPABILITY',$5,$6::jsonb,$7::jsonb,$8,'ADMIN_GOVERNANCE',$9)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        hosp.organization_id,
        prev.id,
        JSON.stringify({ verification_state: prev.verification_state }),
        JSON.stringify({
          verification_state: input.verificationState,
          evidenceReference: input.evidenceReference,
        }),
        input.reason ?? `Admin verification (${input.evidenceReference})`,
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: hosp.organization_id,
      payload: {
        hospitalId,
        capabilityCode,
        verificationState: input.verificationState,
        evidenceReference: input.evidenceReference,
        verifiedByUserId: principal.userId,
      },
      isSimulated: true,
      occurredAt: nowIso,
    });

    return upd.rows[0];
  });
}
