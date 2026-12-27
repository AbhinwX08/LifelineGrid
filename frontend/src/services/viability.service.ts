import { apiGet, apiPost } from './http-client';

export type ViabilityStatus =
  | 'VIABLE'
  | 'VIABLE_WITH_WARNINGS'
  | 'AT_RISK'
  | 'NON_VIABLE'
  | 'UNKNOWN'
  | 'EVALUATION_FAILED';

export interface DimensionResult {
  status: ViabilityStatus;
  freshness: 'FRESH' | 'AGING' | 'STALE' | 'EXPIRED' | 'UNKNOWN';
  lastUpdatedAt: string | null;
  notes: string[];
}

export interface MissionViabilityReport {
  evaluationId: string;
  missionId: string;
  missionCode: string;
  missionState: string;
  evaluatedAt: string;
  overallStatus: ViabilityStatus;
  requiresHumanIntervention: boolean;
  automaticRecoveryPermitted: boolean;
  recommendedNextAction: string;
  dimensions: {
    ambulance: DimensionResult;
    hospital: DimensionResult;
    transport: DimensionResult;
    data: DimensionResult;
    workflow: DimensionResult;
  };
  reasonCodes: string[];
  risks: Array<{
    code: string;
    domain: string;
    severity: 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
    affectedResourceRef: string | null;
    responsibleRole: string;
    explanation: string;
    suggestedAction: string;
    requiresHumanIntervention: boolean;
  }>;
  activeAlerts: Array<{
    id: string;
    severity: string;
    status: string;
    summary: string;
    raised_at: string;
  }>;
  disclaimer: string;
}

export async function fetchMissionViabilityApi(
  missionId: string,
  signal?: AbortSignal
): Promise<MissionViabilityReport> {
  const res = await apiGet<MissionViabilityReport>(
    `/missions/${encodeURIComponent(missionId)}/viability`,
    signal
  );
  return res.data;
}

export async function reevaluateMissionViabilityApi(
  missionId: string
): Promise<MissionViabilityReport> {
  const res = await apiPost<MissionViabilityReport>(
    `/missions/${encodeURIComponent(missionId)}/viability/evaluate`,
    {}
  );
  return res.data;
}

export async function acknowledgeViabilityAlertApi(
  missionId: string,
  alertId: string,
  note?: string
) {
  const res = await apiPost(`/missions/${encodeURIComponent(missionId)}/viability/alerts/${encodeURIComponent(alertId)}/acknowledge`, { note });
  return res.data;
}
