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

/**
 * Reads the workspace-scoped double-submit CSRF cookie when present, falling back
 * to the standard `lg_csrf` cookie for single-session clients and unit tests.
 */
export function readScopedCsrfToken(workspace?: WorkspaceType | null): string | null {
  const ws = workspace !== undefined ? workspace : detectRouteWorkspace();
  if (ws) {
    const scoped = readCookieValue(`lg_csrf_${ws}`);
    if (scoped) return scoped;
  }
  return readCookieValue('lg_csrf');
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
