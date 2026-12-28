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

export interface HospitalStaffRow {
  id: string;
  department_id: string | null;
  staff_role: string;
  can_decide_referrals: boolean;
  can_acknowledge_handover: boolean;
  status: string;
  display_name: string;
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

export interface HospitalNotificationRow {
  id: string;
  care_mission_id: string | null;
  mission_code: string | null;
  channel: string;
  event_type: string;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface HospitalHandoverStats {
  avgMinutes: number | null;
  sampleCount: number;
  totalRecords: number;
  source: string;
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
    last_updated_at?: string | null;
  };
  trustnet: {
    verification_status: string;
    verification_category: string;
    evidence_reference: string | null;
    evidence_type?: string | null;
    source_channel?: string | null;
    verification_method?: string | null;
    verification_timestamp: string | null;
    expiry_timestamp: string | null;
    next_check_timestamp?: string | null;
    status_reason: string;
    suspension_reason?: string | null;
    version_number?: number | null;
  };
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services: HospitalServiceRow[];
  staff?: HospitalStaffRow[];
  referralsSummary: {
    pending: number;
    needsClarification: number;
    accepted: number;
    declined: number;
    handoverAcknowledged: number;
  };
  handoverStats?: HospitalHandoverStats;
  unreadNotifications?: number;
  recentActivity: HospitalActivityRow[];
}

export async function fetchHospitalNotificationsApi(signal?: AbortSignal): Promise<{
  items: HospitalNotificationRow[];
  unreadCount: number;
}> {
  const res = await apiGet<{ items: HospitalNotificationRow[]; unreadCount: number }>(
    '/hospitals/me/notifications',
    signal
  );
  return res.data;
}

export async function markHospitalNotificationReadApi(id: string) {
  const res = await apiPost(`/hospitals/me/notifications/${id}/read`, {});
  return res.data;
}

export async function markAllHospitalNotificationsReadApi() {
  const res = await apiPost<{ markedRead: number }>('/hospitals/me/notifications/read-all', {});
  return res.data;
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

export type BedCategory = 'GENERAL' | 'ED' | 'ICU' | 'HDU' | 'ISOLATION' | 'PEDIATRIC';

export interface BedLedgerSummaryPayload {
  available: boolean;
  status: 'LEDGER_ACTIVE' | 'LEDGER_UNAVAILABLE' | 'NOT_CONFIGURED';
  isSynthetic: boolean;
  disclaimer: string;
  totals: {
    totalBeds: number;
    occupiedBeds: number;
    reservedBeds: number;
    availableBeds: number;
    expiredPendingCount: number;
  };
  ledgers: Array<{
    id: string;
    department_id: string;
    bed_category: BedCategory;
    total_beds: number;
    reserved_beds: number;
    occupied_beds: number;
    available_beds: number;
    version_number: number;
    updated_at: string;
  }>;
  activeReservations: Array<{
    id: string;
    department_id: string;
    bed_category: BedCategory;
    care_mission_id: string | null;
    referral_request_id: string | null;
    status: 'RESERVED' | 'ADMITTED' | 'DISCHARGED' | 'RELEASED' | 'EXPIRED' | 'CANCELLED';
    reserved_at: string;
    expires_at: string | null;
    notes: string | null;
  }>;
}

export async function fetchBedLedgerSummaryApi(
  signal?: AbortSignal
): Promise<BedLedgerSummaryPayload> {
  const res = await apiGet<BedLedgerSummaryPayload>('/hospitals/me/beds', signal);
  return res.data;
}

export async function configureBedLedgerApi(payload: {
  departmentId: string;
  bedCategory: BedCategory;
  totalBeds: number;
  reason?: string;
}) {
  const res = await apiPost('/hospitals/me/beds/configure', payload);
  return res.data;
}

export async function reserveHospitalBedApi(payload: {
  departmentId: string;
  bedCategory: BedCategory;
  ttlMinutes?: number;
  notes?: string;
}) {
  const res = await apiPost('/hospitals/me/beds/reservations', payload);
  return res.data;
}

export async function transitionBedReservationApi(
  reservationId: string,
  action: 'ADMIT' | 'DISCHARGE' | 'RELEASE' | 'CANCEL',
  reason?: string
) {
  const res = await apiPost(`/hospitals/me/beds/reservations/${reservationId}/transition`, {
    action,
    reason,
  });
  return res.data;
}

export async function reconcileBedLedgerApi() {
  const res = await apiPost<{
    expiredReleasedCount: number;
    checkedLedgers: number;
    isConsistent: boolean;
  }>('/hospitals/me/beds/reconcile', {});
  return res.data;
}
