import { apiGet, apiPost } from './http-client';

export interface OperationalMissionRow {
  id: string;
  missionCode: string;
  currentState?: string;
  canonicalStage: string;
  versionNumber?: number;
  jurisdictionCode?: string;
  locationLabel?: string;
  assignedAmbulanceCode?: string | null;
  crewAssignmentStatus?: string | null;
  crewAcknowledgedAt?: string | null;
  receivingHospitalName?: string | null;
  referralStatus?: string | null;
  capacityConfirmationState?: string | null;
  arrivalStatus?: string | null;
  handoverReference?: string | null;
  handoverStatus?: string | null;
  hasActiveEscalation?: boolean;
  activeEscalationCategory?: string | null;
  ambulanceAssigned?: boolean;
  receivingHospitalStatus?: string;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaSource: string;
  isSimulatedEta: boolean;
  latestEventType?: string | null;
  latestEventAt?: string | null;
  updatedAt: string;
}

export interface TimelineEventItem {
  id: string;
  event_type: string;
  actor_role: string | null;
  previous_state: string | null;
  new_state: string | null;
  evidence_reference: string | null;
  reason: string | null;
  visibility_scope: string;
  event_occurred_at: string;
  received_at: string;
}

export async function fetchOperationalBoardApi(
  filter = 'ALL',
  signal?: AbortSignal
): Promise<OperationalMissionRow[]> {
  const qs = filter !== 'ALL' ? `?filter=${encodeURIComponent(filter)}` : '';
  const res = await apiGet<{ missions: OperationalMissionRow[] }>(
    `/missions/operations/board${qs}`,
    signal
  );
  return res.data.missions;
}

export async function fetchMissionTimelineApi(missionId: string): Promise<TimelineEventItem[]> {
  const res = await apiGet<{ timeline: TimelineEventItem[] }>(`/missions/${missionId}/timeline`);
  return res.data.timeline;
}

export async function acknowledgeMissionApi(missionId: string) {
  return (await apiPost(`/missions/${missionId}/acknowledge`, {})).data;
}

export async function transitionMissionApi(
  missionId: string,
  payload: { nextState: string; expectedVersion: number; reason?: string; closureEvidenceRef?: string }
) {
  return (await apiPost(`/missions/${missionId}/transitions`, payload)).data;
}

export async function escalateMissionApi(
  missionId: string,
  payload: { category: string; note: string }
) {
  return (await apiPost(`/missions/${missionId}/escalations`, payload)).data;
}

export async function recordArrivalApi(missionId: string) {
  return (await apiPost(`/missions/${missionId}/arrival`, {})).data;
}

export async function initiateHandoverApi(missionId: string) {
  return (await apiPost(`/missions/${missionId}/handover/initiate`, {})).data;
}

export async function acknowledgeHandoverApi(missionId: string) {
  return (await apiPost(`/missions/${missionId}/handover/acknowledge`, {})).data;
}

export async function completeHandoverApi(missionId: string) {
  return (await apiPost(`/missions/${missionId}/handover/complete`, {})).data;
}
