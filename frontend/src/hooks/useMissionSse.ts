import { useEffect, useRef, useState } from 'react';
import { clientEnv } from '../config/env';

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

function resolveSseUrl(missionId: string): string {
  const path = `/missions/${encodeURIComponent(missionId)}/stream`;
  if (import.meta.env.DEV && !import.meta.env.VITE_API_BASE_URL) {
    return `/api/v1${path}`;
  }
  return `${clientEnv.apiBaseUrl}${path}`;
}

const MAX_SEEN_IDS = 500;

/**
 * Authenticated SSE subscriber with bounded backoff, bounded deduplication set,
 * offline detection (CONNECTION UNAVAILABLE), strict cleanup, and honest status.
 */
export function useMissionSse(
  missionId: string | null,
  onEvent: (event: SseMissionEvent) => void
): { state: SseConnectionState; lastEventAt: string | null } {
  const [state, setState] = useState<SseConnectionState>('POLLING FALLBACK');
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!missionId || typeof EventSource === 'undefined') {
      setState(typeof navigator !== 'undefined' && !navigator.onLine ? 'CONNECTION UNAVAILABLE' : 'POLLING FALLBACK');
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const maxAttempts = 5;

    function rememberEventId(eventId: string) {
      if (seenIdsRef.current.size >= MAX_SEEN_IDS) {
        const oldest = seenIdsRef.current.values().next().value;
        if (oldest) seenIdsRef.current.delete(oldest);
      }
      seenIdsRef.current.add(eventId);
    }

    function connect() {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setState('CONNECTION UNAVAILABLE');
        return;
      }
      setState('RECONNECTING');

      source = new EventSource(resolveSseUrl(missionId!), { withCredentials: true });

      source.onopen = () => {
        if (cancelled) return;
        attempts = 0;
        setState('LIVE CONNECTION');
      };

      source.addEventListener('mission_event', (evt) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse((evt as MessageEvent<string>).data) as SseMissionEvent;
          if (!parsed.eventId || seenIdsRef.current.has(parsed.eventId)) return;
          rememberEventId(parsed.eventId);
          setLastEventAt(parsed.occurredAt || new Date().toISOString());
          onEventRef.current(parsed);
        } catch {
          // Ignore malformed event payloads safely
        }
      });

      source.onerror = () => {
        if (cancelled) return;
        source?.close();
        source = null;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setState('CONNECTION UNAVAILABLE');
          return;
        }
        attempts += 1;
        if (attempts >= maxAttempts) {
          setState('POLLING FALLBACK');
          return;
        }
        setState('RECONNECTING');
        const delayMs = Math.min(2000 * 2 ** (attempts - 1), 16_000);
        retryTimer = setTimeout(connect, delayMs);
      };
    }

    const handleOffline = () => {
      if (cancelled) return;
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
      source = null;
      setState('CONNECTION UNAVAILABLE');
    };

    const handleOnline = () => {
      if (cancelled) return;
      attempts = 0;
      connect();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
    };
  }, [missionId]);

  return { state, lastEventAt };
}
