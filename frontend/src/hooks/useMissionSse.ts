import { useEffect, useRef, useState } from 'react';
import { clientEnv } from '../config/env';
import { useOptionalAuth } from '../context/AuthContext';
import { appendWorkspaceQueryParam } from '../utils/active-workspace-scope';
import {
  subscribeMissionSse,
  type SseConnectionState,
  type SseMissionEvent,
} from './missionSseManager';

export type { SseConnectionState, SseMissionEvent };

function resolveSseUrl(missionId: string): string {
  const path = `/missions/${encodeURIComponent(missionId)}/stream`;
  const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
  const base = !configuredBase ? `/api/v1${path}` : `${clientEnv.apiBaseUrl}${path}`;
  return appendWorkspaceQueryParam(base);
}

/**
 * Authenticated SSE subscriber scoped to the current user session.
 * Delegates connection pooling, bounded retry backoff, offline detection,
 * and immediate auth-boundary cleanup to `missionSseManager`.
 */
export function useMissionSse(
  missionId: string | null,
  onEvent: (event: SseMissionEvent) => void
): { state: SseConnectionState; lastEventAt: string | null } {
  const auth = useOptionalAuth();
  const hasAuthProvider = auth !== null;
  const userId = auth?.user?.id ?? null;

  const [state, setState] = useState<SseConnectionState>('POLLING FALLBACK');
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    setLastEventAt(null);

    // If inside AuthProvider without an authenticated user, never open a stream.
    if (!missionId || (hasAuthProvider && !userId) || typeof EventSource === 'undefined') {
      setState(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'CONNECTION UNAVAILABLE'
          : 'POLLING FALLBACK'
      );
      return;
    }

    const effectiveUserId = userId ?? '__anonymous_hook__';
    let active = true;

    const unsubscribe = subscribeMissionSse(
      {
        userId: effectiveUserId,
        missionId,
        url: resolveSseUrl(missionId),
      },
      {
        onEvent: (event) => {
          if (!active) return;
          onEventRef.current(event);
        },
        onStateChange: (nextState) => {
          if (!active) return;
          setState(nextState);
        },
        onEventTimestamp: (occurredAt) => {
          if (!active) return;
          setLastEventAt(occurredAt);
        },
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [hasAuthProvider, userId, missionId]);

  return { state, lastEventAt };
}
