export type TrustnetState =
  | 'VERIFIED_CURRENT'
  | 'REPORTED'
  | 'STALE'
  | 'UNKNOWN'
  | 'SUSPENDED_OUT_OF_SERVICE';

export interface EvidenceFreshnessInput {
  storedState: TrustnetState;
  verifiedAt: string | Date | null;
  expiresAt: string | Date | null;
  maxVerifiedAgeMinutes: number;
  staleAfterMinutes: number;
  hardBlockIfExpired: boolean;
}

export interface EvidenceFreshnessResult {
  effectiveState: TrustnetState;
  isCurrent: boolean;
  blocksEligibility: boolean;
  ageMinutes: number | null;
  reason: string;
}

/**
 * Evaluates TRUSTNET evidence freshness dynamically against its policy and reference clock.
 * Never silently treats expired evidence as VERIFIED_CURRENT.
 */
export function evaluateEvidenceFreshness(
  input: EvidenceFreshnessInput,
  referenceNow: Date = new Date()
): EvidenceFreshnessResult {
  if (input.storedState === 'SUSPENDED_OUT_OF_SERVICE') {
    return {
      effectiveState: 'SUSPENDED_OUT_OF_SERVICE',
      isCurrent: false,
      blocksEligibility: true,
      ageMinutes: null,
      reason: 'Resource is suspended or out of service.',
    };
  }

  if (input.storedState === 'UNKNOWN' || !input.verifiedAt) {
    return {
      effectiveState: 'UNKNOWN',
      isCurrent: false,
      blocksEligibility: input.hardBlockIfExpired,
      ageMinutes: null,
      reason: 'No verified timestamp is present for this evidence.',
    };
  }

  const verifiedMs = new Date(input.verifiedAt).getTime();
  const expiresMs = input.expiresAt ? new Date(input.expiresAt).getTime() : null;
  const ageMinutes = Math.max(0, Math.round((referenceNow.getTime() - verifiedMs) / 60_000));

  if (expiresMs !== null && referenceNow.getTime() > expiresMs) {
    return {
      effectiveState: 'STALE',
      isCurrent: false,
      blocksEligibility: input.hardBlockIfExpired,
      ageMinutes,
      reason: `Evidence expired at ${new Date(expiresMs).toISOString()} (${ageMinutes}m old).`,
    };
  }

  if (ageMinutes > input.maxVerifiedAgeMinutes) {
    return {
      effectiveState: 'STALE',
      isCurrent: false,
      blocksEligibility: input.hardBlockIfExpired,
      ageMinutes,
      reason: `Evidence age (${ageMinutes}m) exceeds policy max_verified_age_minutes (${input.maxVerifiedAgeMinutes}m).`,
    };
  }

  if (input.storedState === 'REPORTED') {
    return {
      effectiveState: 'REPORTED',
      isCurrent: false,
      blocksEligibility: input.hardBlockIfExpired,
      ageMinutes,
      reason: 'Assertion is self-reported and has not been independently verified.',
    };
  }

  return {
    effectiveState: 'VERIFIED_CURRENT',
    isCurrent: true,
    blocksEligibility: false,
    ageMinutes,
    reason: `Verified within policy freshness window (${ageMinutes}m / ${input.maxVerifiedAgeMinutes}m).`,
  };
}
