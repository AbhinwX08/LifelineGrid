import { apiGet, apiPost } from './http-client';

export interface ManualVitalsPayload {
  heartRateBpm?: number;
  spo2Percent?: number;
  temperatureC?: number;
  systolicMmHg?: number;
  diastolicMmHg?: number;
  respiratoryRate?: number;
  recordedAt?: string;
  source?: string;
  verified?: boolean;
}

export interface SharedPacketVersion {
  id: string;
  version_number: number;
  information_provenance: string;
  summary_payload: {
    entrySource?: string;
    authorDisplayName?: string;
    summary?: string;
    observations?: string;
    patientReportedInfo?: string | null;
    allergiesReported?: string | null;
    medicalHistoryReported?: string | null;
    handoverNotes?: string | null;
    manualVitals?: ManualVitalsPayload | null;
    latestClarificationResponse?: {
      clarificationId: string;
      responseText: string;
      respondedAt: string;
      respondedBy: string;
    };
  };
  change_reason: string;
  requires_reacknowledgement: boolean;
  created_at: string;
  author_name: string | null;
}

export interface SharedPacketReview {
  id: string;
  referral_packet_version_id: string;
  version_number: number;
  review_outcome: string;
  review_note: string | null;
  reviewed_at: string;
  reviewer_name: string;
}

export interface SharedPacketClarification {
  id: string;
  question: string;
  response_text: string | null;
  status: string;
  requested_at: string;
  responded_at: string | null;
  requester_name: string;
  responder_name: string | null;
}

export interface SharedClinicalPacketPayload {
  mission: {
    id: string;
    missionCode: string;
    currentState: string;
    patientRefCode: string | null;
    patientDisplayName: string | null;
    preferredLanguage: string | null;
  };
  packetStage: string;
  isClosed: boolean;
  referralRequest: {
    id: string;
    attempt_sequence: number;
    status: string;
    required_capability_code: string;
    clinical_priority_basis: string;
    current_packet_version: number;
    version_number: number;
    created_at: string;
    updated_at: string;
    receiving_hospital_name: string | null;
    packet_id: string | null;
    latest_version_number: number | null;
  } | null;
  assignedClinicians: Array<{
    user_id: string;
    display_name: string;
    organization_name: string;
  }>;
  versions: SharedPacketVersion[];
  reviews: SharedPacketReview[];
  clarifications: SharedPacketClarification[];
  notes: Array<{
    id: string;
    visibility_scope: string;
    body: string;
    created_at: string;
    author_name: string;
  }>;
  openClarificationsCount: number;
  handoverReadiness: {
    isComplete: boolean;
    missingFields: string[];
    disclaimer: string;
  };
}

export async function fetchSharedClinicalPacketApi(
  missionId: string,
  signal?: AbortSignal
): Promise<SharedClinicalPacketPayload> {
  const res = await apiGet<SharedClinicalPacketPayload>(
    `/coordination/missions/${encodeURIComponent(missionId)}/packet`,
    signal
  );
  return res.data;
}

export async function submitCrewClinicalPacketApi(
  missionId: string,
  payload: {
    observations: string;
    patientReportedInfo?: string;
    allergiesReported?: string;
    medicalHistoryReported?: string;
    handoverNotes?: string;
    manualVitals?: {
      heartRateBpm?: number;
      spo2Percent?: number;
      temperatureC?: number;
      systolicMmHg?: number;
      diastolicMmHg?: number;
      respiratoryRate?: number;
    };
    changeReason?: string;
    expectedPacketVersion?: number;
    idempotencyKey?: string;
  }
) {
  const res = await apiPost<SharedClinicalPacketPayload & { deduplicated?: boolean; notice?: string }>(
    `/coordination/missions/${encodeURIComponent(missionId)}/packet/submit`,
    payload
  );
  return res.data;
}

export async function respondToClarificationApi(
  missionId: string,
  clarificationId: string,
  payload: {
    responseText: string;
    observationsUpdate?: string;
    expectedPacketVersion?: number;
  }
) {
  const res = await apiPost<SharedClinicalPacketPayload>(
    `/coordination/missions/${encodeURIComponent(missionId)}/clarifications/${encodeURIComponent(clarificationId)}/respond`,
    payload
  );
  return res.data;
}

export async function requestSharedClarificationApi(
  missionId: string,
  payload: {
    category: 'OBSERVATIONS' | 'VITAL_SIGNS' | 'ALLERGIES_MEDS' | 'PATIENT_HISTORY' | 'HANDOVER_READINESS' | 'OTHER';
    question: string;
  }
) {
  const res = await apiPost<SharedClinicalPacketPayload>(
    `/coordination/missions/${encodeURIComponent(missionId)}/clarifications`,
    payload
  );
  return res.data;
}

export async function reviewSharedPacketApi(
  missionId: string,
  payload: {
    outcome: 'APPROVED' | 'NEEDS_REVISION' | 'AWAITING_REVIEW';
    reviewNote: string;
    packetVersionNumber?: number;
    expectedPacketVersion?: number;
  }
) {
  const res = await apiPost<SharedClinicalPacketPayload & { notice?: string }>(
    `/coordination/missions/${encodeURIComponent(missionId)}/review`,
    payload
  );
  return res.data;
}
