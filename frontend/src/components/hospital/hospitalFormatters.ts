import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';

export interface DiversionStatusMeta {
  code: string;
  label: string;
  scope: string;
  description: string;
  tone: 'positive' | 'warning' | 'critical' | 'neutral';
  pillClass: string;
  dotClass: string;
}

export function getDiversionStatusMeta(operatingStatus: string | null | undefined): DiversionStatusMeta {
  const code = (operatingStatus ?? 'UNKNOWN').toUpperCase();
  switch (code) {
    case 'OPERATIONAL':
      return {
        code,
        label: 'Operational',
        scope: 'Hospital-wide',
        description: 'Accepting incoming emergency and specialist referrals under standard capacity.',
        tone: 'positive',
        pillClass: 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]',
        dotClass: 'bg-[#00c99a]',
      };
    case 'LIMITED_DIVERSION':
      return {
        code,
        label: 'Limited Diversion',
        scope: 'Hospital-wide',
        description: 'Facility reports partial intake restrictions on select incoming referrals due to capacity or service constraints. Individual departments retain separate snapshot statuses.',
        tone: 'warning',
        pillClass: 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]',
        dotClass: 'bg-[#ffb547]',
      };
    case 'FULL_DIVERSION':
      return {
        code,
        label: 'Full Diversion',
        scope: 'Hospital-wide',
        description: 'Facility is restricting new incoming emergency referrals and redirecting requests to alternate hospitals.',
        tone: 'critical',
        pillClass: 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#ff9aa6]',
        dotClass: 'bg-[#ff4d61]',
      };
    case 'CLOSED':
      return {
        code,
        label: 'Closed',
        scope: 'Hospital-wide',
        description: 'Facility is temporarily closed and unavailable for new referrals.',
        tone: 'critical',
        pillClass: 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#ff9aa6]',
        dotClass: 'bg-[#ff4d61]',
      };
    default:
      return {
        code: 'UNKNOWN',
        label: 'Status Unreported',
        scope: 'Hospital-wide',
        description: 'No confirmed hospital-wide operating status is currently available from the facility record.',
        tone: 'neutral',
        pillClass: 'border-[#475569]/70 bg-[#112434] text-[#94a8b7]',
        dotClass: 'bg-[#64748b]',
      };
  }
}

export function formatDepartmentDisplayName(
  departmentCode: string,
  rawDisplayName: string
): string {
  const code = departmentCode.toUpperCase();
  if (code === 'EMERGENCY_ED') return 'Emergency Dept (ED)';
  if (code === 'EMERGENCY') return 'Emergency (Main)';
  return rawDisplayName || departmentCode.replaceAll('_', ' ');
}

export function formatDepartmentShortLabel(departmentCode: string): string {
  const code = departmentCode.toUpperCase();
  if (code === 'EMERGENCY_ED') return 'ED (Core)';
  if (code === 'EMERGENCY') return 'ER (Main)';
  if (code === 'CARDIOLOGY') return 'Cardiology';
  if (code === 'TRAUMA') return 'Trauma';
  if (code === 'ICU') return 'ICU';
  return departmentCode.replaceAll('_', ' ');
}

export function isCapacitySnapshotStale(
  expiresAt: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (!Number.isFinite(parsed)) return false;
  return parsed < nowMs;
}

export function summarizeEdCapacityStatus(
  departments: HospitalDepartmentCapacity[]
): {
  statusLabel: string;
  departmentCode: string | null;
  isStale: boolean;
  availableBeds: number | null;
  totalBeds: number | null;
  observedAt: string | null;
} {
  const ed =
    departments.find((d) => d.department_code.toUpperCase() === 'EMERGENCY_ED') ??
    departments.find((d) => d.department_code.toUpperCase() === 'EMERGENCY') ??
    null;

  if (!ed) {
    return {
      statusLabel: 'Not configured',
      departmentCode: null,
      isStale: false,
      availableBeds: null,
      totalBeds: null,
      observedAt: null,
    };
  }

  return {
    statusLabel: ed.capacity_status ?? 'UNKNOWN',
    departmentCode: ed.department_code,
    isStale: isCapacitySnapshotStale(ed.expires_at),
    availableBeds: ed.available_beds,
    totalBeds: ed.total_beds,
    observedAt: ed.observed_at,
  };
}
