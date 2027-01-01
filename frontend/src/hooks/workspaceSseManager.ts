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

export type WorkspaceSseState =
  | 'LIVE CONNECTION'
  | 'RECONNECTING'
  | 'POLLING FALLBACK'
  | 'CONNECTION UNAVAILABLE';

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
  generation: number;
  closed: boolean;
  source: WorkspaceEventSourceLike | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  attempts: number;
  lastSequenceId: string | null;
  state: WorkspaceSseState;
  seenEventIds: Set<string>;
  subscribers: Set<WorkspaceSseHandlers>;
  handleOffline: () => void;
  handleOnline: () => void;
  runtime: WorkspaceSseRuntime;
}

const MAX_SEEN_IDS = 1000;
const MAX_RETRY_ATTEMPTS = 6;

let authGeneration = 0;
const activeStreams = new Map<string, ManagedWorkspaceStream>();

function defaultRuntime(): WorkspaceSseRuntime {
  return {
    createEventSource: (url) =>
      new EventSource(url, { withCredentials: true }) as unknown as WorkspaceEventSourceLike,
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
    if (stream.seenEventIds.size >= MAX_SEEN_IDS) {
      const oldest = stream.seenEventIds.values().next().value;
      if (oldest !== undefined) stream.seenEventIds.delete(oldest);
    }
    stream.seenEventIds.add(parsed.eventId);

    // Prefer the server's commit-safe MVCC watermark (`id:` frame / ev.lastEventId)
    // so client cursor never skips past an earlier open PostgreSQL transaction.
    const candidateCursor =
      ev.lastEventId && /^\d+$/.test(ev.lastEventId) && ev.lastEventId !== '0'
        ? ev.lastEventId
        : parsed.sequenceId && /^\d+$/.test(parsed.sequenceId) && parsed.sequenceId !== '0'
          ? parsed.sequenceId
          : null;
    if (candidateCursor) {
      if (
        !stream.lastSequenceId ||
        BigInt(candidateCursor) > BigInt(stream.lastSequenceId)
      ) {
        stream.lastSequenceId = candidateCursor;
      }
    }

    for (const sub of stream.subscribers) {
      sub.onEvent(parsed);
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
  closeSocket(stream);
  stream.seenEventIds.clear();
  stream.subscribers.clear();
  stream.runtime.removeWindowListener?.('offline', stream.handleOffline);
  stream.runtime.removeWindowListener?.('online', stream.handleOnline);
  if (activeStreams.get(stream.key) === stream) {
    activeStreams.delete(stream.key);
  }
}

export function subscribeWorkspaceSse(
  params: { userId: string; baseUrl: string },
  handlers: WorkspaceSseHandlers,
  runtime: WorkspaceSseRuntime = defaultRuntime()
): () => void {
  const key = params.userId;
  let stream = activeStreams.get(key);

  if (!stream || stream.closed || stream.generation !== authGeneration) {
    const created: ManagedWorkspaceStream = {
      key,
      baseUrl: params.baseUrl,
      userId: params.userId,
      generation: authGeneration,
      closed: false,
      source: null,
      retryTimer: null,
      attempts: 0,
      lastSequenceId: null,
      state: runtime.isOnline() ? 'RECONNECTING' : 'CONNECTION UNAVAILABLE',
      seenEventIds: new Set(),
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
}

export function getActiveWorkspaceSseStreamCount(): number {
  return activeStreams.size;
}
