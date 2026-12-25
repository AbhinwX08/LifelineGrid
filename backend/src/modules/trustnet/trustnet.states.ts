/**
 * Canonical dual-layer state model for Lifeline Grid TRUSTNET (Prompt 06A P0-2).
 *
 * Distinguishes:
 *   A. TRUSTNET Truth States (trustnet_passports.verification_status)
 *        VERIFIED_CURRENT | REPORTED | STALE | UNKNOWN | SUSPENDED
 *   B. Operational Readiness States (resource_evidence, resource_state_history, ambulances.readiness_state)
 *        VERIFIED_CURRENT | REPORTED | STALE | UNKNOWN | SUSPENDED_OUT_OF_SERVICE
 *
 * Both layers remain intentionally distinct so operational out-of-service restrictions
 * preserve their schema semantics without drifting away from canonical TRUSTNET truth states.
 */

export const TRUSTNET_TRUTH_STATES = [
  'VERIFIED_CURRENT',
  'REPORTED',
  'STALE',
  'UNKNOWN',
  'SUSPENDED',
] as const;

export type TrustnetTruthState = (typeof TRUSTNET_TRUTH_STATES)[number];

export const OPERATIONAL_READINESS_STATES = [
  'VERIFIED_CURRENT',
  'REPORTED',
  'STALE',
  'UNKNOWN',
  'SUSPENDED_OUT_OF_SERVICE',
] as const;

export type OperationalReadinessState = (typeof OPERATIONAL_READINESS_STATES)[number];

export function toOperationalReadinessState(
  truthState: TrustnetTruthState
): OperationalReadinessState {
  if (truthState === 'SUSPENDED') {
    return 'SUSPENDED_OUT_OF_SERVICE';
  }
  return truthState;
}

export function toTrustnetTruthState(
  operationalState: OperationalReadinessState | string | null | undefined
): TrustnetTruthState {
  switch (operationalState) {
    case 'VERIFIED_CURRENT':
      return 'VERIFIED_CURRENT';
    case 'REPORTED':
      return 'REPORTED';
    case 'STALE':
      return 'STALE';
    case 'SUSPENDED':
    case 'SUSPENDED_OUT_OF_SERVICE':
      return 'SUSPENDED';
    case 'UNKNOWN':
    default:
      return 'UNKNOWN';
  }
}

export function isSuspendedState(state: string | null | undefined): boolean {
  return state === 'SUSPENDED' || state === 'SUSPENDED_OUT_OF_SERVICE';
}

export function blocksEligibilityByTruthState(state: TrustnetTruthState): boolean {
  return state !== 'VERIFIED_CURRENT';
}
