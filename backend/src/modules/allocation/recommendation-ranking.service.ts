import {
  RANKING_WEIGHTS,
  type EvaluatedCandidate,
  type MissionRequirements,
} from './allocation.types.js';

function scoreTravelFeasibility(etaSeconds: number | null): number {
  if (etaSeconds === null) {
    // Transparent neutral-low score when GPS coordinates are unavailable; never invent ETA.
    return 35;
  }
  const minutes = etaSeconds / 60;
  if (minutes <= 5) return 100;
  if (minutes >= 45) return 10;
  return Number((100 - ((minutes - 5) / 40) * 90).toFixed(2));
}

function scoreCapabilityMatch(status: EvaluatedCandidate['capabilityMatch']['status']): number {
  if (status === 'COMPLETE') return 100;
  if (status === 'UNKNOWN') return 40;
  return 0;
}

function scoreReadinessFreshness(item: EvaluatedCandidate, nowMs: number): number {
  if (item.trustnetState !== 'VERIFIED_CURRENT') return 0;
  const expiryMs = item.candidate.passport_expiry
    ? new Date(item.candidate.passport_expiry).getTime()
    : null;
  if (expiryMs === null) return 85;
  const remainingMinutes = Math.max(0, (expiryMs - nowMs) / 60_000);
  if (remainingMinutes >= 60) return 100;
  if (remainingMinutes >= 30) return 90;
  return 80;
}

function scoreCoverageSafety(item: EvaluatedCandidate): number {
  const { eligibleAfter, minReserveUnits, reserveBreached } = item.coverageImpact;
  if (reserveBreached) return eligibleAfter === 0 ? 15 : 30;
  const margin = eligibleAfter - minReserveUnits;
  if (margin >= 2) return 100;
  if (margin === 1) return 85;
  return 65; // at exact minimum
}

export interface RankedRecommendationResult {
  ranked: EvaluatedCandidate[];
  eligibleCount: number;
  excludedCount: number;
  hasNoEligibleResource: boolean;
  escalationRequired: boolean;
  explanationSummary: string;
}

/**
 * Deterministic, explainable ranking strictly AFTER mandatory eligibility filtering.
 * Ineligible candidates ALWAYS receive rankPosition = null and compositeScore = null.
 * Does NOT dispatch — produces transparent advisory recommendations for dispatcher review.
 */
export function rankEvaluatedCandidates(
  candidates: EvaluatedCandidate[],
  requirements: MissionRequirements,
  now: Date = new Date()
): RankedRecommendationResult {
  const nowMs = now.getTime();
  const eligible: EvaluatedCandidate[] = [];
  const excluded: EvaluatedCandidate[] = [];

  for (const item of candidates) {
    if (item.isEligible) {
      const travelScore = scoreTravelFeasibility(item.travel.etaSeconds);
      const capScore = scoreCapabilityMatch(item.capabilityMatch.status);
      const freshScore = scoreReadinessFreshness(item, nowMs);
      const covScore = scoreCoverageSafety(item);

      const composite = Number(
        (
          travelScore * RANKING_WEIGHTS.travelFeasibility +
          capScore * RANKING_WEIGHTS.capabilityMatch +
          freshScore * RANKING_WEIGHTS.readinessFreshness +
          covScore * RANKING_WEIGHTS.coverageSafety
        ).toFixed(4)
      );

      eligible.push({
        ...item,
        compositeScore: composite,
      });
    } else {
      excluded.push({
        ...item,
        rankPosition: null,
        compositeScore: null,
        recommendationExplanation: null,
      });
    }
  }

  // Deterministic ordering with explicit tie-breakers
  eligible.sort((a, b) => {
    const scoreDiff = (b.compositeScore ?? 0) - (a.compositeScore ?? 0);
    if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;

    const etaA = a.travel.etaSeconds ?? Number.POSITIVE_INFINITY;
    const etaB = b.travel.etaSeconds ?? Number.POSITIVE_INFINITY;
    if (etaA !== etaB) return etaA - etaB;

    const distA = a.travel.distanceMeters ?? Number.POSITIVE_INFINITY;
    const distB = b.travel.distanceMeters ?? Number.POSITIVE_INFINITY;
    if (distA !== distB) return distA - distB;

    return a.candidate.vehicle_code.localeCompare(b.candidate.vehicle_code);
  });

  const rankedEligible = eligible.map((item, idx) => {
    const rank = idx + 1;
    const crossDistrictNote = item.isCrossDistrict
      ? ` Cross-district support from ${item.candidate.zone_name}.`
      : '';
    const coverageNote = item.coverageImpact.reserveBreached
      ? ` Coverage Guard WARNING: ${item.coverageImpact.warningMessage}`
      : ` Home district reserve OK (${item.coverageImpact.eligibleBefore} -> ${item.coverageImpact.eligibleAfter}, min ${item.coverageImpact.minReserveUnits}).`;

    const explanation = `Rank #${rank}: passed all 8 mandatory gates with VERIFIED_CURRENT evidence; ETA ${item.travel.etaRangeLabel}.${crossDistrictNote}${coverageNote}`;

    return {
      ...item,
      rankPosition: rank,
      recommendationExplanation: explanation,
    };
  });

  const hasNoEligibleResource = rankedEligible.length === 0;
  let explanationSummary: string;
  if (hasNoEligibleResource) {
    explanationSummary = `NO VERIFIED ELIGIBLE RESOURCE FOUND for ${requirements.missionCode} (${requirements.requiredVehicleCategory}). All ${excluded.length} evaluated ambulance(s) failed one or more mandatory eligibility gates; dispatcher escalation required.`;
  } else {
    const top = rankedEligible[0]!;
    explanationSummary = `${rankedEligible.length} eligible and ${excluded.length} excluded ambulance(s) evaluated for ${requirements.missionCode}. Top eligible option: ${top.candidate.vehicle_code} (${top.travel.etaRangeLabel}${top.coverageImpact.reserveBreached ? ', Coverage Guard reserve breach warning' : ''}). Human dispatcher authorization required before assignment.`;
  }

  return {
    ranked: [...rankedEligible, ...excluded],
    eligibleCount: rankedEligible.length,
    excludedCount: excluded.length,
    hasNoEligibleResource,
    escalationRequired: hasNoEligibleResource,
    explanationSummary,
  };
}
