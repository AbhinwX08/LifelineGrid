import { apiGet, apiPost } from './http-client';

export type TrustnetPassportStatus =
  | 'VERIFIED_CURRENT'
  | 'REPORTED'
  | 'STALE'
  | 'UNKNOWN'
  | 'SUSPENDED';

export interface TrustnetResourceItem {
  passport_id: string;
  resource_id: string;
  resource_code: string;
  resource_type: string;
  organization_name: string;
  verification_status: TrustnetPassportStatus;
  verification_category: string;
  evidence_type: string | null;
  evidence_reference: string | null;
  verification_timestamp: string | null;
  expiry_timestamp: string | null;
  next_check_timestamp: string | null;
  source_channel?: string | null;
  verification_method: string | null;
  suspension_reason: string | null;
  status_reason: string;
}

export interface ActiveShiftItem {
  shift_id: string;
  ambulance_id: string;
  vehicle_code: string;
  checkin_status: string;
  last_checkin_at: string | null;
  next_checkin_due: string | null;
  shift_status: string;
  passport_status: TrustnetPassportStatus | null;
  suspension_reason: string | null;
}

export async function fetchTrustnetResourcesApi(
  signal?: AbortSignal,
  resourceType?: 'AMBULANCE' | 'HOSPITAL'
): Promise<TrustnetResourceItem[]> {
  const qs = resourceType ? `?resourceType=${encodeURIComponent(resourceType)}` : '';
  const res = await apiGet<{ resources: TrustnetResourceItem[] }>(`/trustnet/resources${qs}`, signal);
  return res.data.resources;
}

export async function fetchMyActiveShiftsApi(signal?: AbortSignal): Promise<ActiveShiftItem[]> {
  const res = await apiGet<{ shifts: ActiveShiftItem[] }>('/trustnet/shifts/my-active', signal);
  return res.data.shifts;
}

export async function submitOneTapCheckInApi(shiftId: string, idempotencyKey: string) {
  const res = await apiPost<{
    deduplicated: boolean;
    vehicleCode: string;
    readinessStatus?: string;
    checkIn: { acknowledged_at: string; valid_until: string; disclaimer: string };
  }>(`/trustnet/shifts/${shiftId}/check-in`, { idempotencyKey, validityMinutes: 120 });
  return res.data;
}

export interface HospitalTrustHistoryPayload {
  hospitalId: string;
  facilityCode: string;
  hospitalName: string;
  status: 'INSUFFICIENT_HISTORY' | 'FACTUAL_RECORD_AVAILABLE';
  handoverMatch: {
    percentage: number | null;
    numerator: number;
    denominator: number;
    label: string;
  };
  reReferrals: {
    total: number;
    unexplainedCount: number;
    flagged: boolean;
  };
  calculationMethod: string;
  calculatedAt: string;
}

export interface EvidenceRecordItem {
  id: string;
  evidence_type_code: string;
  source_name: string;
  assertion_summary: string;
  verification_state: string;
  review_decision: string | null;
  rejection_reason: string | null;
  verified_at: string | null;
  expires_at: string | null;
  audit_reference: string | null;
  created_at: string;
}

export async function fetchHospitalTrustHistoryApi(
  hospitalId: string,
  signal?: AbortSignal
): Promise<HospitalTrustHistoryPayload> {
  const res = await apiGet<HospitalTrustHistoryPayload>(
    `/trustnet/hospitals/${hospitalId}/trust-history`,
    signal
  );
  return res.data;
}

export async function fetchResourceEvidenceApi(
  resourceId: string,
  signal?: AbortSignal
): Promise<EvidenceRecordItem[]> {
  const res = await apiGet<{ evidence: EvidenceRecordItem[] }>(
    `/trustnet/resources/${resourceId}/evidence`,
    signal
  );
  return res.data.evidence;
}

export async function reportShiftIssueApi(
  shiftId: string,
  payload: {
    issueCategory:
      | 'OXYGEN_READINESS'
      | 'STRETCHER_ISSUE'
      | 'EQUIPMENT_ISSUE'
      | 'VEHICLE_ISSUE'
      | 'CREW_AVAILABILITY'
      | 'OTHER';
    severity: 'MINOR' | 'MODERATE' | 'CRITICAL_SAFETY';
    explanation?: string;
  }
) {
  const res = await apiPost<{
    vehicleCode: string;
    resultingPassportStatus: string;
    triggeredRestriction: boolean;
  }>(`/trustnet/shifts/${shiftId}/report-issue`, payload);
  return res.data;
}
