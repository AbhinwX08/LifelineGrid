import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchReadiness } from '../services/health.service';
import type { ReadinessData } from '../types/api';

export type ApiConnectivityState = 'checking' | 'connected' | 'degraded' | 'unavailable';

export interface ApiConnectivitySnapshot {
  state: ApiConnectivityState;
  label: string;
  detail: string;
  announcement: string;
  lastCheckedAt: string | null;
  readiness: ReadinessData | null;
  recheck: () => void;
}

const CONNECTED_POLL_MS = 30_000;
const RETRY_POLL_MS = 8_000;

export function classifyReadiness(data: ReadinessData | null): {
  state: ApiConnectivityState;
  label: string;
  detail: string;
} {
  if (!data || typeof data !== 'object' || !data.database) {
    return {
      state: 'unavailable',
      label: 'API Unavailable',
      detail: 'Health endpoint returned an unexpected response.',
    };
  }
  if (data.status === 'ready' || data.database.status === 'connected') {
    if (data.status === 'degraded') {
      return {
        state: 'degraded',
        label: 'API Degraded',
        detail: `Database: ${data.database.status}. Optional unconfigured adapters are excluded from failures.`,
      };
    }
    return {
      state: 'connected',
      label: 'API Connected',
      detail: `Backend reachable (${data.status}, database ${data.database.status}).`,
    };
  }
  if (data.database.status === 'not_configured') {
    return {
      state: 'degraded',
      label: 'API Limited',
      detail: 'API server is reachable, but no database is configured.',
    };
  }
  return {
    state: 'degraded',
    label: 'API Degraded',
    detail: data.database.message || 'Backend reachable, database unavailable.',
  };
}

/**
 * Authoritative public API connectivity hook backed by the existing
 * `GET /api/v1/health/ready` endpoint.
 *
 * Guarantees:
 * - Never shows "API Connected" before a real health check succeeds.
 * - Reports "API Unavailable" honestly on network errors, timeouts, or 5xx responses.
 * - Re-checks automatically on visibility return, browser online/offline transitions,
 *   and bounded polling intervals (30s healthy, 8s unavailable) without spamming.
 */
export function useApiConnectivity(): ApiConnectivitySnapshot {
  const [state, setState] = useState<ApiConnectivityState>('checking');
  const [label, setLabel] = useState<string>('Checking API…');
  const [detail, setDetail] = useState<string>('Verifying backend API connectivity.');
  const [announcement, setAnnouncement] = useState<string>('');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);

  const prevStateRef = useRef<ApiConnectivityState>('checking');
  const activeAbortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  const runCheck = useCallback(async () => {
    if (unmountedRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      prevStateRef.current = 'unavailable';
      setState('unavailable');
      setLabel('API Unavailable');
      setDetail('Browser is offline.');
      setAnnouncement('API connection unavailable because browser is offline.');
      setReadiness(null);
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const data = await fetchReadiness(controller.signal);
      if (controller.signal.aborted || unmountedRef.current) return;
      const next = classifyReadiness(data);
      const prev = prevStateRef.current;
      prevStateRef.current = next.state;
      setState(next.state);
      setLabel(next.label);
      setDetail(next.detail);
      setReadiness(data);
      setLastCheckedAt(new Date().toISOString());
      if (prev === 'unavailable' && next.state === 'connected') {
        setAnnouncement('API connection restored.');
      } else if (prev !== next.state) {
        setAnnouncement(next.label);
      }
    } catch {
      if (controller.signal.aborted || unmountedRef.current) return;
      const prev = prevStateRef.current;
      prevStateRef.current = 'unavailable';
      setState('unavailable');
      setLabel('API Unavailable');
      setDetail('Unable to reach /api/v1/health/ready. Retrying automatically.');
      setReadiness(null);
      setLastCheckedAt(new Date().toISOString());
      if (prev !== 'unavailable') {
        setAnnouncement('API connection unavailable.');
      }
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    void runCheck();

    const scheduleNext = () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      const delay = prevStateRef.current === 'connected' ? CONNECTED_POLL_MS : RETRY_POLL_MS;
      timerRef.current = setTimeout(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          void runCheck().finally(scheduleNext);
        } else {
          scheduleNext();
        }
      }, delay);
    };
    scheduleNext();

    const onOnline = () => void runCheck();
    const onOffline = () => {
      prevStateRef.current = 'unavailable';
      setState('unavailable');
      setLabel('API Unavailable');
      setDetail('Browser is offline.');
      setAnnouncement('API connection unavailable because browser is offline.');
      setReadiness(null);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      unmountedRef.current = true;
      activeAbortRef.current?.abort();
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [runCheck]);

  return {
    state,
    label,
    detail,
    announcement,
    lastCheckedAt,
    readiness,
    recheck: () => {
      void runCheck();
    },
  };
}
