import { describe, expect, it } from 'vitest';
import type { HospitalDepartmentCapacity } from '../../frontend/src/services/hospital-ops.service';
import {
  buildCapacityInsights,
  classifyUtilization,
  computeDepartmentMetric,
  summarizeHospitalCapacity,
} from '../../frontend/src/components/hospital/departmentCapacityAnalytics';

function makeDept(overrides: Partial<HospitalDepartmentCapacity> = {}): HospitalDepartmentCapacity {
  return {
    department_id: 'dept-1',
    department_code: 'EMERGENCY_ED',
    display_name: 'Emergency Department',
    is_active: true,
    total_beds: 20,
    available_beds: 10,
    critical_care_beds_available: 2,
    capacity_status: 'OPEN',
    verification_state: 'VERIFIED_CURRENT',
    capacity_source: 'HOSPITAL_SELF_REPORT',
    observed_at: '2026-12-27T04:17:00.000Z',
    expires_at: '2026-12-29T04:17:00.000Z',
    ...overrides,
  };
}

const NOW_MS = Date.parse('2026-12-28T12:00:00.000Z');

describe('departmentCapacityAnalytics', () => {
  it('classifies presentation thresholds at exact boundaries', () => {
    expect(classifyUtilization(null)).toBe('UNAVAILABLE');
    expect(classifyUtilization(0)).toBe('AVAILABLE');
    expect(classifyUtilization(59)).toBe('AVAILABLE');
    expect(classifyUtilization(60)).toBe('MODERATE');
    expect(classifyUtilization(79)).toBe('MODERATE');
    expect(classifyUtilization(80)).toBe('HIGH');
    expect(classifyUtilization(99)).toBe('HIGH');
    expect(classifyUtilization(100)).toBe('AT_CAPACITY');
    expect(classifyUtilization(105)).toBe('AT_CAPACITY');
  });

  it('handles 0 occupied, 1 occupied, and occupied equals total accurately', () => {
    const empty = computeDepartmentMetric(makeDept({ total_beds: 20, available_beds: 20 }), NOW_MS);
    expect(empty.occupiedCapacity).toBe(0);
    expect(empty.utilizationPercentage).toBe(0);
    expect(empty.displayStatus).toBe('AVAILABLE');

    const oneOcc = computeDepartmentMetric(makeDept({ total_beds: 20, available_beds: 19 }), NOW_MS);
    expect(oneOcc.occupiedCapacity).toBe(1);
    expect(oneOcc.utilizationPercentage).toBe(5);

    const full = computeDepartmentMetric(makeDept({ total_beds: 10, available_beds: 0 }), NOW_MS);
    expect(full.occupiedCapacity).toBe(10);
    expect(full.utilizationPercentage).toBe(100);
    expect(full.displayStatus).toBe('AT_CAPACITY');
  });

  it('rejects zero, null, negative, and inconsistent capacities without silent clamping', () => {
    const zero = computeDepartmentMetric(makeDept({ total_beds: 0, available_beds: 0 }), NOW_MS);
    expect(zero.isValidForAggregation).toBe(false);
    expect(zero.utilizationPercentage).toBeNull();
    expect(zero.displayStatus).toBe('UNAVAILABLE');

    const nullTotal = computeDepartmentMetric(makeDept({ total_beds: null, available_beds: 5 }), NOW_MS);
    expect(nullTotal.isValidForAggregation).toBe(false);
    expect(nullTotal.utilizationPercentage).toBeNull();

    const nullAvail = computeDepartmentMetric(makeDept({ total_beds: 20, available_beds: null }), NOW_MS);
    expect(nullAvail.isValidForAggregation).toBe(false);
    expect(nullAvail.utilizationPercentage).toBeNull();

    const negativeAvail = computeDepartmentMetric(makeDept({ total_beds: 20, available_beds: -2 }), NOW_MS);
    expect(negativeAvail.isValidForAggregation).toBe(false);
    expect(negativeAvail.dataQualityWarning).toMatch(/negative/i);

    const exceeds = computeDepartmentMetric(makeDept({ total_beds: 10, available_beds: 15 }), NOW_MS);
    expect(exceeds.isValidForAggregation).toBe(false);
    expect(exceeds.occupiedCapacity).toBe(-5);
    expect(exceeds.dataQualityWarning).toMatch(/exceeds total/i);
  });

  it('aggregates unique active departments, excludes duplicates/inactive, and detects stale snapshots', () => {
    const rows: HospitalDepartmentCapacity[] = [
      makeDept({
        department_id: 'd-ed',
        department_code: 'EMERGENCY_ED',
        total_beds: 28,
        available_beds: 12,
        expires_at: '2026-12-27T08:17:00.000Z', // stale
      }),
      // Duplicate ID must not double-count
      makeDept({
        department_id: 'd-ed',
        department_code: 'EMERGENCY_ED',
        total_beds: 28,
        available_beds: 12,
      }),
      makeDept({
        department_id: 'd-main',
        department_code: 'EMERGENCY',
        total_beds: 49,
        available_beds: 5,
        expires_at: '2026-12-29T08:17:00.000Z', // current
      }),
      makeDept({
        department_id: 'd-inactive',
        department_code: 'OLD_WARD',
        is_active: false,
        total_beds: 100,
        available_beds: 100,
      }),
    ];

    const summary = summarizeHospitalCapacity(rows, NOW_MS);
    expect(summary.reporting.duplicateCount).toBe(1);
    expect(summary.reporting.excludedInactiveCount).toBe(1);
    expect(summary.reporting.reportingDepartments).toBe(2);
    expect(summary.reporting.staleDepartments).toBe(1);
    expect(summary.totals.totalCapacity).toBe(77);
    expect(summary.totals.availableCapacity).toBe(17);
    expect(summary.totals.occupiedCapacity).toBe(60);
    expect(summary.totals.utilizationPercentage).toBe(78);

    const insights = buildCapacityInsights(summary);
    expect(insights.highestUtilization?.departmentCode).toBe('EMERGENCY');
    expect(insights.greatestAvailable?.departmentCode).toBe('EMERGENCY_ED');
    expect(insights.elevatedPressureCount).toBe(1);
  });

  it('returns null totals cleanly when hospital has no valid departments', () => {
    const summary = summarizeHospitalCapacity([], NOW_MS);
    expect(summary.totals.totalCapacity).toBeNull();
    expect(summary.totals.utilizationPercentage).toBeNull();
    expect(summary.reporting.reportingDepartments).toBe(0);
  });
});
