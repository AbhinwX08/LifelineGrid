export type OfflineSyncState =
  | 'PENDING'
  | 'SYNCING'
  | 'SYNCED'
  | 'RETRYABLE_FAILURE'
  | 'PERMANENT_FAILURE'
  | 'CONFLICT'
  | 'EXPIRED'
  | 'CANCELLED';

export interface OfflineDraftRecord {
  localDraftId: string;
  userScope: string;
  organizationId: string | null;
  operationType: string;
  idempotencyKey: string;
  /** NEVER holds a generated fake server mission ID before server acceptance! */
  serverMissionId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  retryCount: number;
  syncState: OfflineSyncState;
}

const STORAGE_PREFIX = 'lg:offline-drafts:v1:';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DRAFTS_PER_USER = 20;

const FORBIDDEN_KEYS = ['password', 'token', 'accessToken', 'refreshToken', 'jwt', 'secret', 'csrf'];

function keyForScope(userScope: string): string {
  const safeScope = userScope.trim() || 'anonymous';
  return `${STORAGE_PREFIX}${safeScope}`;
}

function stripSensitiveFields(payload: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    const lower = k.toLowerCase();
    if (FORBIDDEN_KEYS.some((bad) => lower.includes(bad.toLowerCase()))) {
      continue;
    }
    clean[k] = v;
  }
  return clean;
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadDraftsForUser(
  userScope: string,
  nowMs: number = Date.now(),
  storage: Storage | null = getStorage()
): OfflineDraftRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(keyForScope(userScope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const live: OfflineDraftRecord[] = [];
    for (const item of parsed as OfflineDraftRecord[]) {
      if (!item || typeof item.localDraftId !== 'string') continue;
      if (item.userScope !== userScope) continue;
      if (new Date(item.expiresAt).getTime() <= nowMs) continue;
      live.push(item);
    }
    if (live.length !== parsed.length) {
      storage.setItem(keyForScope(userScope), JSON.stringify(live));
    }
    return live;
  } catch {
    return [];
  }
}

export function saveDraftForUser(
  userScope: string,
  input: {
    localDraftId?: string;
    organizationId?: string | null;
    operationType: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    ttlMs?: number;
    syncState?: OfflineSyncState;
  },
  nowMs: number = Date.now(),
  storage: Storage | null = getStorage()
): { saved: boolean; draft: OfflineDraftRecord | null; error?: string } {
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + (input.ttlMs ?? DEFAULT_TTL_MS)).toISOString();
  const existing = loadDraftsForUser(userScope, nowMs, storage);
  const draftId = input.localDraftId ?? `draft-${crypto.randomUUID()}`;
  const prev = existing.find((d) => d.localDraftId === draftId);

  const record: OfflineDraftRecord = {
    localDraftId: draftId,
    userScope,
    organizationId: input.organizationId ?? null,
    operationType: input.operationType,
    idempotencyKey: input.idempotencyKey,
    serverMissionId: prev?.serverMissionId ?? null,
    payload: stripSensitiveFields(input.payload),
    createdAt: prev?.createdAt ?? nowIso,
    updatedAt: nowIso,
    expiresAt,
    retryCount: prev?.retryCount ?? 0,
    syncState: input.syncState ?? 'PENDING',
  };

  if (!storage) {
    return { saved: false, draft: record, error: 'Browser storage unavailable.' };
  }

  try {
    const updated = [record, ...existing.filter((d) => d.localDraftId !== draftId)].slice(
      0,
      MAX_DRAFTS_PER_USER
    );
    storage.setItem(keyForScope(userScope), JSON.stringify(updated));
    return { saved: true, draft: record };
  } catch {
    return { saved: false, draft: record, error: 'Local storage quota exceeded or blocked.' };
  }
}

export function removeDraftForUser(
  userScope: string,
  localDraftId: string,
  storage: Storage | null = getStorage()
): void {
  if (!storage) return;
  try {
    const remaining = loadDraftsForUser(userScope, Date.now(), storage).filter(
      (d) => d.localDraftId !== localDraftId
    );
    storage.setItem(keyForScope(userScope), JSON.stringify(remaining));
  } catch {
    // Ignore storage cleanup errors safely
  }
}

/**
 * Called on logout / account switch to prevent exposing one user's drafts on a shared device.
 */
export function clearDraftsForUser(
  userScope: string,
  storage: Storage | null = getStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(keyForScope(userScope));
  } catch {
    // Ignore storage errors safely
  }
}
