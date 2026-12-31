import { apiGet, apiPost } from './http-client';

export type ReferralStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING'
  | 'NEEDS_CLARIFICATION'
  | 'CAPACITY_UNCONFIRMED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'WITHDRAWN'
  | 'HANDOVER_ACKNOWLEDGED';

export type CapacityConfirmationState =
  | 'UNCONFIRMED'
  | 'CONFIRMED_AVAILABLE'
  | 'CONSTRAINED'
  | 'DIVERTING';

export interface HospitalRecommendationItem {
  hospitalId: string;
  organizationId: string;
  facilityCode: string;
  hospitalName: string;
  facilityType: string;
  jurisdictionCode: string;
  operatingStatus: string;
  capabilityTruthState:
    | 'VERIFIED_CAPABILITY'
    | 'REPORTED_CAPABILITY'
    | 'STALE_CAPABILITY'
    | 'UNKNOWN_CAPABILITY';
  trustnetPassportStatus: string;
  requiredCapabilityCode: string;
  matchingCapabilities: string[];
  hasRequiredCapability: boolean;
  capacityConfirmationState: CapacityConfirmationState;
  capacityObservationAgeMinutes: number | null;
  capacitySourceNote: string;
  distanceMeters: number | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaRangeLabel: string;
  etaSource: string;
  isSimulatedEta: boolean;
  existingReferralStatus: ReferralStatus | null;
  eligibleForReferral: boolean;
  inclusionReasons: string[];
  exclusionReasons: string[];
}

export interface ReferralClarificationItem {
  id: string;
  question: string;
  requestedAt: string;
  responseText: string | null;
  respondedAt: string | null;
  status: 'OPEN' | 'ANSWERED' | 'WITHDRAWN';
}

export interface ReferralRecord {
  id: string;
  careMissionId: string;
  missionCode: string;
  missionState: string;
  publicReference: string | null;
  attemptSequence: number;
  status: ReferralStatus;
  versionNumber: number;
  sendingOrganizationName: string | null;
  receivingHospitalId: string | null;
  receivingHospitalName: string | null;
  assignedAmbulanceCode: string | null;
  unitTrustStatus?: string | null;
  unitTrustVerifiedAt?: string | null;
  unitTrustExpiresAt?: string | null;
  crewCertification?: {
    status:
      | 'VERIFIED_CURRENT'
      | 'PARTIALLY_VERIFIED'
      | 'STALE'
      | 'EXPIRED'
      | 'SUSPENDED'
      | 'UNVERIFIED'
      | 'NO_CREW_ASSIGNED';
    totalCrew: number;
    verifiedCurrentCount: number;
    unverifiedCount: number;
    staleCount: number;
    expiredCount: number;
    suspendedCount: number;
    earliestExpiresAt: string | null;
    label: string;
    source: 'crew_members_and_trustnet_passports' | 'unavailable';
  };
  incidentCategoryCode: string | null;
  requiredCapabilityCode: string;
  requiredSetupTags: string[];
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaSource: string | null;
  isSimulatedEta: boolean;
  etaUpdatedAt: string | null;
  capacityConfirmationState: CapacityConfirmationState;
  arrivalStatus: string;
  expiresAt: string | null;
  acceptedByName: string | null;
  acceptedAt: string | null;
  receivingInstructions: string | null;
  declinedByName: string | null;
  declinedAt: string | null;
  declineReasonCode: string | null;
  declineExplanation: string | null;
  cancellationReason: string | null;
  clarifications: ReferralClarificationItem[];
  createdAt: string;
  updatedAt: string;
}

export async function fetchHospitalRecommendationsApi(
  missionId: string,
  signal?: AbortSignal
) {
  const res = await apiGet<{
    missionId: string;
    missionCode: string;
    requiredCapabilityCode: string;
    hospitals: HospitalRecommendationItem[];
  }>(`/missions/${missionId}/hospitals/recommendations`, signal);
  return res.data;
}

export async function fetchMissionReferralsApi(
  missionId: string,
  signal?: AbortSignal
): Promise<ReferralRecord[]> {
  const res = await apiGet<{ referrals: ReferralRecord[] }>(
    `/missions/${missionId}/referrals`,
    signal
  );
  return res.data.referrals;
}

export async function createReferralApi(
  missionId: string,
  payload: {
    receivingHospitalId: string;
    requiredCapabilityCode?: string;
    requiredSetupTags?: string[];
    operationalSummary?: string;
    idempotencyKey?: string;
  }
) {
  const res = await apiPost<{ deduplicated: boolean; referral: ReferralRecord }>(
    `/missions/${missionId}/referrals`,
    payload
  );
  return res.data;
}

export async function respondClarificationApi(
  referralId: string,
  responseText: string,
  clarificationId?: string
) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/respond-clarification`,
    { responseText, clarificationId }
  );
  return res.data.referral;
}

export async function cancelReferralApi(referralId: string, reason: string) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/cancel`,
    { reason }
  );
  return res.data.referral;
}

export async function fetchMyHospitalApi(signal?: AbortSignal) {
  const res = await apiGet<{
    hospital: { id: string; name: string; facility_code: string };
  }>('/referrals/meta/my-hospital', signal);
  return res.data.hospital;
}

export async function fetchHospitalIncomingReferralsApi(
  hospitalId: string,
  params: { status?: string; sort?: string },
  signal?: AbortSignal
): Promise<ReferralRecord[]> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.sort) qs.set('sort', params.sort);
  const res = await apiGet<{ referrals: ReferralRecord[] }>(
    `/hospitals/${hospitalId}/incoming-referrals?${qs.toString()}`,
    signal
  );
  return res.data.referrals;
}

export async function acceptReferralApi(
  referralId: string,
  payload: {
    expectedVersion?: number;
    receivingInstructions?: string;
    capacityConfirmationState?: CapacityConfirmationState;
  }
) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/accept`,
    payload
  );
  return res.data.referral;
}

export async function declineReferralApi(
  referralId: string,
  payload: {
    declineReasonCode: string;
    explanation?: string;
    expectedVersion?: number;
  }
) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/decline`,
    payload
  );
  return res.data.referral;
}

export async function requestClarificationApi(referralId: string, question: string) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/request-clarification`,
    { question }
  );
  return res.data.referral;
}

export async function updateArrivalStatusApi(referralId: string, arrivalStatus: string) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/arrival-status`,
    { arrivalStatus }
  );
  return res.data.referral;
}

export interface CareOfferRecord {
  id: string;
  referral_request_id: string;
  version_number: number;
  status: 'DRAFT' | 'SUBMITTED' | 'ACKNOWLEDGED' | 'REVISED' | 'WITHDRAWN';
  available_specialty: string | null;
  proposed_care_pathway: string;
  preparation_status: 'NOT_STARTED' | 'PREPARING' | 'READY' | 'CONSTRAINED' | 'UNKNOWN';
  readiness_state: 'ESTIMATED' | 'CONFIRMED_OPERATIONAL' | 'PENDING_CONFIRMATION';
  operational_instructions: string | null;
  arrival_coordination_note: string | null;
  responsible_team: string | null;
  is_clinical_order: false;
  created_at: string;
  updated_at: string;
}

export async function acknowledgeReferralReceiptApi(referralId: string, note?: string) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/acknowledge-receipt`,
    { note }
  );
  return res.data.referral;
}

export async function startReferralReviewApi(referralId: string, note?: string) {
  const res = await apiPost<{ referral: ReferralRecord }>(
    `/referrals/${referralId}/start-review`,
    { note }
  );
  return res.data.referral;
}

export async function fetchCareOffersApi(referralId: string, signal?: AbortSignal) {
  const res = await apiGet<{ available: boolean; disclaimer: string; offers: CareOfferRecord[] }>(
    `/referrals/${referralId}/care-offers`,
    signal
  );
  return res.data;
}

export async function submitCareOfferApi(
  referralId: string,
  payload: {
    status?: 'DRAFT' | 'SUBMITTED';
    availableSpecialty?: string;
    proposedCarePathway: string;
    preparationStatus: CareOfferRecord['preparation_status'];
    readinessState: CareOfferRecord['readiness_state'];
    operationalInstructions?: string;
    responsibleTeam?: string;
  }
) {
  const res = await apiPost<{ deduplicated: boolean; offer: CareOfferRecord }>(
    `/referrals/${referralId}/care-offers`,
    payload
  );
  return res.data;
}

export async function fetchAcceptedHospitalApi(missionId: string, signal?: AbortSignal) {
  const res = await apiGet<{
    missionId: string;
    missionCode: string;
    missionState: string;
    hasAcceptedHospital: boolean;
    acceptedHospital: Record<string, unknown> | null;
    note?: string;
  }>(`/missions/${missionId}/accepted-hospital`, signal);
  return res.data;
}
