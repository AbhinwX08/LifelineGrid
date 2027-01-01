/**
 * Centralized, ref-counted, auth-boundary-aware EventSource manager for the
 * single multiplexed workspace SSE stream (`GET /api/v1/events/stream`).
 *
 * Guarantees:
 * - At most one EventSource per userId per browser tab across concurrent mounts.
 * - Tracks last monotonic sequenceId (`id:` frame) for `Last-Event-ID` catch-up on reconnect.
 * - Signals `onResyncRequired` when the server replay window is exceeded.
 * - Synchronous cleanup on auth boundaries via `closeAllWorkspaceSseStreams()`.
 */

import { apiPost } from '../services/http-client';

export type WorkspaceSseState =
  | 'LIVE CONNECTION'
  | 'RECONNECTING'
  | 'POLLING FALLBACK'
  | 'CONNECTION UNAVAILABLE';

export type BrowserEventAckStatus = 'PROCESSED' | 'FAILED' | 'RETRY_REQUIRED';
export type BrowserEventAckFailureCategory =
  | 'HANDLER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_PAYLOAD'
  | 'UNKNOWN';

export interface BrowserEventAckPayload {
  eventId: string;
  consumerId: string;
  status: BrowserEventAckStatus;
  failureCategory?: BrowserEventAckFailureCategory | null;
  workspaceType?: 'PATIENT' | 'DISPATCHER' | 'AMBULANCE' | 'HOSPITAL' | 'CLINICIAN' | 'ADMIN';
}

export interface WorkspaceDomainEvent {
  sequenceId: string;
  eventId: string;
  tenantId: string;
  eventType: string;
  channelScope: 'TENANT' | 'ROLE' | 'ORG' | 'USER' | 'MISSION';
  visibilityScope: 'PUBLIC_STATUS' | 'PATIENT_VISIBLE' | 'CARE_TEAM' | 'INTERNAL';
  careMissionId: string | null;
  targetRole: string | null;
  targetOrgId: string | null;
  targetUserId: string | null;
  payload: Record<string, unknown>;
  isSimulated: boolean;
  occurredAt: string;
}

export interface WorkspaceEventSourceLike {
  onopen: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
  addEventListener: (type: string, listener: (ev: MessageEvent<string>) => void) => void;
  close: () => void;
}

export interface WorkspaceSseRuntime {
  createEventSource: (url: string) => WorkspaceEventSourceLike;
  isOnline: () => boolean;
  onAcknowledge?: (payload: BrowserEventAckPayload) => Promise<void> | void;
  addWindowListener?: (type: 'online' | 'offline', listener: () => void) => void;
  removeWindowListener?: (type: 'online' | 'offline', listener: () => void) => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export interface WorkspaceSseHandlers {
  onEvent: (event: WorkspaceDomainEvent) => void;
  onResyncRequired?: (latestSequenceId: string) => void;
  onStateChange?: (state: WorkspaceSseState) => void;
}

interface ManagedWorkspaceStream {
  key: string;
  baseUrl: string;
  userId: string;
  consumerId: string;
  workspaceType?: BrowserEventAckPayload['workspaceType'];
  generation: number;
  closed: boolean;
  source: WorkspaceEventSourceLike | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  ackRetryTimers: Set<ReturnType<typeof setTimeout>>;
  attempts: number;
  lastSequenceId: string | null;
  state: WorkspaceSseState;
  seenEventIds: Set<string>;
  ackedEventIds: Set<string>;
  pendingAckCount: number;
  subscribers: Set<WorkspaceSseHandlers>;
  handleOffline: () => void;
  handleOnline: () => void;
  runtime: WorkspaceSseRuntime;
}

const MAX_SEEN_IDS = 1000;
const MAX_RETRY_ATTEMPTS = 6;
const MAX_PENDING_ACKS = 50;
const MAX_ACK_RETRIES = 3;
const MAX_PERSISTED_ACKS = 20;
const PERSISTED_ACKS_STORAGE_KEY = 'lifeline:pending_browser_acks:v1';

const ALLOWED_ACK_STATUSES = new Set<BrowserEventAckStatus>([
  'PROCESSED',
  'FAILED',
  'RETRY_REQUIRED',
]);
const ALLOWED_ACK_CATEGORIES = new Set<BrowserEventAckFailureCategory>([
  'HANDLER_ERROR',
  'NETWORK_ERROR',
  'TIMEOUT',
  'INVALID_PAYLOAD',
  'UNKNOWN',
]);
const ALLOWED_ACK_WORKSPACES = new Set<NonNullable<BrowserEventAckPayload['workspaceType']>>([
  'PATIENT',
  'DISPATCHER',
  'AMBULANCE',
  'HOSPITAL',
  'CLINICIAN',
  'ADMIN',
]);

/**
 * Strict allow-list projection so zero clinical payloads, PII, tokens, or secrets
 * can ever be persisted into sessionStorage for C3 reload recovery.
 */
function sanitizePersistedAck(raw: unknown): BrowserEventAckPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r['eventId'] !== 'string' || !r['eventId'] || r['eventId'].length > 80) return null;
  if (typeof r['consumerId'] !== 'string' || !r['consumerId'] || r['consumerId'].length > 96) {
    return null;
  }
  const status = r['status'] as BrowserEventAckStatus;
  if (!ALLOWED_ACK_STATUSES.has(status)) return null;
  const cat = r['failureCategory'];
  const failureCategory =
    typeof cat === 'string' && ALLOWED_ACK_CATEGORIES.has(cat as BrowserEventAckFailureCategory)
      ? (cat as BrowserEventAckFailureCategory)
      : undefined;
  const ws = r['workspaceType'];
  const workspaceType =
    typeof ws === 'string' &&
    ALLOWED_ACK_WORKSPACES.has(ws as NonNullable<BrowserEventAckPayload['workspaceType']>)
      ? (ws as NonNullable<BrowserEventAckPayload['workspaceType']>)
      : undefined;
  return {
    eventId: r['eventId'],
    consumerId: r['consumerId'],
    status,
    ...(failureCategory ? { failureCategory } : {}),
    ...(workspaceType ? { workspaceType } : {}),
  };
}

function getSafeSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Storage disabled / restricted context
  }
  return null;
}

function readPersistedPendingAcks(storage: Storage | null = getSafeSessionStorage()): BrowserEventAckPayload[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PERSISTED_ACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: BrowserEventAckPayload[] = [];
    for (const item of parsed) {
      const sanitized = sanitizePersistedAck(item);
      if (sanitized) clean.push(sanitized);
      if (clean.length >= MAX_PERSISTED_ACKS) break;
    }
    return clean;
  } catch {
    return [];
  }
}

function writePersistedPendingAcks(
  items: BrowserEventAckPayload[],
  storage: Storage | null = getSafeSessionStorage()
): void {
  if (!storage) return;
  try {
    if (items.length === 0) {
      storage.removeItem(PERSISTED_ACKS_STORAGE_KEY);
      return;
    }
    storage.setItem(
      PERSISTED_ACKS_STORAGE_KEY,
      JSON.stringify(items.slice(-MAX_PERSISTED_ACKS))
    );
  } catch {
    // Quota or restricted context — degrade gracefully
  }
}

function persistPendingAck(
  payload: BrowserEventAckPayload,
  storage: Storage | null = getSafeSessionStorage()
): void {
  const sanitized = sanitizePersistedAck(payload);
  if (!sanitized) return;
  const current = readPersistedPendingAcks(storage).filter(
    (entry) => !(entry.eventId === sanitized.eventId && entry.consumerId === sanitized.consumerId)
  );
  current.push(sanitized);
  writePersistedPendingAcks(current, storage);
}

function removePersistedAck(
  eventId: string,
  consumerId: string,
  storage: Storage | null = getSafeSessionStorage()
): void {
  const current = readPersistedPendingAcks(storage);
  if (current.length === 0) return;
  const next = current.filter(
    (entry) => !(entry.eventId === eventId && entry.consumerId === consumerId)
  );
  if (next.length !== current.length) {
    writePersistedPendingAcks(next, storage);
  }
}

export function clearPersistedPendingBrowserAcks(
  storage: Storage | null = getSafeSessionStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(PERSISTED_ACKS_STORAGE_KEY);
  } catch {
    // Ignore storage errors on auth teardown
  }
}

function isPermanentAckError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 429 && status !== 401;
}

function createTabConsumerId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `tab-${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback below
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function dispatchBrowserAck(
  stream: ManagedWorkspaceStream,
  payload: BrowserEventAckPayload,
  attempt = 1
): void {
  if (stream.closed || stream.generation !== authGeneration) return;
  if (payload.status === 'PROCESSED' && stream.ackedEventIds.has(payload.eventId)) return;
  const sender = stream.runtime.onAcknowledge;
  if (!sender) return;
  if (attempt === 1 && stream.pendingAckCount >= MAX_PENDING_ACKS) return;

  if (attempt === 1) {
    stream.pendingAckCount += 1;
    // Bounded, non-PII sessionStorage buffer so transient reload/crash does not drop ACKs.
    persistPendingAck(payload);
  }

  Promise.resolve()
    .then(() => sender(payload))
    .then(() => {
      removePersistedAck(payload.eventId, payload.consumerId);
      if (attempt === 1 || stream.pendingAckCount > 0) {
        stream.pendingAckCount = Math.max(0, stream.pendingAckCount - 1);
      }
      if (payload.status === 'PROCESSED' && !stream.closed && stream.generation === authGeneration) {
        if (stream.ackedEventIds.size >= MAX_SEEN_IDS) {
          const oldest = stream.ackedEventIds.values().next().value;
          if (oldest !== undefined) stream.ackedEventIds.delete(oldest);
        }
        stream.ackedEventIds.add(payload.eventId);
      }
    })
    .catch((err) => {
      if (isPermanentAckError(err)) {
        removePersistedAck(payload.eventId, payload.consumerId);
        stream.pendingAckCount = Math.max(0, stream.pendingAckCount - 1);
        return;
      }
      if (stream.closed || stream.generation !== authGeneration || attempt >= MAX_ACK_RETRIES) {
        stream.pendingAckCount = Math.max(0, stream.pendingAckCount - 1);
        return;
      }
      const delayMs = Math.min(500 * 2 ** (attempt - 1), 4000);
      const timer = (stream.runtime.setTimer ?? setTimeout)(() => {
        stream.ackRetryTimers.delete(timer);
        dispatchBrowserAck(stream, payload, attempt + 1);
      }, delayMs);
      stream.ackRetryTimers.add(timer);
    });
}

function flushPersistedPendingAcks(stream: ManagedWorkspaceStream): void {
  if (stream.closed || stream.generation !== authGeneration) return;
  if (!stream.runtime.onAcknowledge || !stream.runtime.isOnline()) return;
  const pending = readPersistedPendingAcks();
  if (pending.length === 0) return;
  for (const item of pending) {
    dispatchBrowserAck(stream, item, 1);
  }
}

let authGeneration = 0;
const activeStreams = new Map<string, ManagedWorkspaceStream>();
const pendingCursorsByUser = new Map<string, string>();

/**
 * Seeds the commit-safe MVCC replay cursor obtained atomically alongside a REST
 * workspace snapshot so the subsequent SSE connection/reconnect never skips events
 * committed between the snapshot query and stream open.
 */
export function seedWorkspaceCursor(userId: string, safeCursor: string): boolean {
  if (!userId || !/^\d+$/.test(safeCursor)) return false;
  const active = activeStreams.get(userId);
  if (active && !active.closed && active.generation === authGeneration) {
    if (
      !active.lastSequenceId ||
      BigInt(safeCursor) > BigInt(active.lastSequenceId)
    ) {
      active.lastSequenceId = safeCursor;
    }
    return true;
  }
  const existing = pendingCursorsByUser.get(userId);
  if (!existing || BigInt(safeCursor) > BigInt(existing)) {
    pendingCursorsByUser.set(userId, safeCursor);
  }
  return true;
}

export function getWorkspaceCursor(userId: string): string | null {
  const active = activeStreams.get(userId);
  if (active && !active.closed && active.generation === authGeneration) {
    return active.lastSequenceId;
  }
  return pendingCursorsByUser.get(userId) ?? null;
}

function defaultRuntime(): WorkspaceSseRuntime {
  return {
    createEventSource: (url) =>
      new EventSource(url, { withCredentials: true }) as unknown as WorkspaceEventSourceLike,
    isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
    onAcknowledge: async (payload) => {
      await apiPost('/events/acks', payload);
    },
    addWindowListener: (type, listener) => {
      if (typeof window !== 'undefined') window.addEventListener(type, listener);
    },
    removeWindowListener: (type, listener) => {
      if (typeof window !== 'undefined') window.removeEventListener(type, listener);
    },
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (handle) => clearTimeout(handle),
  };
}

function setState(stream: ManagedWorkspaceStream, next: WorkspaceSseState): void {
  if (stream.closed || stream.generation !== authGeneration) return;
  stream.state = next;
  for (const sub of stream.subscribers) {
    sub.onStateChange?.(next);
  }
}

function closeSocket(stream: ManagedWorkspaceStream): void {
  if (stream.source) {
    try {
      stream.source.onopen = null;
      stream.source.onerror = null;
      stream.source.close();
    } catch {
      // Ignore already-closed EventSource
    }
    stream.source = null;
  }
}

function clearRetry(stream: ManagedWorkspaceStream): void {
  if (stream.retryTimer !== null) {
    (stream.runtime.clearTimer ?? clearTimeout)(stream.retryTimer);
    stream.retryTimer = null;
  }
}

function buildStreamUrl(baseUrl: string, lastSequenceId: string | null): string {
  if (!lastSequenceId || lastSequenceId === '0') return baseUrl;
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}lastEventId=${encodeURIComponent(lastSequenceId)}`;
}

function connectStream(stream: ManagedWorkspaceStream): void {
  if (stream.closed || stream.generation !== authGeneration) return;
  if (!stream.runtime.isOnline()) {
    setState(stream, 'CONNECTION UNAVAILABLE');
    return;
  }

  closeSocket(stream);
  const url = buildStreamUrl(stream.baseUrl, stream.lastSequenceId);
  const source = stream.runtime.createEventSource(url);
  stream.source = source;

  source.onopen = () => {
    if (stream.closed || stream.generation !== authGeneration) {
      try {
        source.close();
      } catch {
        // Ignore
      }
      return;
    }
    stream.attempts = 0;
    setState(stream, 'LIVE CONNECTION');
    flushPersistedPendingAcks(stream);
  };

  source.addEventListener('connected', (ev: MessageEvent<string>) => {
    if (stream.closed || stream.generation !== authGeneration) return;
    try {
      const parsed = JSON.parse(ev.data) as { cursor?: string };
      if (parsed.cursor && !stream.lastSequenceId && /^\d+$/.test(parsed.cursor)) {
        stream.lastSequenceId = parsed.cursor;
      }
    } catch {
      // Ignore malformed control frame
    }
    setState(stream, 'LIVE CONNECTION');
  });

  source.addEventListener('resync_required', (ev: MessageEvent<string>) => {
    if (stream.closed || stream.generation !== authGeneration) return;
    let latestSequenceId = '0';
    try {
      const parsed = JSON.parse(ev.data) as { latestSequenceId?: string };
      if (parsed.latestSequenceId && /^\d+$/.test(parsed.latestSequenceId)) {
        latestSequenceId = parsed.latestSequenceId;
        stream.lastSequenceId = latestSequenceId;
      }
    } catch {
      // Ignore malformed control frame
    }
    for (const sub of stream.subscribers) {
      sub.onResyncRequired?.(latestSequenceId);
    }
  });

  source.addEventListener('replay_cursor', (ev: MessageEvent<string>) => {
    if (stream.closed || stream.generation !== authGeneration) return;
    try {
      const parsed = JSON.parse(ev.data) as { safeCursor?: string };
      if (parsed.safeCursor && /^\d+$/.test(parsed.safeCursor)) {
        if (
          !stream.lastSequenceId ||
          BigInt(parsed.safeCursor) > BigInt(stream.lastSequenceId)
        ) {
          stream.lastSequenceId = parsed.safeCursor;
        }
      }
    } catch {
      // Ignore malformed control frame
    }
  });

  source.addEventListener('domain_event', (ev: MessageEvent<string>) => {
    if (stream.closed || stream.generation !== authGeneration) return;
    let parsed: WorkspaceDomainEvent;
    try {
      parsed = JSON.parse(ev.data) as WorkspaceDomainEvent;
    } catch {
      return;
    }
    if (!parsed || !parsed.eventId) return;
    if (stream.seenEventIds.has(parsed.eventId)) return;
    // Prefer the server's commit-safe MVCC watermark (`id:` frame / ev.lastEventId)
    // so client cursor never skips past an earlier open PostgreSQL transaction.
    const candidateCursor =
      ev.lastEventId && /^\d+$/.test(ev.lastEventId) && ev.lastEventId !== '0'
        ? ev.lastEventId
        : parsed.sequenceId && /^\d+$/.test(parsed.sequenceId) && parsed.sequenceId !== '0'
          ? parsed.sequenceId
          : null;

    // Dispatch subscribers first; advance the cursor strictly AFTER all handlers
    // complete without throwing so a failed UI apply can replay safely on reconnect.
    let allSucceeded = true;
    for (const sub of stream.subscribers) {
      try {
        sub.onEvent(parsed);
      } catch {
        allSucceeded = false;
      }
    }

    if (allSucceeded) {
      if (stream.seenEventIds.size >= MAX_SEEN_IDS) {
        const oldest = stream.seenEventIds.values().next().value;
        if (oldest !== undefined) stream.seenEventIds.delete(oldest);
      }
      stream.seenEventIds.add(parsed.eventId);

      if (candidateCursor) {
        if (
          !stream.lastSequenceId ||
          BigInt(candidateCursor) > BigInt(stream.lastSequenceId)
        ) {
          stream.lastSequenceId = candidateCursor;
        }
      }

      // C3: Acknowledge strictly AFTER all active subscribers finished without throwing.
      dispatchBrowserAck(stream, {
        eventId: parsed.eventId,
        consumerId: stream.consumerId,
        status: 'PROCESSED',
        workspaceType: stream.workspaceType,
      });
    } else {
      // C3: Subscriber failed — record failure honestly without advancing cursor or marking processed.
      dispatchBrowserAck(stream, {
        eventId: parsed.eventId,
        consumerId: stream.consumerId,
        status: 'FAILED',
        failureCategory: 'HANDLER_ERROR',
        workspaceType: stream.workspaceType,
      });
    }
  });

  source.onerror = () => {
    if (stream.closed || stream.generation !== authGeneration) return;
    closeSocket(stream);
    if (!stream.runtime.isOnline()) {
      setState(stream, 'CONNECTION UNAVAILABLE');
      return;
    }
    stream.attempts += 1;
    if (stream.attempts > MAX_RETRY_ATTEMPTS) {
      setState(stream, 'POLLING FALLBACK');
      return;
    }
    setState(stream, 'RECONNECTING');
    const delayMs = Math.min(1000 * 2 ** (stream.attempts - 1), 16_000);
    clearRetry(stream);
    stream.retryTimer = (stream.runtime.setTimer ?? setTimeout)(() => {
      stream.retryTimer = null;
      connectStream(stream);
    }, delayMs);
  };
}

function teardownStream(stream: ManagedWorkspaceStream): void {
  if (stream.closed) return;
  stream.closed = true;
  clearRetry(stream);
  for (const timer of Array.from(stream.ackRetryTimers)) {
    (stream.runtime.clearTimer ?? clearTimeout)(timer);
  }
  stream.ackRetryTimers.clear();
  closeSocket(stream);
  stream.seenEventIds.clear();
  stream.ackedEventIds.clear();
  stream.subscribers.clear();
  stream.runtime.removeWindowListener?.('offline', stream.handleOffline);
  stream.runtime.removeWindowListener?.('online', stream.handleOnline);
  if (activeStreams.get(stream.key) === stream) {
    activeStreams.delete(stream.key);
  }
}

export function subscribeWorkspaceSse(
  params: {
    userId: string;
    baseUrl: string;
    workspaceType?: BrowserEventAckPayload['workspaceType'];
    consumerId?: string;
  },
  handlers: WorkspaceSseHandlers,
  runtime: WorkspaceSseRuntime = defaultRuntime()
): () => void {
  const key = params.userId;
  let stream = activeStreams.get(key);

  if (!stream || stream.closed || stream.generation !== authGeneration) {
    const seededCursor = pendingCursorsByUser.get(key) ?? null;
    pendingCursorsByUser.delete(key);
    const created: ManagedWorkspaceStream = {
      key,
      baseUrl: params.baseUrl,
      userId: params.userId,
      consumerId: params.consumerId ?? createTabConsumerId(),
      workspaceType: params.workspaceType,
      generation: authGeneration,
      closed: false,
      source: null,
      retryTimer: null,
      ackRetryTimers: new Set(),
      attempts: 0,
      lastSequenceId: seededCursor,
      state: runtime.isOnline() ? 'RECONNECTING' : 'CONNECTION UNAVAILABLE',
      seenEventIds: new Set(),
      ackedEventIds: new Set(),
      pendingAckCount: 0,
      subscribers: new Set(),
      handleOffline: () => {
        clearRetry(created);
        closeSocket(created);
        setState(created, 'CONNECTION UNAVAILABLE');
      },
      handleOnline: () => {
        created.attempts = 0;
        connectStream(created);
      },
      runtime,
    };
    stream = created;
    activeStreams.set(key, created);
    runtime.addWindowListener?.('offline', created.handleOffline);
    runtime.addWindowListener?.('online', created.handleOnline);
    created.subscribers.add(handlers);
    connectStream(created);
  } else {
    stream.subscribers.add(handlers);
    handlers.onStateChange?.(stream.state);
  }

  const bound = stream;
  return () => {
    bound.subscribers.delete(handlers);
    if (bound.subscribers.size === 0) {
      teardownStream(bound);
    }
  };
}

export function closeAllWorkspaceSseStreams(): void {
  authGeneration += 1;
  for (const stream of Array.from(activeStreams.values())) {
    teardownStream(stream);
  }
  activeStreams.clear();
  pendingCursorsByUser.clear();
  clearPersistedPendingBrowserAcks();
}

export function getActiveWorkspaceSseStreamCount(): number {
  return activeStreams.size;
}
