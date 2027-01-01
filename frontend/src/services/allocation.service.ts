import { apiGet, apiPost } from './http-client';
import type { TrustnetPassportStatus } from './trustnet.service';

export interface MissionListItem {
  id: string;
  mission_code: string;
  current_state: string;
  jurisdiction_code: string;
  location_label: string;
  location_confidence: string;
}

export interface DistrictCoverageItem {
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
}

export interface RecommendationCandidateItem {
  candidateId: string;
  ambulanceId: string;
  vehicleCode: string;
  operatorName: string;
  ambulanceTypeCode: string;
  homeZoneId: string | null;
  homeZoneCode: string | null;
  isCrossDistrict: boolean;
  isEligible: boolean;
  rankPosition: number | null;
  compositeScore: number | null;
  distanceMeters: number | null;
  etaSeconds: number | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaSource: string | null;
  isSimulatedEta: boolean;
  distanceBasis: string | null;
  routeConfidence: string | null;
  readinessFreshnessState: TrustnetPassportStatus;
  passportExpiry?: string | null;
  shiftNextCheckinDue?: string | null;
  liveRevalidationPassed?: boolean;
  liveExclusionReasons?: string[];
  liveReserveBreached?: boolean;
  capabilityMatchStatus: string | null;
  coverageImpactLevel: string | null;
  remainingEligibleAfter: number | null;
  minReserveUnits: number | null;
  reserveBreached: boolean;
  exclusionCodes: string[];
  exclusionReason: string | null;
  recommendationExplanation: string | null;
  failedGateCodes: string[];
  gates: Array<{
    gateCode: string;
    passed: boolean;
    observedValue: string | null;
    expectedValue: string | null;
    detail: string;
  }>;
}

export interface RecommendationSnapshot {
  recommendationId: string;
  missionId: string;
  missionCode: string;
  algorithmVersion: string;
  policyVersion: string;
  decisionStatus: string;
  eligibleCount: number;
  excludedCount: number;
  hasNoEligibleResource: boolean;
  escalationRequired: boolean;
  explanationSummary: string;
  evaluatedAt: string;
  expiresAt: string | null;
  isExpired: boolean;
  isSnapshotStale?: boolean;
  staleReason?: string | null;
  coverageSummary: DistrictCoverageItem[];
  candidates: RecommendationCandidateItem[];
}

export async function fetchMissionsForAllocationApi(
  signal?: AbortSignal
): Promise<MissionListItem[]> {
  const res = await apiGet<{ missions: MissionListItem[] }>('/missions?limit=30', signal);
  return res.data.missions;
}

export async function fetchDistrictCoverageApi(
  signal?: AbortSignal
): Promise<DistrictCoverageItem[]> {
  const res = await apiGet<{ districts: DistrictCoverageItem[] }>('/coverage/districts', signal);
  return res.data.districts;
}

export async function evaluateMissionRecommendationsApi(
  missionId: string
): Promise<RecommendationSnapshot> {
  const res = await apiPost<{ recommendation: RecommendationSnapshot }>(
    `/missions/${missionId}/recommendations/evaluate`,
    {}
  );
  return res.data.recommendation;
}

export async function acceptRecommendationApi(
  missionId: string,
  recommendationId: string,
  ambulanceId: string,
  idempotencyKey?: string
) {
  const res = await apiPost<{ deduplicated: boolean; vehicleCode?: string }>(
    `/missions/${missionId}/recommendations/${recommendationId}/accept`,
    { ambulanceId, ...(idempotencyKey ? { idempotencyKey } : {}) }
  );
  return res.data;
}

export async function overrideCoverageRecommendationApi(
  missionId: string,
  recommendationId: string,
  ambulanceId: string,
  overrideReason: string,
  idempotencyKey?: string
) {
  const res = await apiPost<{ deduplicated: boolean; vehicleCode?: string }>(
    `/missions/${missionId}/recommendations/${recommendationId}/override-coverage`,
    { ambulanceId, overrideReason, ...(idempotencyKey ? { idempotencyKey } : {}) }
  );
  return res.data;
}
