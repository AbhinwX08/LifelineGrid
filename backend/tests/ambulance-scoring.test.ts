import { describe, expect, it } from 'vitest';
import {
  calculateAmbulanceScore,
  classifyPerformanceScore,
  SCORING_WEIGHTS,
  type RawScoringMetrics,
} from '../src/modules/fleet/ambulance-scoring.service.js';

function makeBase(overrides: Partial<RawScoringMetrics> = {}): RawScoringMetrics {
  return {
    ambulanceId: 'amb-test-1',
    tenantId: 'tenant-1',
    vehicleCode: 'AMB-TEST-1',
    category: 'ALS',
    categoryDisplayName: 'Advanced Life Support',
    operatorName: 'Metro EMS [DEMO]',
    zoneName: 'Urban Central District',
    operationalStatus: 'AVAILABLE',
    trustnetStatus: 'VERIFIED_CURRENT',
    checkinStatus: 'RENEWED',
    isCheckinExpired: false,
    hasBlockingMaintenance: false,
    isDemo: true,
    lastVerifiedAt: new Date().toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    equipTotal: 3,
    equipOperational: 3,
    equipMandatoryTotal: 2,
    equipMandatoryOk: 2,
    equipExpiredCount: 0,
    maintTotal: 2,
    maintBlocking: 0,
    maintCompleted: 2,
    maintLatestAt: new Date().toISOString(),
    assignTotal: 5,
    assignAckCount: 5,
    assignCompletedCount: 5,
    assignDeclinedCount: 0,
    assignLatestAt: new Date().toISOString(),
    handoverTotal: 5,
    handoverCompleted: 5,
    crewCount: 1,
    crewCheckinAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Ambulance Performance Score & Ranking System', () => {
  it('sums all 8 weighted scoring criteria exactly to 100 points', () => {
    const sum = Object.values(SCORING_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBe(100);
    const full = calculateAmbulanceScore(makeBase());
    expect(full.overallScore).toBe(100);
    expect(full.performanceCategory).toBe('EXCELLENT');
    expect(full.vehicleScore).toBe(100);
    expect(full.crewScore).toBe(100);
    expect(full.dataCompletenessPct).toBe(100);
  });

  it('fairly applies neutral conservative baselines for brand-new units with zero historical missions', () => {
    const newUnit = calculateAmbulanceScore(
      makeBase({
        assignTotal: 0,
        assignAckCount: 0,
        assignCompletedCount: 0,
        handoverTotal: 0,
        handoverCompleted: 0,
      })
    );
    const resp = newUnit.criteria.find((c) => c.key === 'response_reliability')!;
    const wf = newUnit.criteria.find((c) => c.key === 'workflow_reliability')!;
    expect(resp.status).toBe('NEW_UNIT_NEUTRAL');
    expect(resp.earnedPoints).toBe(6);
    expect(wf.status).toBe('NEW_UNIT_NEUTRAL');
    expect(wf.earnedPoints).toBe(6);
    expect(newUnit.hasSufficientHistory).toBe(false);
    expect(newUnit.overallScore).toBe(92);
    expect(newUnit.dataCompletenessPct).toBe(75);
  });

  it('honestly marks missing equipment and maintenance as UNKNOWN without fabricating data', () => {
    const missing = calculateAmbulanceScore(
      makeBase({
        equipTotal: 0,
        equipOperational: 0,
        maintTotal: 0,
        maintCompleted: 0,
      })
    );
    const eq = missing.criteria.find((c) => c.key === 'equipment_capability')!;
    const mt = missing.criteria.find((c) => c.key === 'maintenance_compliance')!;
    expect(eq.status).toBe('UNKNOWN');
    expect(eq.missingInfoNote).toContain('Unknown / Not Verified');
    expect(mt.status).toBe('UNKNOWN');
    expect(mt.missingInfoNote).toContain('Unknown / Not Verified');
    expect(missing.dataCompletenessPct).toBe(75);
  });

  it('strictly separates vehicleScore from crewScore when only crew readiness fails', () => {
    const crewExpired = calculateAmbulanceScore(
      makeBase({ isCheckinExpired: true, checkinStatus: 'EXPIRED' })
    );
    expect(crewExpired.vehicleScore).toBe(100);
    expect(crewExpired.crewScore).toBeLessThan(60);
  });

  it('scores suspended/out-of-service units low and changes sourceFingerprint when state changes', () => {
    const healthy = calculateAmbulanceScore(makeBase());
    const suspended = calculateAmbulanceScore(
      makeBase({
        operationalStatus: 'OUT_OF_SERVICE',
        trustnetStatus: 'SUSPENDED',
        hasBlockingMaintenance: true,
        equipOperational: 0,
      })
    );
    expect(suspended.performanceCategory).toBe('NEEDS_REVIEW');
    expect(suspended.vehicleScore).toBe(0);
    expect(suspended.overallScore).toBe(45);
    expect(suspended.sourceFingerprint).not.toBe(healthy.sourceFingerprint);
  });

  it('classifies score thresholds deterministically', () => {
    expect(classifyPerformanceScore(90).label).toBe('Excellent');
    expect(classifyPerformanceScore(75).label).toBe('Good');
    expect(classifyPerformanceScore(55).label).toBe('Average');
    expect(classifyPerformanceScore(35).label).toBe('Needs Review');
  });
});
