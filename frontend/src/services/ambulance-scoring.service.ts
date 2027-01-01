import { apiGet } from './http-client';

export type PerformanceCategory = 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_REVIEW';
export type CriterionStatus = 'VERIFIED' | 'PARTIAL' | 'FAILED' | 'UNKNOWN' | 'NEW_UNIT_NEUTRAL';

export interface ScoreCriterionBreakdown {
  key: string;
  label: string;
  domain: 'VEHICLE' | 'CREW' | 'COMBINED';
  maxPoints: number;
  earnedPoints: number;
  status: CriterionStatus;
  evidenceSource: string;
  explanation: string;
  missingInfoNote: string | null;
  lastUpdatedAt: string | null;
}

export interface AmbulanceScoreHistoryEntry {
  id: string;
  calculationVersion: string;
  overallScore: number;
  performanceCategory: PerformanceCategory;
  fleetRank: number;
  fleetTotal: number;
  dataCompletenessPct: number;
  vehicleScore: number;
  crewScore: number;
  computedAt: string;
}

export interface AmbulanceScoreDto {
  ambulanceId: string;
  vehicleCode: string;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  zoneName: string | null;
  operationalStatus: string;
  trustnetStatus: string;
  checkinStatus: string;
  isCheckinExpired: boolean;
  isDemo: boolean;
  calculationVersion: string;
  overallScore: number;
  performanceCategory: PerformanceCategory;
  performanceLabel: 'Excellent' | 'Good' | 'Average' | 'Needs Review';
  fleetRank: number;
  fleetTotal: number;
  dataCompletenessPct: number;
  vehicleScore: number;
  crewScore: number;
  hasSufficientHistory: boolean;
  insufficientDataFields: string[];
  summaryExplanation: string;
  strengths: string[];
  weaknesses: string[];
  criteria: ScoreCriterionBreakdown[];
  sourceFingerprint: string;
  computedAt: string;
  dataProvenance: string;
}

export interface MissionSuitabilityCandidateDto {
  ambulanceId: string;
  vehicleCode: string;
  overallScore: number;
  overallRank: number;
  missionSuitabilityScore: number | null;
  missionRank: number | null;
  isEligible: boolean;
  failedMandatoryChecks: string[];
  etaLabel: string;
  etaSeconds: number | null;
  reserveBreached: boolean;
  capabilityStatus: string;
  explanation: string;
}

export interface FleetScoresResponse {
  scoringVersion: string;
  capturedAt: string;
  demoModeEnabled: boolean;
  totalCount: number;
  scores: AmbulanceScoreDto[];
  dataProvenance: string;
}

export interface VehicleScoreDetailResponse {
  score: AmbulanceScoreDto;
  history: AmbulanceScoreHistoryEntry[];
}

export interface MissionSuitabilityResponse {
  missionId: string;
  scoringVersion: string;
  eligibleCount: number;
  excludedCount: number;
  candidates: MissionSuitabilityCandidateDto[];
}

export async function fetchFleetScoresApi(signal?: AbortSignal): Promise<FleetScoresResponse> {
  const res = await apiGet<FleetScoresResponse>('/fleet/relay/scores', signal);
  return res.data;
}

export async function fetchVehicleScoreDetailApi(
  vehicleCode: string,
  signal?: AbortSignal
): Promise<VehicleScoreDetailResponse> {
  const res = await apiGet<VehicleScoreDetailResponse>(
    `/fleet/relay/vehicles/${encodeURIComponent(vehicleCode)}/score`,
    signal
  );
  return res.data;
}

export async function fetchMissionSuitabilityScoresApi(
  missionId: string,
  signal?: AbortSignal
): Promise<MissionSuitabilityResponse> {
  const res = await apiGet<MissionSuitabilityResponse>(
    `/fleet/relay/scores/mission/${encodeURIComponent(missionId)}`,
    signal
  );
  return res.data;
}
