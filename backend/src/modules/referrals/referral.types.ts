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
  ACCEPTED: ['HANDOVER_ACKNOWLEDGED', 'CANCELLED', 'SUPERSEDED'],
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

export interface HospitalRecommendationItem {
  hospitalId: string;
  organizationId: string;
  facilityCode: string;
  hospitalName: string;
  facilityType: string;
  jurisdictionCode: string;
  operatingStatus: string;
  affordabilityBand: string | null;
  capabilityTruthState: CapabilityTruthState;
  trustnetPassportStatus: string;
  requiredCapabilityCode: string;
  matchingCapabilities: string[];
  hasRequiredCapability: boolean;
  capacityConfirmationState: CapacityConfirmationState;
  capacityObservationAgeMinutes: number | null;
  capacitySourceNote: string;
  distanceMeters: number | null;
  etaSeconds: number | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaRangeLabel: string;
  etaSource: string;
  isSimulatedEta: true;
  routeConfidence: string;
  jurisdictionEligible: boolean;
  existingReferralStatus: ReferralStatus | null;
  eligibleForReferral: boolean;
  inclusionReasons: string[];
  exclusionReasons: string[];
}
