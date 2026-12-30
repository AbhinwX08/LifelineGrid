export type MissionBadgeTone =
  | 'critical'
  | 'warning'
  | 'info'
  | 'success'
  | 'neutral';

export type SeverityBadgeTone =
  | 'critical'
  | 'high'
  | 'moderate'
  | 'low'
  | 'unspecified';

const MISSION_STATE_LABELS: Record<string, string> = {
  ARRIVED_AT_HOSPITAL: 'Arrived at Hospital',
  ASSIGNED: 'Assigned',
  AWAITING_ALLOCATION: 'Awaiting Allocation',
  CANCELLED: 'Cancelled',
  CLOSED: 'Closed',
  CREATED: 'Created',
  CREW_ACKNOWLEDGED: 'Crew Acknowledged',
  EN_ROUTE_TO_HOSPITAL: 'En Route to Hospital',
  EN_ROUTE_TO_PATIENT: 'En Route to Patient',
  EN_ROUTE_TO_PICKUP: 'En Route to Pickup',
  ESCALATED: 'Escalated',
  ESCALATED_NO_ELIGIBLE_RESOURCE: 'Escalated — No Eligible Resource',
  FACILITY_ACCEPTED: 'Facility Accepted',
  FACILITY_COORDINATION_PENDING: 'Facility Coordination Pending',
  HANDOVER_COMPLETED: 'Handover Completed',
  HANDOVER_IN_PROGRESS: 'Handover in Progress',
  MISSION_CANCELLED: 'Mission Cancelled',
  MISSION_COMPLETED: 'Mission Completed',
  ON_SCENE: 'On Scene',
  RECEIVED: 'Received',
  RESOURCE_ASSIGNED: 'Resource Assigned',
  RESOURCE_RECOMMENDED: 'Resource Recommended',
  TRANSPORTING: 'Transporting',
};

const LOWERCASE_CONNECTORS = new Set(['to', 'at', 'in', 'of', 'for', 'on', 'no', 'and', 'or']);

const MISSION_STATE_TONES: Record<string, MissionBadgeTone> = {
  ESCALATED: 'critical',
  ESCALATED_NO_ELIGIBLE_RESOURCE: 'critical',
  FACILITY_COORDINATION_PENDING: 'warning',
  AWAITING_ALLOCATION: 'warning',
  HANDOVER_IN_PROGRESS: 'warning',
  FACILITY_ACCEPTED: 'success',
  ARRIVED_AT_HOSPITAL: 'success',
  HANDOVER_COMPLETED: 'success',
  MISSION_COMPLETED: 'success',
  EN_ROUTE_TO_HOSPITAL: 'info',
  EN_ROUTE_TO_PATIENT: 'info',
  EN_ROUTE_TO_PICKUP: 'info',
  ON_SCENE: 'info',
  TRANSPORTING: 'info',
  ASSIGNED: 'info',
  CREW_ACKNOWLEDGED: 'info',
  RESOURCE_ASSIGNED: 'info',
  RESOURCE_RECOMMENDED: 'info',
  RECEIVED: 'info',
  CREATED: 'info',
  CANCELLED: 'neutral',
  MISSION_CANCELLED: 'neutral',
  CLOSED: 'neutral',
};

export function stripDemoTag(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\s*\[DEMO\]/gi, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function formatMissionStateLabel(state: string | null | undefined): string {
  const raw = state?.trim();
  if (!raw) return 'Not available';
  const normalized = raw.toUpperCase();
  if (MISSION_STATE_LABELS[normalized]) {
    return MISSION_STATE_LABELS[normalized];
  }
  return normalized
    .split('_')
    .filter(Boolean)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && LOWERCASE_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function getMissionStateTone(state: string | null | undefined): MissionBadgeTone {
  const normalized = state?.trim().toUpperCase();
  if (!normalized) return 'neutral';
  return MISSION_STATE_TONES[normalized] ?? 'info';
}

export interface SeverityDisplay {
  raw: string;
  label: string;
  tone: SeverityBadgeTone;
}

export function formatSeverityDisplay(severity: string | null | undefined): SeverityDisplay {
  const raw = severity?.trim().toUpperCase() ?? '';
  switch (raw) {
    case 'CRITICAL':
      return { raw, label: 'Critical', tone: 'critical' };
    case 'HIGH':
      return { raw, label: 'High', tone: 'high' };
    case 'MODERATE':
    case 'MEDIUM':
      return { raw, label: raw === 'MODERATE' ? 'Moderate' : 'Medium', tone: 'moderate' };
    case 'LOW':
      return { raw, label: 'Low', tone: 'low' };
    case 'UNSPECIFIED':
    case '':
      return { raw: raw || 'UNSPECIFIED', label: 'Unspecified', tone: 'unspecified' };
    default:
      return {
        raw,
        label: raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase().replaceAll('_', ' '),
        tone: 'unspecified',
      };
  }
}

export function formatCategoryDisplay(category: string | null | undefined): string {
  const cleaned = category?.trim();
  if (!cleaned) return 'Not available';
  // Gently normalize inconsistent trailing lowercase wording (e.g. "Medical emergency" -> "Medical Emergency")
  // without altering clinical meaning or abbreviations.
  return cleaned
    .split(' ')
    .map((token, index) => {
      if (token === '/' || token === '-' || token === '—') return token;
      if (index > 0 && LOWERCASE_CONNECTORS.has(token.toLowerCase())) {
        return token.toLowerCase();
      }
      if (token === token.toLowerCase() && token.length > 0) {
        return token.charAt(0).toUpperCase() + token.slice(1);
      }
      return token;
    })
    .join(' ');
}

const REFERRAL_STATUS_LABELS: Record<string, string> = {
  APPROVED: 'Approved',
  ACCEPTED: 'Accepted',
  HANDOVER_ACKNOWLEDGED: 'Handover Acknowledged',
  NEEDS_CLARIFICATION: 'Needs Clarification',
  NEEDS_REVISION: 'Needs Revision',
  CAPACITY_UNCONFIRMED: 'Capacity Unconfirmed',
  AWAITING_REVIEW: 'Awaiting Review',
  PENDING: 'Pending',
  OPEN: 'Open',
  SUBMITTED: 'Submitted',
  DECLINED: 'Declined',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  WITHDRAWN: 'Withdrawn',
  SUPERSEDED: 'Superseded',
  ACTIVE: 'Active',
  RESOLVED: 'Resolved',
  UNCONFIRMED: 'Unconfirmed',
  CONFIRMED: 'Confirmed',
  AVAILABLE: 'Available',
  LIMITED: 'Limited',
  FULL: 'Full',
  NONE: 'None',
};

export function formatReadableCode(value: string | null | undefined, fallback = 'Not available'): string {
  const raw = value?.trim();
  if (!raw) return fallback;
  const normalized = raw.toUpperCase();
  if (REFERRAL_STATUS_LABELS[normalized]) {
    return REFERRAL_STATUS_LABELS[normalized];
  }
  return normalized
    .split('_')
    .filter(Boolean)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && LOWERCASE_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function getReferralClinicalVariant(
  status: string | null | undefined
): 'neutral' | 'blue' | 'amber' | 'green' | 'red' {
  const normalized = status?.trim().toUpperCase() ?? '';
  switch (normalized) {
    case 'APPROVED':
    case 'ACCEPTED':
    case 'HANDOVER_ACKNOWLEDGED':
    case 'CONFIRMED':
    case 'AVAILABLE':
    case 'ACTIVE':
    case 'RESOLVED':
      return 'green';
    case 'NEEDS_CLARIFICATION':
    case 'NEEDS_REVISION':
    case 'CAPACITY_UNCONFIRMED':
    case 'AWAITING_REVIEW':
    case 'PENDING':
    case 'OPEN':
    case 'LIMITED':
    case 'UNCONFIRMED':
      return 'amber';
    case 'DECLINED':
    case 'FULL':
    case 'ESCALATED':
      return 'red';
    case 'SUBMITTED':
      return 'blue';
    default:
      return 'neutral';
  }
}
