import type { TrustnetPassportStatus } from '../../services/trustnet.service';

/**
 * Centralized plain-language presentation mapping for TRUSTNET statuses,
 * capability categories, evidence types, and record labels.
 *
 * Raw backend enums remain untouched inside API payloads and are always
 * accessible inside expandable detail views ("View Details").
 */

export const TRUSTNET_STATUS_LABEL: Record<TrustnetPassportStatus, string> = {
  VERIFIED_CURRENT: 'Verified',
  REPORTED: 'Reported',
  STALE: 'Outdated',
  UNKNOWN: 'Unknown',
  SUSPENDED: 'Suspended',
};

export const TRUSTNET_STATUS_PILL_STYLE: Record<
  TrustnetPassportStatus,
  { dot: string; text: string; pill: string }
> = {
  VERIFIED_CURRENT: {
    dot: 'bg-[#00c99a]',
    text: 'text-[#7ef2d4]',
    pill: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  },
  REPORTED: {
    dot: 'bg-[#f59e0b]',
    text: 'text-[#fcd34d]',
    pill: 'border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#fcd34d]',
  },
  STALE: {
    dot: 'bg-[#f59e0b]',
    text: 'text-[#fde68a]',
    pill: 'border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#fde68a]',
  },
  UNKNOWN: {
    dot: 'bg-[#94a3b8]',
    text: 'text-[#cbd5e1]',
    pill: 'border-[#64748b]/45 bg-[#64748b]/18 text-[#cbd5e1]',
  },
  SUSPENDED: {
    dot: 'bg-[#ff4d61]',
    text: 'text-[#ff9aa6]',
    pill: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
  },
};

const KNOWN_CATEGORY_LABELS: Record<string, string> = {
  CREW_DUTY: 'Crew Duty',
  EQUIPMENT_CHECKLIST: 'Equipment Check',
  VEHICLE_READINESS: 'Vehicle Readiness',
  VEHICLE_DOCUMENT: 'Compliance Doc',
  HOSPITAL_CAPABILITY: 'Hospital Capability',
  FACILITY_AVAILABILITY: 'Facility Status',
  GENERAL_MEDICINE: 'General Medicine',
  EMERGENCY_MEDICINE: 'Emergency Care',
  EMERGENCY: 'Emergency',
  CRITICAL_CARE: 'Critical Care',
  INTENSIVE_CARE: 'Intensive Care',
  DIAGNOSTIC: 'Diagnostic',
  DIAGNOSTICS: 'Diagnostics',
  IMAGING: 'Imaging',
  RADIOLOGY: 'Radiology',
  SURGICAL: 'Surgical',
  SURGERY: 'Surgery',
  TRAUMA: 'Trauma Care',
  CARDIOLOGY: 'Cardiology',
  NEUROLOGY: 'Neurology',
  PEDIATRICS: 'Pediatrics',
  MATERNITY: 'Maternity',
  OBSTETRICS: 'Maternity',
  LABORATORY: 'Laboratory',
  PHARMACY: 'Pharmacy',
  REHABILITATION: 'Rehabilitation',
  BURN_CARE: 'Burn Care',
  BLOOD_BANK: 'Blood Bank',
  TRANSFER: 'Transfer',
};

const KNOWN_EVIDENCE_TYPE_LABELS: Record<string, string> = {
  CAPABILITY_VERIFICATION: 'Capability Check',
  AVAILABILITY_SNAPSHOT: 'Bed Update',
  CAPACITY_SNAPSHOT: 'Capacity Update',
  FACILITY_AVAILABILITY: 'Facility Status',
  FACILITY_STATUS: 'Facility Status',
  FACILITY_DESK_CHECK: 'Desk Check',
  DOCUMENT_CHECK: 'Document Check',
  EQUIPMENT_CHECK: 'Equipment Check',
  EQUIPMENT_CHECKLIST: 'Equipment Check',
  EQUIPMENT_AUDIT: 'Equipment Audit',
  CREW_DUTY: 'Duty Log',
  CREW_DUTY_LOG: 'Duty Log',
  VEHICLE_READINESS: 'Vehicle Check',
  MANUAL_REPORT: 'Manual Report',
  SELF_REPORT: 'Hospital Report',
  INSPECTION: 'Inspection',
  AUDIT_LOG: 'Audit Record',
  HANDOVER_ACK: 'Handover Record',
};

const KNOWN_SOURCE_LABELS: Record<string, string> = {
  FACILITY_DESK_REPORT: 'Hospital Desk',
  HOSPITAL_DESK_REPORT: 'Hospital Desk',
  HOSPITAL_SELF_REPORT: 'Hospital Report',
  ADMIN_AUDIT: 'Admin Review',
  SYSTEM_TELEMETRY: 'Live Feed',
  AUTOMATED_CHECK: 'Auto Check',
  SEED_DEMO: 'Demo Record',
  DISPATCH_DESK: 'Dispatch Desk',
  CREW_APP: 'Crew App',
};

const KNOWN_RECORD_STATUS_LABELS: Record<string, string> = {
  FACTUAL_RECORD_AVAILABLE: 'Records Available',
  INSUFFICIENT_HISTORY: 'Not Enough Data',
  NO_DATA: 'No Data',
  AVAILABLE: 'Available',
  PARTIAL: 'Partial',
  UNAVAILABLE: 'Unavailable',
};

function toTitleCaseFromCode(raw: string): string {
  return raw
    .trim()
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => {
      const upper = part.toUpperCase();
      if (upper === 'ICU' || upper === 'ED' || upper === 'ER' || upper === 'CT' || upper === 'MRI' || upper === 'OR') {
        return upper;
      }
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

function isEnumLike(raw: string): boolean {
  return /^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(raw.trim());
}

/**
 * Safely normalizes any raw verification status into one of the five
 * canonical TrustnetPassportStatus values. Unknown or unexpected values
 * ALWAYS resolve to 'UNKNOWN' — never to 'VERIFIED_CURRENT'.
 */
export function normalizeTrustnetStatus(raw: string | null | undefined): TrustnetPassportStatus {
  if (!raw) return 'UNKNOWN';
  const upper = raw.trim().toUpperCase();
  if (upper === 'VERIFIED_CURRENT') return 'VERIFIED_CURRENT';
  if (upper === 'REPORTED') return 'REPORTED';
  if (upper === 'STALE') return 'STALE';
  if (upper === 'SUSPENDED' || upper === 'SUSPENDED_OUT_OF_SERVICE') return 'SUSPENDED';
  return 'UNKNOWN';
}

export function formatTrustnetStatusLabel(raw: string | null | undefined): string {
  return TRUSTNET_STATUS_LABEL[normalizeTrustnetStatus(raw)];
}

export function formatCategoryLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return 'General';
  const key = raw.trim().toUpperCase();
  return KNOWN_CATEGORY_LABELS[key] ?? toTitleCaseFromCode(raw);
}

export function formatEvidenceTypeLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return 'Verification Record';
  const key = raw.trim().toUpperCase();
  return KNOWN_EVIDENCE_TYPE_LABELS[key] ?? (isEnumLike(raw) ? toTitleCaseFromCode(raw) : raw.trim());
}

export function formatSourceLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return 'Unknown Source';
  const key = raw.trim().toUpperCase();
  return KNOWN_SOURCE_LABELS[key] ?? (isEnumLike(raw) ? toTitleCaseFromCode(raw) : raw.trim());
}

export function formatRecordStatusLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return 'Not Enough Data';
  const key = raw.trim().toUpperCase();
  return KNOWN_RECORD_STATUS_LABELS[key] ?? toTitleCaseFromCode(raw);
}
