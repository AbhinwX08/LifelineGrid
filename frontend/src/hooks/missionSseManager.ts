/**
 * Centralized, ref-counted, auth-boundary-aware EventSource manager for Care Mission SSE streams.
 *
 * Guarantees:
 * - At most one active EventSource per (userId, missionId) pair across concurrent mounts.
 * - Unmounting a single subscriber never terminates sibling subscribers on the same mission.
 * - Auth boundaries (logout, login/account switch, workspace switch, session expiry) call
 *   `closeAllMissionSseStreams()` synchronously to close active sockets, cancel pending retry
 *   timers, drop stale callbacks, and clear per-stream deduplication caches immediately.
 * - Preserves bounded retry backoff, offline detection, and honest polling fallback state.
 */

export type SseConnectionState =
  | 'LIVE CONNECTION'
  | 'RECONNECTING'
  | 'POLLING FALLBACK'
  | 'CONNECTION UNAVAILABLE';

export interface SseMissionEvent {
  tenantId: string;
  missionId: string;
  eventId: string;
  eventType: string;
  visibilityScope: string;
  occurredAt: string;
}

export interface EventSourceLike {
  onopen: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
  addEventListener: (type: string, listener: (ev: MessageEvent<string>) => void) => void;
  close: () => void;
}

export interface MissionSseRuntime {
  createEventSource: (url: string) => EventSourceLike;
  isOnline: () => boolean;
  addWindowListener?: (type: 'online' | 'offline', listener: () => void) => void;
  removeWindowListener?: (type: 'online' | 'offline', listener: () => void) => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export interface MissionSseSubscriptionHandlers {
  onEvent: (event: SseMissionEvent) => void;
  onStateChange: (state: SseConnectionState) => void;
  onEventTimestamp: (occurredAt: string) => void;
}

interface ManagedStream {
  key: string;
  url: string;
  userId: string;
  generation: number;
  closed: boolean;
  source: EventSourceLike | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  attempts: number;
  state: SseConnectionState;
  seenIds: Set<string>;
  subscribers: Set<MissionSseSubscriptionHandlers>;
  handleOffline: () => void;
  handleOnline: () => void;
  runtime: MissionSseRuntime;
}

const MAX_SEEN_IDS = 500;
const MAX_RETRY_ATTEMPTS = 5;

let authGeneration = 0;
const activeStreams = new Map<string, ManagedStream>();

function defaultRuntime(): MissionSseRuntime {
  return {
    createEventSource: (url) =>
      new EventSource(url, { withCredentials: true }) as unknown as EventSourceLike,
    isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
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

function makeStreamKey(userId: string, missionId: string): string {
  return `${userId}::${missionId}`;
}

function emitState(stream: ManagedStream, nextState: SseConnectionState): void {
  if (stream.closed || stream.generation !== authGeneration) return;
  stream.state = nextState;
  for (const sub of stream.subscribers) {
    sub.onStateChange(nextState);
  }
}

function rememberEventId(stream: ManagedStream, eventId: string): void {
  if (stream.seenIds.size >= MAX_SEEN_IDS) {
    const oldest = stream.seenIds.values().next().value;
    if (oldest) stream.seenIds.delete(oldest);
  }
  stream.seenIds.add(eventId);
}

function clearStreamTimer(stream: ManagedStream): void {
  if (stream.retryTimer !== null) {
    const clearFn = stream.runtime.clearTimer ?? clearTimeout;
    clearFn(stream.retryTimer);
    stream.retryTimer = null;
  }
}

function teardownStream(stream: ManagedStream): void {
  if (stream.closed) return;
  stream.closed = true;
  clearStreamTimer(stream);
  stream.runtime.removeWindowListener?.('offline', stream.handleOffline);
  stream.runtime.removeWindowListener?.('online', stream.handleOnline);
  const src = stream.source;
  stream.source = null;
  if (src) {
    src.onopen = null;
    src.onerror = null;
    src.close();
  }
  stream.seenIds.clear();
  stream.subscribers.clear();
  if (activeStreams.get(stream.key) === stream) {
    activeStreams.delete(stream.key);
  }
}

function connectStream(stream: ManagedStream): void {
  if (stream.closed || stream.generation !== authGeneration) return;
  clearStreamTimer(stream);

  if (!stream.runtime.isOnline()) {
    emitState(stream, 'CONNECTION UNAVAILABLE');
    return;
  }

  emitState(stream, 'RECONNECTING');

  const source = stream.runtime.createEventSource(stream.url);
  stream.source = source;

  source.onopen = () => {
    if (stream.closed || stream.generation !== authGeneration || stream.source !== source) {
      return;
    }
    stream.attempts = 0;
    emitState(stream, 'LIVE CONNECTION');
  };

  source.addEventListener('mission_event', (evt) => {
    if (stream.closed || stream.generation !== authGeneration || stream.source !== source) {
      return;
    }
    try {
      const parsed = JSON.parse(evt.data) as SseMissionEvent;
      if (!parsed.eventId || stream.seenIds.has(parsed.eventId)) return;
      rememberEventId(stream, parsed.eventId);
      const occurredAt = parsed.occurredAt || new Date().toISOString();
      for (const sub of stream.subscribers) {
        sub.onEventTimestamp(occurredAt);
        sub.onEvent(parsed);
      }
    } catch {
      // Ignore malformed event payloads safely
    }
  });

  source.onerror = () => {
    if (stream.closed || stream.generation !== authGeneration || stream.source !== source) {
      return;
    }
    source.onopen = null;
    source.onerror = null;
    source.close();
    stream.source = null;

    if (!stream.runtime.isOnline()) {
      emitState(stream, 'CONNECTION UNAVAILABLE');
      return;
    }

    stream.attempts += 1;
    if (stream.attempts >= MAX_RETRY_ATTEMPTS) {
      emitState(stream, 'POLLING FALLBACK');
      return;
    }

    emitState(stream, 'RECONNECTING');
    const delayMs = Math.min(2000 * 2 ** (stream.attempts - 1), 16_000);
    const setFn = stream.runtime.setTimer ?? setTimeout;
    stream.retryTimer = setFn(() => {
      stream.retryTimer = null;
      connectStream(stream);
    }, delayMs);
  };
}

/**
 * Subscribe to a mission SSE stream scoped to `userId`. Returns an unsubscribe function
 * that only closes the underlying EventSource once the last subscriber detaches.
 */
export function subscribeMissionSse(
  params: {
    userId: string;
    missionId: string;
    url: string;
    runtime?: MissionSseRuntime;
  },
  handlers: MissionSseSubscriptionHandlers
): () => void {
  const key = makeStreamKey(params.userId, params.missionId);
  let stream = activeStreams.get(key);

  if (!stream || stream.closed || stream.generation !== authGeneration) {
    const runtime = params.runtime ?? defaultRuntime();
    const created: ManagedStream = {
      key,
      url: params.url,
      userId: params.userId,
      generation: authGeneration,
      closed: false,
      source: null,
      retryTimer: null,
      attempts: 0,
      state: runtime.isOnline() ? 'RECONNECTING' : 'CONNECTION UNAVAILABLE',
      seenIds: new Set(),
      subscribers: new Set([handlers]),
      runtime,
      handleOffline: () => {
        if (created.closed || created.generation !== authGeneration) return;
        clearStreamTimer(created);
        const src = created.source;
        created.source = null;
        if (src) {
          src.onopen = null;
          src.onerror = null;
          src.close();
        }
        emitState(created, 'CONNECTION UNAVAILABLE');
      },
      handleOnline: () => {
        if (created.closed || created.generation !== authGeneration) return;
        created.attempts = 0;
        connectStream(created);
      },
    };
    activeStreams.set(key, created);
    runtime.addWindowListener?.('offline', created.handleOffline);
    runtime.addWindowListener?.('online', created.handleOnline);
    connectStream(created);
    stream = created;
  } else {
    stream.subscribers.add(handlers);
    handlers.onStateChange(stream.state);
  }

  const boundStream = stream;
  return () => {
    boundStream.subscribers.delete(handlers);
    if (boundStream.subscribers.size === 0) {
      teardownStream(boundStream);
    }
  };
}

/**
 * Immediately closes all active mission SSE connections, cancels pending retry timers,
 * and increments the auth generation so no stale callback or reconnect can run after
 * logout, account switch, workspace switch, or session expiration.
 */
export function closeAllMissionSseStreams(): void {
  authGeneration += 1;
  const snapshot = Array.from(activeStreams.values());
  activeStreams.clear();
  for (const stream of snapshot) {
    teardownStream(stream);
  }
}

/**
 * Diagnostics helper primarily for deterministic lifecycle testing.
 */
export function getActiveMissionSseCount(): number {
  return activeStreams.size;
}
