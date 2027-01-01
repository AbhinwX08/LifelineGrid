import type { WorkspaceType } from '../types/auth';

/**
 * Determines which operational workspace scope owns the current browser tab URL.
 * Used exclusively to select the matching server-signed HttpOnly cookie slot via
 * `X-Lifeline-Workspace` / `?ws=` so multiple dashboard tabs in one browser profile
 * never overwrite each other's session or trigger false Access Denied errors.
 *
 * Security note: This value is NEVER trusted for authorization by the backend; it
 * only picks which HttpOnly JWT cookie to verify against PostgreSQL.
 */
export function detectRouteWorkspace(pathname?: string): WorkspaceType | null {
  const raw =
    pathname ??
    (typeof window !== 'undefined' && window.location ? window.location.pathname : '');
  const normalized = (raw.replace(/\/+$/, '') || '/').toLowerCase();

  if (normalized === '/patient' || normalized.startsWith('/patient/')) return 'PATIENT';
  if (normalized === '/intake' && readCookieValue('lg_csrf_PATIENT')) return 'PATIENT';
  if (normalized === '/dispatcher' || normalized.startsWith('/dispatcher/')) return 'DISPATCHER';
  if (
    normalized === '/ambulance' ||
    normalized.startsWith('/ambulance/') ||
    normalized.startsWith('/relay/ambulance/')
  ) {
    return 'AMBULANCE';
  }
  if (normalized === '/hospital' || normalized.startsWith('/hospital/')) return 'HOSPITAL';
  if (normalized === '/clinician' || normalized.startsWith('/clinician/')) return 'CLINICIAN';
  if (normalized === '/admin' || normalized.startsWith('/admin/')) return 'ADMIN';
  return null;
}

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : null;
}

const memoryCsrfTokens = new Map<string, string>();
const CSRF_STORAGE_PREFIX = 'lg_csrf_fallback:';

function readStoredCsrfToken(key: string): string | null {
  const mem = memoryCsrfTokens.get(key);
  if (mem) return mem;
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(`${CSRF_STORAGE_PREFIX}${key}`);
    if (val) {
      memoryCsrfTokens.set(key, val);
      return val;
    }
  } catch {
    // sessionStorage unavailable (e.g. private sandbox)
  }
  return null;
}

/**
 * Stores the server-issued CSRF token in memory/sessionStorage strictly as a fallback
 * for cross-origin deployments (e.g. separate static frontend & API domains) where
 * `document.cookie` cannot read the API origin's `lg_csrf` cookie.
 * Same-origin cookie always takes precedence when readable.
 */
export function rememberCsrfToken(token: string | null | undefined, workspace?: WorkspaceType | null): void {
  if (!token) return;
  const key = workspace ?? 'DEFAULT';
  memoryCsrfTokens.set(key, token);
  memoryCsrfTokens.set('DEFAULT', token);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`${CSRF_STORAGE_PREFIX}${key}`, token);
      window.sessionStorage.setItem(`${CSRF_STORAGE_PREFIX}DEFAULT`, token);
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
}

export function clearCsrfTokens(workspace?: WorkspaceType | null): void {
  if (workspace) {
    memoryCsrfTokens.delete(workspace);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(`${CSRF_STORAGE_PREFIX}${workspace}`);
      } catch {
        // Ignore
      }
    }
    return;
  }
  memoryCsrfTokens.clear();
  if (typeof window !== 'undefined') {
    try {
      const toDelete: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(CSRF_STORAGE_PREFIX)) toDelete.push(k);
      }
      for (const k of toDelete) window.sessionStorage.removeItem(k);
    } catch {
      // Ignore
    }
  }
}

/**
 * Reads the workspace-scoped double-submit CSRF cookie when present, falling back
 * to the standard `lg_csrf` cookie and finally to the cross-origin session fallback.
 */
export function readScopedCsrfToken(workspace?: WorkspaceType | null): string | null {
  const ws = workspace !== undefined ? workspace : detectRouteWorkspace();
  if (ws) {
    const scoped = readCookieValue(`lg_csrf_${ws}`);
    if (scoped) return scoped;
  }
  const defaultCookie = readCookieValue('lg_csrf');
  if (defaultCookie) return defaultCookie;
  if (ws) {
    const storedScoped = readStoredCsrfToken(ws);
    if (storedScoped) return storedScoped;
  }
  return readStoredCsrfToken('DEFAULT');
}

/**
 * Appends `?ws=<WORKSPACE>` for EventSource SSE streams (which cannot send custom headers).
 */
export function appendWorkspaceQueryParam(url: string, workspace?: WorkspaceType | null): string {
  const ws = workspace !== undefined ? workspace : detectRouteWorkspace();
  if (!ws) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}ws=${encodeURIComponent(ws)}`;
}
