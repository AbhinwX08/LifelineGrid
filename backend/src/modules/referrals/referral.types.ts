export const REFERRAL_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'PENDING',
  'NEEDS_CLARIFICATION',
  'CAPACITY_UNCONFIRMED',
  'ACCEPTED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
  'SUPERSEDED',
  'WITHDRAWN',
  'HANDOVER_ACKNOWLEDGED',
] as const;

export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const ACTIVE_PENDING_STATUSES = new Set<ReferralStatus>([
  'PENDING',
  'NEEDS_CLARIFICATION',
  'CAPACITY_UNCONFIRMED',
]);

export const ACTIONABLE_BY_HOSPITAL_STATUSES = new Set<ReferralStatus>([
  'PENDING',
  'NEEDS_CLARIFICATION',
  'CAPACITY_UNCONFIRMED',
]);

export const TERMINAL_REFERRAL_STATUSES = new Set<ReferralStatus>([
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
  'SUPERSEDED',
  'WITHDRAWN',
  'HANDOVER_ACKNOWLEDGED',
]);

export const DECLINE_REASON_CODES = [
  'SERVICE_NOT_AVAILABLE',
  'CAPABILITY_NOT_VERIFIED',
  'CAPACITY_NOT_CONFIRMED',
  'REFERRAL_INFORMATION_INCOMPLETE',
  'OPERATIONAL_CONSTRAINT',
  'WRONG_DESTINATION',
  'NO_CRITICAL_CARE_BED',
  'NO_GENERAL_BED',
  'CAPABILITY_UNAVAILABLE',
  'EQUIPMENT_MAINTENANCE',
  'SPECIALIST_TEAM_OCCUPIED',
  'FACILITY_DIVERSION',
  'OTHER',
] as const;

export type DeclineReasonCode = (typeof DECLINE_REASON_CODES)[number];

export const CAPACITY_CONFIRMATION_STATES = [
  'UNCONFIRMED',
  'CONFIRMED_AVAILABLE',
  'CONSTRAINED',
  'DIVERTING',
] as const;

export type CapacityConfirmationState = (typeof CAPACITY_CONFIRMATION_STATES)[number];

export const ARRIVAL_STATUSES = [
  'NOT_DISPATCHED',
  'EN_ROUTE',
  'ETA_UPDATED',
  'ARRIVED',
  'HANDOVER_INITIATED',
  'HANDOVER_COMPLETED',
] as const;

export type ArrivalStatus = (typeof ARRIVAL_STATUSES)[number];

export type CapabilityTruthState =
  | 'VERIFIED_CAPABILITY'
  | 'REPORTED_CAPABILITY'
  | 'STALE_CAPABILITY'
  | 'UNKNOWN_CAPABILITY';

export const REFERRAL_DEFAULT_TTL_MINUTES = 15;

export const ALLOWED_REFERRAL_TRANSITIONS: Record<ReferralStatus, readonly ReferralStatus[]> = {
  DRAFT: ['PENDING', 'CANCELLED'],
  SUBMITTED: ['PENDING', 'ACCEPTED', 'DECLINED', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED', 'CANCELLED', 'EXPIRED'],
  PENDING: ['ACCEPTED', 'DECLINED', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED', 'CANCELLED', 'EXPIRED', 'SUPERSEDED'],
  NEEDS_CLARIFICATION: ['PENDING', 'ACCEPTED', 'DECLINED', 'CAPACITY_UNCONFIRMED', 'CANCELLED', 'EXPIRED', 'SUPERSEDED'],
  CAPACITY_UNCONFIRMED: ['PENDING', 'ACCEPTED', 'DECLINED', 'NEEDS_CLARIFICATION', 'CANCELLED', 'EXPIRED', 'SUPERSEDED'],
  ACCEPTED: ['HANDOVER_ACKNOWLEDGED', 'CANCELLED', 'SUPERSEDED', 'WITHDRAWN'],
  DECLINED: [],
  CANCELLED: [],
  EXPIRED: [],
  SUPERSEDED: [],
  WITHDRAWN: [],
  HANDOVER_ACKNOWLEDGED: [],
};

export function canTransitionReferral(from: ReferralStatus, to: ReferralStatus): boolean {
  return ALLOWED_REFERRAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export const HOSPITAL_ELIGIBILITY_REASON_CODES = [
  'HOSPITAL_INACTIVE',
  'HOSPITAL_FULL_DIVERSION',
  'HOSPITAL_NOT_ACCEPTING_REFERRALS',
  'OUTSIDE_JURISDICTION',
  'TRUSTNET_SUSPENDED',
  'TRUSTNET_PASSPORT_EXPIRED',
  'REQUIRED_CAPABILITY_MISSING',
  'CAPABILITY_UNVERIFIED',
  'CAPABILITY_DATA_STALE',
  'REQUIRED_DEPARTMENT_INACTIVE',
  'REQUIRED_SERVICE_UNAVAILABLE',
  'SPECIALIST_UNAVAILABLE',
  'REQUIRED_FACILITY_UNAVAILABLE',
  'BED_UNAVAILABLE',
  'ICU_UNAVAILABLE',
  'EQUIPMENT_UNAVAILABLE',
  'RESOURCE_RESERVATION_CONFLICT',
  'CAPACITY_DIVERTING',
  'CAPACITY_UNCONFIRMED',
  'LIMITED_DIVERSION_REVIEW_REQUIRED',
] as const;

export type HospitalEligibilityReasonCode =
  (typeof HOSPITAL_ELIGIBILITY_REASON_CODES)[number];

export type HospitalDataFreshness = 'FRESH' | 'PARTIAL' | 'STALE' | 'UNKNOWN';
export type HospitalBedLedgerStatus = 'LEDGER_ACTIVE' | 'LEDGER_UNAVAILABLE' | 'NOT_CONFIGURED';
export type HospitalCostDataStatus = 'BAND_ONLY_ESTIMATED' | 'UNAVAILABLE';

export interface HospitalCapabilitySnapshotItem {
  code: string;
  name: string;
  category: string;
  status:
    | 'VERIFIED_AVAILABLE'
    | 'REPORTED_UNVERIFIED'
    | 'STALE'
    | 'VERIFIED_UNAVAILABLE'
    | 'UNKNOWN';
  rawVerificationState: string;
  departmentActive: boolean | null;
  lastVerifiedAt: string | null;
  expired: boolean;
  isSynthetic: boolean;
}

export interface HospitalVerificationSummary {
  passportStatus: string;
  passportExpired: boolean;
  verifiedCount: number;
  reportedCount: number;
  staleCount: number;
  unknownCount: number;
  suspendedCount: number;
  isSynthetic: boolean;
}

export interface HospitalResourceAvailabilitySummary {
  bedLedgerStatus: HospitalBedLedgerStatus;
  totalBeds: number | null;
  occupiedBeds: number | null;
  reservedBeds: number | null;
  availableBeds: number | null;
  expiredReservationsCount: number;
  icuTotalBeds: number | null;
  icuReservedBeds: number | null;
  icuOccupiedBeds: number | null;
  icuAvailableBeds: number | null;
  capacityConfirmationState: CapacityConfirmationState;
  observationAgeMinutes: number | null;
  sourceNote: string;
}

export interface HospitalScoreBreakdown {
  clinicalCapability: number;
  facilityAndSpecialist: number;
  bedAndIcuAvailability: number;
  operationalAndFreshness: number;
  travelTime: number;
  affordabilitySecondary: number;
}

export interface HospitalEligibilityResult {
  eligible: boolean;
  reasonCodes: HospitalEligibilityReasonCode[];
  exclusionReasons: string[];
  evaluatedAt: string;
  capabilitySnapshot: HospitalCapabilitySnapshotItem[];
  verificationSummary: HospitalVerificationSummary;
  resourceAvailabilitySummary: HospitalResourceAvailabilitySummary;
  dataFreshness: HospitalDataFreshness;
  requiresHumanReview: boolean;
}

export interface HospitalRecommendationItem {
  hospitalId: string;
  organizationId: string;
  facilityCode: string;
  hospitalName: string;
  facilityType: string;
  jurisdictionCode: string;
  operatingStatus: string;
  affordabilityBand: string | null;
  costDataStatus: HospitalCostDataStatus;
  costNote: string;
  capabilityTruthState: CapabilityTruthState;
  trustnetPassportStatus: string;
  requiredCapabilityCode: string;
  matchingCapabilities: string[];
  hasRequiredCapability: boolean;
  capacityConfirmationState: CapacityConfirmationState;
  capacityObservationAgeMinutes: number | null;
  capacitySourceNote: string;
  isDemo?: boolean;
  infoSource?: string;
  capacitySource?: string | null;
  isSimulatedCapacity?: boolean;
  distanceMeters: number | null;
  etaSeconds: number | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaRangeLabel: string;
  etaSource: string;
  isSimulatedEta: boolean;
  routeConfidence: string;
  routingProviderName: string;
  distanceBasis: string;
  jurisdictionEligible: boolean;
  existingReferralStatus: ReferralStatus | null;
  /** Legacy shortlist compatibility flag (jurisdiction + operational + capability listed). */
  eligibleForReferral: boolean;
  /** Strict Prompt 3 eligibility gate verdict (evaluated before ranking). */
  eligible: boolean;
  reasonCodes: HospitalEligibilityReasonCode[];
  requiresHumanReview: boolean;
  dataFreshness: HospitalDataFreshness;
  rankPosition: number | null;
  suitabilityScore: number | null;
  scoreBreakdown: HospitalScoreBreakdown | null;
  rankingExplanation: string;
  capabilitySnapshot: HospitalCapabilitySnapshotItem[];
  verificationSummary: HospitalVerificationSummary;
  resourceAvailabilitySummary: HospitalResourceAvailabilitySummary;
  inclusionReasons: string[];
  exclusionReasons: string[];
}

export interface HospitalEvaluationOptions {
  requiredCapabilityCode?: string;
  requiredDepartmentCode?: string;
  requiredServiceCodes?: string[];
  requireIcu?: boolean;
  requireSpecialistOnDuty?: boolean;
  preferAffordability?: boolean;
  useRoutingProvider?: boolean;
  now?: Date;
  limit?: number;
  offset?: number;
}

export interface HospitalRecommendationResponse {
  evaluationId: string;
  evaluatedAt: string;
  algorithmVersion: string;
  routingSource: string;
  disclaimer: string;
  missionId: string;
  missionCode: string;
  requiredCapabilityCode: string;
  originLocationLabel: string;
  summary: {
    totalEvaluated: number;
    eligibleCount: number;
    ineligibleCount: number;
    requiresHumanReviewCount: number;
    noSuitableHospitalIdentified: boolean;
  };
  hospitals: HospitalRecommendationItem[];
}
