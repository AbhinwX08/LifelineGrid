import { apiGet, apiPost } from './http-client';

export interface HospitalDepartmentCapacity {
  department_id: string;
  department_code: string;
  display_name: string;
  is_active: boolean;
  total_beds: number | null;
  available_beds: number | null;
  critical_care_beds_available: number | null;
  capacity_status: 'OPEN' | 'CONSTRAINED' | 'DIVERTING' | 'UNKNOWN' | null;
  verification_state: string | null;
  capacity_source: string | null;
  observed_at: string | null;
  expires_at: string | null;
}

export interface HospitalCapabilityRow {
  id: string;
  capability_code: string;
  capability_name: string;
  capability_category: string;
  verification_state: string;
  last_verified_at: string | null;
}

export interface HospitalServiceRow {
  id: string;
  service_code: string;
  service_name: string;
  service_status: string;
}

export interface HospitalActivityRow {
  id: string;
  event_type: string;
  actor_role: string | null;
  reason: string | null;
  previous_state: string | null;
  new_state: string | null;
  event_occurred_at: string;
  mission_code: string;
}

export interface HospitalOverviewPayload {
  capturedAt: string;
  hospital: {
    id: string;
    facility_code: string;
    name: string;
    facility_type: string;
    address_line: string;
    jurisdiction_code: string;
    operating_status: string;
    affordability_band: string | null;
  };
  trustnet: {
    verification_status: string;
    verification_category: string;
    evidence_reference: string | null;
    verification_timestamp: string | null;
    expiry_timestamp: string | null;
    status_reason: string;
  };
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services: HospitalServiceRow[];
  referralsSummary: {
    pending: number;
    needsClarification: number;
    accepted: number;
    declined: number;
    handoverAcknowledged: number;
  };
  recentActivity: HospitalActivityRow[];
}

export async function fetchHospitalOverviewApi(
  signal?: AbortSignal
): Promise<HospitalOverviewPayload> {
  const res = await apiGet<HospitalOverviewPayload>('/hospitals/me/overview', signal);
  return res.data;
}

export async function recordDepartmentCapacityApi(payload: {
  departmentId: string;
  totalBeds: number;
  availableBeds: number;
  criticalCareBedsAvailable: number;
  capacityStatus: 'OPEN' | 'CONSTRAINED' | 'DIVERTING' | 'UNKNOWN';
}) {
  const res = await apiPost('/hospitals/me/capacity', payload);
  return res.data;
}
