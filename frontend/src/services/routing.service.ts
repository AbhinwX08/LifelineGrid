import { apiGet, apiPost } from './http-client';

export interface RouteAlternativeDto {
  id: string;
  route_leg_id: string;
  alternative_label: string;
  distance_meters: number;
  estimated_duration_seconds: number;
  traffic_delay_seconds: number;
  is_selected: boolean;
  comparison_note: string | null;
}

export interface TrafficAssistanceRequestDto {
  id: string;
  care_mission_id: string;
  route_leg_id: string | null;
  intended_recipient_authority: string;
  reference_identifier: string;
  corridor_summary: string;
  reason: string;
  approval_state: string;
  requested_at: string;
  externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY';
  responses: Array<{
    id: string;
    responding_authority: string;
    response_state: string;
    reason: string | null;
    reference_identifier: string | null;
    responded_at: string;
  }>;
}

export interface MissionRouteIntelligenceDto {
  missionId: string;
  missionCode: string;
  missionState: string;
  ambulance: {
    id: string;
    vehicleCode: string | null;
    latitude: number | null;
    longitude: number | null;
    lastLocationAt: string | null;
    gpsFreshness: 'FRESH' | 'STALE' | 'UNKNOWN';
    gpsAgeSeconds: number | null;
    isLiveLocation: boolean;
  } | null;
  destinationHospital: {
    id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
  } | null;
  routePlan: {
    id: string;
    plan_code: string;
    active_version_number: number;
    versionCount: number;
    isRouteStale: boolean;
    activeVersion: {
      id: string;
      version_number: number;
      routing_provider: string;
      data_source: string;
      confidence: string;
      is_simulated: boolean;
      change_reason: string | null;
      calculated_at: string;
    } | null;
  } | null;
  legs: Array<{
    id: string;
    leg_sequence: number;
    leg_type: string;
    origin_label: string;
    destination_label: string;
    distance_meters: number | null;
    estimated_duration_seconds: number | null;
    eta_min_seconds: number | null;
    eta_max_seconds: number | null;
    confidence: string;
    is_simulated: boolean;
  }>;
  alternatives: RouteAlternativeDto[];
  alternativesNote: string;
  eta: {
    classification:
      | 'PROVIDER_REPORTED'
      | 'APPLICATION_CALCULATED'
      | 'HISTORICAL_ESTIMATE'
      | 'STALE_ESTIMATE'
      | 'UNAVAILABLE';
    etaMinSeconds: number | null;
    etaMaxSeconds: number | null;
    calculatedAt: string | null;
    originLocationTimestamp: string | null;
    trafficStatus: string;
  };
  traffic: {
    providerMode: string;
    trafficStatus: string;
    observations: Array<{
      id: string;
      corridor_label: string;
      congestion_level: string;
      delay_multiplier: string;
      source: string;
      is_simulated: boolean;
      observed_at: string;
      expires_at: string | null;
    }>;
    note: string;
  };
  deviation: {
    status: string;
    distanceOffRouteMeters: number | null;
    thresholdMeters: number;
    gpsAgeSeconds: number | null;
    shouldRecalculate: boolean;
    explanation: string;
  };
  trafficAssistanceRequests: TrafficAssistanceRequestDto[];
}

export async function fetchMissionRouteIntelligence(
  missionId: string,
  signal?: AbortSignal
): Promise<MissionRouteIntelligenceDto> {
  const res = await apiGet<MissionRouteIntelligenceDto>(`/routing/missions/${missionId}/route`, signal);
  return res.data;
}

export async function recalculateMissionRoute(
  missionId: string,
  payload: { changeReason?: string; usePublicOsrmDemo?: boolean; transportMode?: 'driving' | 'emergency_advisory' }
) {
  const res = await apiPost<Record<string, unknown>>(`/routing/missions/${missionId}/route/calculate`, payload);
  return res.data;
}

export async function checkMissionRouteDeviation(missionId: string) {
  const res = await apiPost<{ missionId: string; evaluation: MissionRouteIntelligenceDto['deviation'] }>(
    `/routing/missions/${missionId}/route/deviation-check`,
    {}
  );
  return res.data;
}

export async function selectRouteAlternativeApi(
  missionId: string,
  alternativeId: string,
  reason: string
) {
  const res = await apiPost<Record<string, unknown>>(
    `/routing/missions/${missionId}/route/alternatives/${alternativeId}/select`,
    { reason }
  );
  return res.data;
}

export async function requestTrafficAssistanceApi(
  missionId: string,
  payload: {
    intendedRecipientAuthority: string;
    corridorSummary: string;
    reason: string;
    communicationMethod?: string;
  }
) {
  const res = await apiPost<Record<string, unknown>>(
    `/routing/missions/${missionId}/traffic-assistance`,
    payload
  );
  return res.data;
}
