import type { TrustnetTruthState } from '../trustnet/trustnet.states.js';

export const EXCLUSION_CODES = [
  'RESOURCE_NOT_FOUND',
  'RESOURCE_NOT_REGISTERED',
  'RESOURCE_SUSPENDED',
  'RESOURCE_UNAVAILABLE',
  'RESOURCE_ALREADY_ASSIGNED',
  'CREW_NOT_ASSIGNED',
  'CREW_SHIFT_INACTIVE',
  'CREW_READINESS_STALE',
  'CREW_CREDENTIAL_EXPIRED',
  'REQUIRED_CAPABILITY_MISSING',
  'CAPABILITY_NOT_VERIFIED',
  'EQUIPMENT_NOT_READY',
  'TRUSTNET_STALE',
  'TRUSTNET_UNKNOWN',
  'TRUSTNET_REPORTED',
  'JURISDICTION_NOT_AUTHORISED',
  'LOCATION_UNAVAILABLE',
  'INSUFFICIENT_OPERATIONAL_EVIDENCE',
] as const;

export type ExclusionCode = (typeof EXCLUSION_CODES)[number];

export interface MissionRequirements {
  missionId: string;
  missionCode: string;
  tenantId: string;
  jurisdictionCode: string;
  serviceZoneId: string;
  incidentCategoryCode: string;
  operationalProfileCode: 'PROFILE_A_STANDARD' | 'PROFILE_B_ALS' | 'PROFILE_C_TRAUMA_STRETCHER';
  requiredMinTierRank: number;
  requiredVehicleCategory: string;
  requiredCapabilities: string[];
  requiredEquipmentCodes: string[];
  latitude: number | null;
  longitude: number | null;
  locationLabel: string;
  locationConfidence: string;
  locationSource: string;
  isRuralArea: boolean;
}

export interface AmbulanceCandidateRow {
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
  service_capabilities: string[];
  passport_status: string | null;
  passport_expiry: string | null;
  passport_reason: string | null;
  has_active_assignment: boolean;
  /** True only for non-synthetic IN_PROGRESS maintenance records (never blocks demo workflows). */
  has_blocking_maintenance?: boolean;
  active_crew_count: number;
  active_shift_status: string | null;
  active_shift_checkin_status: string | null;
  active_shift_next_due: string | null;
  equipment_items: Array<{ code: string; condition: string; isMandatory: boolean }>;
}

export interface GateResult {
  gateCode:
    | 'AUTHORIZED_OPERATOR'
    | 'SERVICE_AREA_MATCH'
    | 'VEHICLE_CATEGORY_MATCH'
    | 'CREW_DUTY_READY'
    | 'REQUIRED_EQUIPMENT'
    | 'OPERATIONAL_STATE_AVAILABLE'
    | 'EVIDENCE_FRESHNESS'
    | 'SERVICE_CAPABILITY_MATCH';
  passed: boolean;
  observedValue: string;
  expectedValue: string;
  detail: string;
  exclusionCodes: ExclusionCode[];
}

export interface TravelEstimate {
  distanceMeters: number | null;
  etaSeconds: number | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaRangeLabel: string;
  distanceBasis: 'STRAIGHT_LINE_SIMULATED' | 'LOCATION_UNAVAILABLE';
  etaSource: 'SIMULATED_HAVERSINE_FALLBACK' | 'UNAVAILABLE';
  isSimulated: true;
  routeConfidence: 'MEDIUM' | 'LOW' | 'UNKNOWN';
  dataLimitations: string;
}

export interface CoverageImpactEvaluation {
  homeZoneId: string;
  homeZoneCode: string;
  homeZoneName: string;
  eligibleBefore: number;
  eligibleAfter: number;
  minReserveUnits: number;
  reserveBreached: boolean;
  impactLevel: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH';
  severity: 'NONE' | 'ADVISORY' | 'WARNING' | 'CRITICAL_GAP';
  warningMessage: string;
}

export interface CapabilityMatchDetail {
  status: 'COMPLETE' | 'INCOMPLETE' | 'UNKNOWN';
  required: string[];
  present: string[];
  missing: string[];
  verificationState: TrustnetTruthState;
  detail: string;
}

export interface EvaluatedCandidate {
  candidate: AmbulanceCandidateRow;
  isEligible: boolean;
  trustnetState: TrustnetTruthState;
  gates: GateResult[];
  failedGateCodes: GateResult['gateCode'][];
  exclusionCodes: ExclusionCode[];
  exclusionReasons: string[];
  capabilityMatch: CapabilityMatchDetail;
  travel: TravelEstimate;
  coverageImpact: CoverageImpactEvaluation;
  isCrossDistrict: boolean;
  rankPosition: number | null;
  compositeScore: number | null;
  recommendationExplanation: string | null;
}

export const RANKING_WEIGHTS = {
  travelFeasibility: 0.4,
  capabilityMatch: 0.25,
  readinessFreshness: 0.2,
  coverageSafety: 0.15,
} as const;

export const ALGORITHM_VERSION = 'eligibility-v1.0';
export const POLICY_VERSION = 'ELIGIBILITY-GATES-V1';
export const RECOMMENDATION_TTL_MINUTES = 10;
