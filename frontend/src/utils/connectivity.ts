export type ConnectivityState =
  | 'ONLINE'
  | 'DEGRADED'
  | 'OFFLINE'
  | 'RECONNECTING'
  | 'SYNC_PENDING'
  | 'SYNC_FAILED';

export interface ConnectivitySnapshot {
  state: ConnectivityState;
  lastSuccessfulSyncAt: string | null;
  pendingCount: number;
  failedCount: number;
  consecutiveFailures: number;
}

/**
 * Computes connectivity state from real request outcomes (never navigator.onLine alone!).
 */
export function deriveConnectivityState(input: {
  browserOnline: boolean;
  reconnecting?: boolean;
  consecutiveFailures: number;
  pendingCount: number;
  failedCount: number;
}): ConnectivityState {
  if (!input.browserOnline) return 'OFFLINE';
  if (input.reconnecting) return 'RECONNECTING';
  if (input.failedCount > 0) return 'SYNC_FAILED';
  if (input.consecutiveFailures >= 3) return 'OFFLINE';
  if (input.consecutiveFailures >= 1) return 'DEGRADED';
  if (input.pendingCount > 0) return 'SYNC_PENDING';
  return 'ONLINE';
}

/**
 * Bounded exponential backoff with jitter for safe retryable sync operations.
 */
export function computeBackoffDelayMs(
  retryCount: number,
  options?: { baseMs?: number; maxMs?: number; jitterRatio?: number; random?: () => number }
): number {
  const baseMs = options?.baseMs ?? 1_000;
  const maxMs = options?.maxMs ?? 30_000;
  const jitterRatio = options?.jitterRatio ?? 0.2;
  const rand = options?.random ?? Math.random;

  const raw = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, retryCount)));
  const jitter = (rand() * 2 - 1) * jitterRatio * raw;
  return Math.max(250, Math.round(raw + jitter));
}

export function classifyOperationOfflineSafety(
  operationType: string
): 'SAFE_LOCAL' | 'QUEUEABLE_IDEMPOTENT' | 'ONLINE_AUTHORITATIVE_ONLY' {
  switch (operationType) {
    case 'DRAFT_EMERGENCY':
    case 'CLINICAL_SUMMARY_DRAFT':
    case 'LOCAL_NOTE':
      return 'SAFE_LOCAL';
    case 'PHONE_ASSISTED_INTAKE_DRAFT':
    case 'EMERGENCY_INTAKE_SUBMIT':
    case 'LOCATION_UPDATE':
    case 'OPERATIONAL_NOTE':
      return 'QUEUEABLE_IDEMPOTENT';
    case 'ACCEPT_REFERRAL':
    case 'RESERVE_BED':
    case 'RELEASE_BED':
    case 'ASSIGN_AMBULANCE':
    case 'ADMIT_PATIENT':
    case 'CHANGE_MISSION_STATE':
    default:
      return 'ONLINE_AUTHORITATIVE_ONLY';
  }
}
