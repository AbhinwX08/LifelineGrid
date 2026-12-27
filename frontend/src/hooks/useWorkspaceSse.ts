import { useEffect, useRef, useState } from 'react';
import { clientEnv } from '../config/env';
import { useOptionalAuth } from '../context/AuthContext';
import {
  subscribeWorkspaceSse,
  type WorkspaceDomainEvent,
  type WorkspaceSseState,
} from './workspaceSseManager';

export type { WorkspaceDomainEvent, WorkspaceSseState };

function resolveWorkspaceEventsUrl(): string {
  const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!configuredBase) {
    return '/api/v1/events/stream';
  }
  return `${clientEnv.apiBaseUrl}/events/stream`;
}

/**
 * Subscribes the current browser tab to the single multiplexed role- and tenant-scoped
 * workspace SSE stream (`GET /api/v1/events/stream`).
 */
export function useWorkspaceSse(
  onEvent: (event: WorkspaceDomainEvent) => void,
  options?: {
    onResyncRequired?: (latestSequenceId: string) => void;
    eventTypes?: ReadonlyArray<string>;
  }
): { state: WorkspaceSseState } {
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;

  const [state, setState] = useState<WorkspaceSseState>('POLLING FALLBACK');
  const onEventRef = useRef(onEvent);
  const onResyncRef = useRef(options?.onResyncRequired);
  const filterRef = useRef<Set<string> | null>(
    options?.eventTypes ? new Set(options.eventTypes) : null
  );
  onEventRef.current = onEvent;
  onResyncRef.current = options?.onResyncRequired;
  filterRef.current = options?.eventTypes ? new Set(options.eventTypes) : null;

  useEffect(() => {
    if (!userId || typeof EventSource === 'undefined') {
      setState(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'CONNECTION UNAVAILABLE'
          : 'POLLING FALLBACK'
      );
      return;
    }

    let active = true;
    const unsubscribe = subscribeWorkspaceSse(
      { userId, baseUrl: resolveWorkspaceEventsUrl() },
      {
        onEvent: (event) => {
          if (!active) return;
          const allow = filterRef.current;
          if (allow && !allow.has(event.eventType)) return;
          onEventRef.current(event);
        },
        onResyncRequired: (seq) => {
          if (!active) return;
          onResyncRef.current?.(seq);
        },
        onStateChange: (next) => {
          if (!active) return;
          setState(next);
        },
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  return { state };
}
