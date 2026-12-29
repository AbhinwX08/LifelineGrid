import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import {
  formatDepartmentDisplayName,
  formatDepartmentShortLabel,
  isCapacitySnapshotStale,
} from './hospitalFormatters';

/**
 * Configurable presentation-only utilization thresholds.
 * These are display states only and do NOT alter dispatch eligibility,
 * hospital diversion rules, or clinical workflows.
 */
export const CAPACITY_DISPLAY_THRESHOLDS = {
  moderateMinPct: 60,
  highMinPct: 80,
  atCapacityMinPct: 100,
} as const;

export type CapacityDisplayStatus =
  | 'AVAILABLE'
  | 'MODERATE'
  | 'HIGH'
  | 'AT_CAPACITY'
  | 'UNAVAILABLE';

export interface CapacityStatusMeta {
  status: CapacityDisplayStatus;
  label: string;
  shortLabel: string;
  barOccupiedClass: string;
  badgeClass: string;
  dotClass: string;
}

export const CAPACITY_STATUS_META: Record<CapacityDisplayStatus, CapacityStatusMeta> = {
  AVAILABLE: {
    status: 'AVAILABLE',
    label: 'Available',
    shortLabel: 'Available',
    barOccupiedClass: 'bg-gradient-to-r from-[#00a99d] to-[#00c99a]',
    badgeClass: 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]',
    dotClass: 'bg-[#00c99a]',
  },
  MODERATE: {
    status: 'MODERATE',
    label: 'Moderate Utilization',
    shortLabel: 'Moderate',
    barOccupiedClass: 'bg-gradient-to-r from-[#d99124] to-[#ffb547]',
    badgeClass: 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]',
    dotClass: 'bg-[#ffb547]',
  },
  HIGH: {
    status: 'HIGH',
    label: 'High Utilization',
    shortLabel: 'High',
    barOccupiedClass: 'bg-gradient-to-r from-[#d63d51] to-[#ff6b7d]',
    badgeClass: 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#ff9aa6]',
    dotClass: 'bg-[#ff4d61]',
  },
  AT_CAPACITY: {
    status: 'AT_CAPACITY',
    label: 'At Capacity',
    shortLabel: 'Full',
    barOccupiedClass: 'bg-[#ff3b52]',
    badgeClass: 'border-[#ff3b52]/60 bg-[#ff3b52]/20 text-[#ffc0c8]',
    dotClass: 'bg-[#ff3b52]',
  },
  UNAVAILABLE: {
    status: 'UNAVAILABLE',
    label: 'Data Unavailable',
    shortLabel: 'Unavailable',
    barOccupiedClass: 'bg-[#475569]',
    badgeClass: 'border-[#64748b]/50 bg-[#112434] text-[#9fb2bf]',
    dotClass: 'bg-[#64748b]',
  },
};

export interface DepartmentCapacityMetric {
  departmentId: string;
  departmentCode: string;
  displayName: string;
  shortLabel: string;
  isActive: boolean;
  operationalStatus: string;
  verificationState: string | null;
  totalCapacity: number | null;
  occupiedCapacity: number | null;
  availableCapacity: number | null;
  criticalCareAvailable: number | null;
  utilizationPercentage: number | null;
  displayStatus: CapacityDisplayStatus;
  isValidForAggregation: boolean;
  isStale: boolean;
  observedAt: string | null;
  expiresAt: string | null;
  dataQualityWarning: string | null;
}

export interface HospitalCapacitySummary {
  departments: DepartmentCapacityMetric[];
  totals: {
    totalCapacity: number | null;
    occupiedCapacity: number | null;
    availableCapacity: number | null;
    utilizationPercentage: number | null;
  };
  reporting: {
    totalConfigured: number;
    reportingDepartments: number;
    incompleteDepartments: number;
    staleDepartments: number;
    excludedInactiveCount: number;
    duplicateCount: number;
    maxDepartmentCapacity: number;
    latestObservedAt: string | null;
    oldestObservedAt: string | null;
    hasMixedTimestamps: boolean;
  };
}

export interface CapacityInsights {
  highestUtilization: DepartmentCapacityMetric | null;
  greatestAvailable: DepartmentCapacityMetric | null;
  elevatedPressureCount: number;
  atCapacityCount: number;
  incompleteCount: number;
  staleCount: number;
}

export function classifyUtilization(utilizationPercentage: number | null): CapacityDisplayStatus {
  if (utilizationPercentage === null || !Number.isFinite(utilizationPercentage)) {
    return 'UNAVAILABLE';
  }
  if (utilizationPercentage >= CAPACITY_DISPLAY_THRESHOLDS.atCapacityMinPct) {
    return 'AT_CAPACITY';
  }
  if (utilizationPercentage >= CAPACITY_DISPLAY_THRESHOLDS.highMinPct) {
    return 'HIGH';
  }
  if (utilizationPercentage >= CAPACITY_DISPLAY_THRESHOLDS.moderateMinPct) {
    return 'MODERATE';
  }
  return 'AVAILABLE';
}

export function computeDepartmentMetric(
  row: HospitalDepartmentCapacity,
  nowMs = Date.now()
): DepartmentCapacityMetric {
  const total = row.total_beds;
  const avail = row.available_beds;
  const isStale = isCapacitySnapshotStale(row.expires_at, nowMs);

  let occupied: number | null = null;
  let utilPct: number | null = null;
  let isValidForAggregation = false;
  let dataQualityWarning: string | null = null;

  if (!row.is_active) {
    dataQualityWarning = 'Inactive department excluded from hospital totals.';
  } else if (total === null || avail === null) {
    dataQualityWarning = 'Incomplete snapshot: total or available beds missing.';
  } else if (total < 0 || avail < 0) {
    dataQualityWarning = 'Invalid negative capacity value reported.';
  } else if (total === 0) {
    dataQualityWarning = 'Zero total capacity; utilization cannot be calculated.';
  } else if (avail > total) {
    // Do NOT silently clamp inconsistent data
    occupied = total - avail;
    dataQualityWarning = `Inconsistent snapshot: available (${avail}) exceeds total (${total}).`;
  } else {
    occupied = total - avail;
    utilPct = Math.round((occupied / total) * 100);
    isValidForAggregation = true;
  }

  return {
    departmentId: row.department_id,
    departmentCode: row.department_code,
    displayName: formatDepartmentDisplayName(row.department_code, row.display_name),
    shortLabel: formatDepartmentShortLabel(row.department_code),
    isActive: row.is_active,
    operationalStatus: row.capacity_status ?? 'UNKNOWN',
    verificationState: row.verification_state ?? null,
    totalCapacity: total,
    occupiedCapacity: occupied,
    availableCapacity: avail,
    criticalCareAvailable: row.critical_care_beds_available,
    utilizationPercentage: utilPct,
    displayStatus: classifyUtilization(utilPct),
    isValidForAggregation,
    isStale,
    observedAt: row.observed_at,
    expiresAt: row.expires_at,
    dataQualityWarning,
  };
}

export function summarizeHospitalCapacity(
  rows: HospitalDepartmentCapacity[],
  nowMs = Date.now()
): HospitalCapacitySummary {
  const seenIds = new Set<string>();
  const uniqueRows: HospitalDepartmentCapacity[] = [];
  let duplicateCount = 0;

  for (const row of rows) {
    if (seenIds.has(row.department_id)) {
      duplicateCount += 1;
      continue;
    }
    seenIds.add(row.department_id);
    uniqueRows.push(row);
  }

  const metrics = uniqueRows.map((r) => computeDepartmentMetric(r, nowMs));

  let totalSum = 0;
  let occSum = 0;
  let availSum = 0;
  let reportingDepartments = 0;
  let incompleteDepartments = 0;
  let staleDepartments = 0;
  let excludedInactiveCount = 0;
  let maxDepartmentCapacity = 0;

  const validTimestamps: number[] = [];

  for (const m of metrics) {
    if (!m.isActive) {
      excludedInactiveCount += 1;
      continue;
    }
    if (m.isStale) staleDepartments += 1;
    if (m.isValidForAggregation && m.totalCapacity !== null && m.occupiedCapacity !== null && m.availableCapacity !== null) {
      totalSum += m.totalCapacity;
      occSum += m.occupiedCapacity;
      availSum += m.availableCapacity;
      reportingDepartments += 1;
      if (m.totalCapacity > maxDepartmentCapacity) maxDepartmentCapacity = m.totalCapacity;
    } else {
      incompleteDepartments += 1;
    }
    if (m.observedAt) {
      const ts = Date.parse(m.observedAt);
      if (Number.isFinite(ts)) validTimestamps.push(ts);
    }
  }

  const hasValidTotals = reportingDepartments > 0 && totalSum > 0;
  const latestMs = validTimestamps.length > 0 ? Math.max(...validTimestamps) : null;
  const oldestMs = validTimestamps.length > 0 ? Math.min(...validTimestamps) : null;

  return {
    departments: metrics,
    totals: {
      totalCapacity: reportingDepartments > 0 ? totalSum : null,
      occupiedCapacity: reportingDepartments > 0 ? occSum : null,
      availableCapacity: reportingDepartments > 0 ? availSum : null,
      utilizationPercentage: hasValidTotals ? Math.round((occSum / totalSum) * 100) : null,
    },
    reporting: {
      totalConfigured: uniqueRows.length,
      reportingDepartments,
      incompleteDepartments,
      staleDepartments,
      excludedInactiveCount,
      duplicateCount,
      maxDepartmentCapacity,
      latestObservedAt: latestMs !== null ? new Date(latestMs).toISOString() : null,
      oldestObservedAt: oldestMs !== null ? new Date(oldestMs).toISOString() : null,
      hasMixedTimestamps: latestMs !== null && oldestMs !== null && latestMs !== oldestMs,
    },
  };
}

export function buildCapacityInsights(summary: HospitalCapacitySummary): CapacityInsights {
  const valid = summary.departments.filter(
    (d) => d.isActive && d.isValidForAggregation && d.utilizationPercentage !== null
  );

  // Sort deterministically: utilization desc, then totalCapacity desc, then displayName asc
  const byUtilDesc = [...valid].sort((a, b) => {
    const du = (b.utilizationPercentage ?? -1) - (a.utilizationPercentage ?? -1);
    if (du !== 0) return du;
    const dt = (b.totalCapacity ?? 0) - (a.totalCapacity ?? 0);
    if (dt !== 0) return dt;
    return a.displayName.localeCompare(b.displayName);
  });

  // Greatest available beds desc, then displayName asc
  const byAvailDesc = [...valid].sort((a, b) => {
    const da = (b.availableCapacity ?? -1) - (a.availableCapacity ?? -1);
    if (da !== 0) return da;
    return a.displayName.localeCompare(b.displayName);
  });

  return {
    highestUtilization: byUtilDesc[0] ?? null,
    greatestAvailable: byAvailDesc[0] ?? null,
    elevatedPressureCount: valid.filter(
      (d) => d.displayStatus === 'HIGH' || d.displayStatus === 'AT_CAPACITY'
    ).length,
    atCapacityCount: valid.filter((d) => d.displayStatus === 'AT_CAPACITY').length,
    incompleteCount: summary.reporting.incompleteDepartments,
    staleCount: summary.reporting.staleDepartments,
  };
}
