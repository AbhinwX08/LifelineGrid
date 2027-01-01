import { apiGet, apiPost } from './http-client';

export interface CancellationRequestDto {
  id: string;
  care_mission_id: string;
  mission_code?: string;
  current_mission_state?: string;
  requested_by_name?: string;
  reason_code: string;
  reason_detail: string | null;
  status: 'PENDING_REVIEW' | 'NEEDS_CLARIFICATION' | 'ACCEPTED' | 'REJECTED' | 'ESCALATED' | 'WITHDRAWN';
  dispatcher_note: string | null;
  clarification_question: string | null;
  clarification_response: string | null;
  operationally_committed: boolean;
  version_number: number;
  due_at: string;
  created_at: string;
}

export interface HandoverQueueRowDto {
  id: string;
  care_mission_id: string;
  referral_request_id: string | null;
  receiving_hospital_id: string;
  patient_profile_id?: string | null;
  mission_code: string;
  hospital_name: string;
  handover_status: string;
  handover_notes: string | null;
  handed_over_at: string;
  latest_review_status: string | null;
  latest_review_id: string | null;
  latest_review_sequence: number | null;
  latest_review_notes: string | null;
}

export interface ClinicalEncounterDto {
  id: string;
  encounter_code: string;
  care_mission_id: string | null;
  patient_profile_id?: string | null;
  handover_record_id?: string | null;
  mission_code?: string | null;
  hospital_id: string;
  hospital_name?: string;
  encounter_status: 'OPEN' | 'UNDER_OBSERVATION' | 'DISCHARGED';
  disposition_code: string | null;
  discharge_summary: string | null;
  follow_up_instructions: string | null;
  opened_at: string;
  discharged_at: string | null;
  version_number: number;
}

export interface LifecycleEscalationDto {
  id: string;
  entity_type: string;
  entity_id: string;
  care_mission_id: string | null;
  mission_code?: string | null;
  escalation_kind: string;
  severity: 'MEDIUM' | 'HIGH' | 'CRITICAL';
  escalation_status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  summary: string;
  detected_at: string;
  acknowledged_by_name?: string | null;
  acknowledgement_note: string | null;
}

export const CANCELLATION_REASONS = [
  { code: 'ASSISTANCE_NO_LONGER_NEEDED', label: 'Assistance no longer needed' },
  { code: 'PATIENT_RECOVERED', label: 'Symptoms resolved' },
  { code: 'ALTERNATIVE_TRANSPORT', label: 'Alternative transport arranged' },
  { code: 'DUPLICATE_REQUEST', label: 'Duplicate request' },
  { code: 'ACCIDENTAL_REQUEST', label: 'Accidental request' },
  { code: 'SAFETY_CONCERN', label: 'Safety concern' },
  { code: 'OTHER', label: 'Other' },
] as const;

export const WITHDRAWAL_REASONS = [
  { code: 'EMERGENCY_CAPACITY_LOSS', label: 'Emergency capacity loss' },
  { code: 'CRITICAL_EQUIPMENT_FAILURE', label: 'Critical equipment failure' },
  { code: 'SPECIALIST_UNAVAILABLE', label: 'Specialist unavailable' },
  { code: 'FACILITY_DIVERSION', label: 'Facility diversion' },
  { code: 'SAFETY_INCIDENT', label: 'Safety incident' },
  { code: 'WRONG_ACCEPTANCE', label: 'Erroneous acceptance' },
  { code: 'OTHER', label: 'Other' },
] as const;

export const DISPOSITION_OPTIONS = [
  { code: 'DISCHARGED_HOME', label: 'Discharged home' },
  { code: 'TRANSFERRED_INPATIENT', label: 'Transferred inpatient' },
  { code: 'TRANSFERRED_EXTERNAL', label: 'Transferred external' },
  { code: 'LEFT_AGAINST_ADVICE', label: 'Left against advice' },
  { code: 'OTHER', label: 'Other' },
] as const;

// L1
export async function fetchCancellationRequestsApi(params?: { missionId?: string; status?: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams();
  if (params?.missionId) qs.set('missionId', params.missionId);
  if (params?.status) qs.set('status', params.status);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiGet<{ requests: CancellationRequestDto[] }>(`/lifecycle/cancellation-requests${query}`, signal);
}

export async function requestMissionCancellationApi(
  missionId: string,
  body: { reasonCode: string; reasonDetail?: string; idempotencyKey?: string }
) {
  return apiPost<{ request: CancellationRequestDto; operationallyCommitted: boolean; deduplicated: boolean }>(
    `/lifecycle/missions/${encodeURIComponent(missionId)}/cancellation-requests`,
    body
  );
}

export async function decideMissionCancellationApi(
  requestId: string,
  body: {
    decision: 'ACCEPT' | 'REJECT' | 'REQUEST_CLARIFICATION' | 'ESCALATE';
    dispatcherNote?: string;
    clarificationQuestion?: string;
    expectedVersion?: number;
  }
) {
  return apiPost<{ request: CancellationRequestDto; missionState: string; escalationId: string | null }>(
    `/lifecycle/cancellation-requests/${encodeURIComponent(requestId)}/decide`,
    body
  );
}

export async function respondCancellationClarificationApi(requestId: string, responseText: string) {
  return apiPost<{ request: CancellationRequestDto }>(
    `/lifecycle/cancellation-requests/${encodeURIComponent(requestId)}/respond`,
    { responseText }
  );
}

// L2
export async function withdrawAcceptedReferralApi(
  referralId: string,
  body: { withdrawalReasonCode: string; explanation: string; expectedVersion?: number; idempotencyKey?: string }
) {
  return apiPost<{ referralStatus: string; releasedBedReservationId: string | null; escalationId: string | null; deduplicated: boolean }>(
    `/lifecycle/referrals/${encodeURIComponent(referralId)}/withdraw`,
    body
  );
}

// L3
export async function fetchHandoverReviewQueueApi(signal?: AbortSignal) {
  return apiGet<{ handovers: HandoverQueueRowDto[] }>('/lifecycle/handovers/queue', signal);
}

export async function submitHandoverReviewApi(
  handoverId: string,
  body: {
    reviewStatus: 'RECEIVED' | 'ACCEPTED' | 'RETURNED_FOR_CLARIFICATION' | 'REJECTED' | 'SUPERSEDED';
    reasonCode?: string;
    reviewNotes?: string;
    supersedesReviewId?: string;
  }
) {
  return apiPost<{ missionAutoCancelled: boolean; deduplicated: boolean }>(
    `/lifecycle/handovers/${encodeURIComponent(handoverId)}/reviews`,
    body
  );
}

// L4
export async function fetchClinicalEncountersApi(signal?: AbortSignal) {
  return apiGet<{ encounters: ClinicalEncounterDto[]; separationNotice: string }>(
    '/lifecycle/encounters',
    signal
  );
}

export async function openClinicalEncounterApi(body: {
  careMissionId?: string;
  patientProfileId?: string;
  hospitalId: string;
  handoverRecordId?: string;
  initialStatus?: 'OPEN' | 'UNDER_OBSERVATION';
  idempotencyKey?: string;
}) {
  return apiPost<{ encounter: ClinicalEncounterDto; deduplicated?: boolean }>('/lifecycle/encounters', body);
}

export async function dischargeClinicalEncounterApi(
  encounterId: string,
  body: {
    dispositionCode: string;
    dischargeSummary: string;
    followUpInstructions?: string;
    expectedVersion?: number;
  }
) {
  return apiPost<{ encounter: ClinicalEncounterDto; separationNotice: string }>(
    `/lifecycle/encounters/${encodeURIComponent(encounterId)}/discharge`,
    body
  );
}

// L5
export async function fetchLifecycleEscalationsApi(status?: string, signal?: AbortSignal) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiGet<{
    escalations: LifecycleEscalationDto[];
    summary: { open: number; acknowledged: number; resolved: number };
  }>(`/lifecycle/escalations${qs}`, signal);
}

export async function acknowledgeLifecycleEscalationApi(escalationId: string, note: string) {
  return apiPost<{ escalation: LifecycleEscalationDto }>(
    `/lifecycle/escalations/${encodeURIComponent(escalationId)}/acknowledge`,
    { note }
  );
}

export async function runLifecycleEscalationSweepApi() {
  return apiPost<{ createdCount: number; byKind: Record<string, number> }>(
    '/lifecycle/escalations/sweep',
    {}
  );
}
