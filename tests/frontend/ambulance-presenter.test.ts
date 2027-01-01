import { describe, expect, it } from 'vitest';
import {
  buildAmbulanceSignals,
  buildCoverageImpactLabel,
  formatReadableEta,
  humanizeGateCode,
  summarizeGateCounts,
} from '../../frontend/src/components/allocation/ambulancePresenter';
import type { RecommendationCandidateItem } from '../../frontend/src/services/allocation.service';

function makeCandidate(overrides: Partial<RecommendationCandidateItem> = {}): RecommendationCandidateItem {
  return {
    candidateId: 'c-1',
    ambulanceId: 'a-1',
    vehicleCode: 'AMB-TEST-1',
    operatorName: 'Metro EMS [DEMO]',
    ambulanceTypeCode: 'ALS',
    homeZoneId: 'z-1',
    homeZoneCode: 'ZONE-URBAN-CENTRAL',
    isCrossDistrict: false,
    isEligible: true,
    rankPosition: 1,
    compositeScore: 91.2,
    distanceMeters: 1200,
    etaSeconds: 140,
    etaMinSeconds: 120,
    etaMaxSeconds: 180,
    etaSource: 'SIMULATED_HAVERSINE_FALLBACK',
    isSimulatedEta: true,
    distanceBasis: 'STRAIGHT_LINE_SIMULATED',
    routeConfidence: 'MEDIUM',
    readinessFreshnessState: 'VERIFIED_CURRENT',
    capabilityMatchStatus: 'EXACT_MATCH',
    coverageImpactLevel: 'NORMAL',
    remainingEligibleAfter: 4,
    minReserveUnits: 2,
    reserveBreached: false,
    exclusionCodes: [],
    exclusionReason: null,
    recommendationExplanation: 'All checks passed.',
    failedGateCodes: [],
    gates: [
      { gateCode: 'AUTHORIZED_OPERATOR', passed: true, observedValue: 'YES', expectedValue: 'YES', detail: 'Active' },
      { gateCode: 'CREW_DUTY_READY', passed: true, observedValue: 'ON_DUTY', expectedValue: 'ON_DUTY', detail: 'Current' },
      { gateCode: 'EVIDENCE_FRESHNESS', passed: true, observedValue: 'CURRENT', expectedValue: 'CURRENT', detail: 'Verified' },
      { gateCode: 'OPERATIONAL_STATE_AVAILABLE', passed: true, observedValue: 'AVAILABLE', expectedValue: 'AVAILABLE', detail: 'Ready' },
      { gateCode: 'REQUIRED_EQUIPMENT', passed: true, observedValue: 'OK', expectedValue: 'OK', detail: 'Operational' },
      { gateCode: 'SERVICE_AREA_MATCH', passed: true, observedValue: 'MATCH', expectedValue: 'MATCH', detail: 'Matched' },
      { gateCode: 'SERVICE_CAPABILITY_MATCH', passed: true, observedValue: 'MATCH', expectedValue: 'MATCH', detail: 'Matched' },
      { gateCode: 'VEHICLE_CATEGORY_MATCH', passed: true, observedValue: 'ALS', expectedValue: 'ALS', detail: 'Matched' },
    ],
    ...overrides,
  };
}

describe('ambulancePresenter', () => {
  it('humanizes all 8 mandatory gate codes into plain language', () => {
    expect(humanizeGateCode('AUTHORIZED_OPERATOR')).toBe('Authorized operator');
    expect(humanizeGateCode('CREW_DUTY_READY')).toBe('Crew duty readiness');
    expect(humanizeGateCode('EVIDENCE_FRESHNESS')).toBe('Evidence freshness');
    expect(humanizeGateCode('OPERATIONAL_STATE_AVAILABLE')).toBe('Vehicle availability');
    expect(humanizeGateCode('REQUIRED_EQUIPMENT')).toBe('Required equipment');
    expect(humanizeGateCode('SERVICE_AREA_MATCH')).toBe('Service area match');
    expect(humanizeGateCode('SERVICE_CAPABILITY_MATCH')).toBe('Service capability');
    expect(humanizeGateCode('VEHICLE_CATEGORY_MATCH')).toBe('Vehicle category');
  });

  it('produces clean happy-path signals with 8/8 checks passed and simulated ETA', () => {
    const c = makeCandidate();
    expect(summarizeGateCounts(c).label).toBe('8/8 checks passed');
    expect(formatReadableEta(c).label).toBe('2–3 min (simulated)');
    const signals = buildAmbulanceSignals(c);
    expect(signals.find((s) => s.key === 'eligibility')?.label).toBe('Eligible');
    expect(signals.find((s) => s.key === 'crew')?.label).toBe('Crew ready');
    expect(signals.find((s) => s.key === 'evidence')?.label).toBe('Evidence verified');
    expect(signals.find((s) => s.key === 'coverage')?.label).toBe('Coverage OK');
    expect(buildCoverageImpactLabel(c)).toContain('4 left after dispatch (min 2)');
  });

  it('highlights coverage warning and missing GPS clearly without hiding warnings', () => {
    const c = makeCandidate({
      reserveBreached: true,
      remainingEligibleAfter: 1,
      minReserveUnits: 2,
      etaMinSeconds: null,
      etaMaxSeconds: null,
      etaSource: 'UNAVAILABLE',
    });
    const signals = buildAmbulanceSignals(c);
    expect(signals.find((s) => s.key === 'coverage')?.label).toBe('Coverage warning');
    expect(signals.find((s) => s.key === 'coverage')?.tone).toBe('warn');
    expect(formatReadableEta(c).label).toBe('ETA unavailable');
    expect(formatReadableEta(c).sourceLabel).toContain('GPS unavailable');
    expect(buildCoverageImpactLabel(c)).toContain('BELOW RESERVE');
  });

  it('marks blocked/suspended candidates honestly with failed gate counts', () => {
    const c = makeCandidate({
      isEligible: false,
      readinessFreshnessState: 'SUSPENDED',
      exclusionCodes: ['RESOURCE_SUSPENDED', 'CREW_READINESS_STALE'],
      gates: [
        { gateCode: 'AUTHORIZED_OPERATOR', passed: true, observedValue: null, expectedValue: null, detail: 'OK' },
        { gateCode: 'RESOURCE_SUSPENDED', passed: false, observedValue: null, expectedValue: null, detail: 'Unit suspended pending review.' },
      ],
    });
    expect(summarizeGateCounts(c).label).toBe('1/2 checks passed');
    const signals = buildAmbulanceSignals(c);
    expect(signals.find((s) => s.key === 'eligibility')?.label).toBe('Blocked');
    expect(signals.find((s) => s.key === 'evidence')?.label).toBe('Suspended');
  });
});
