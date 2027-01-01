import type { WorkspaceType } from '../types/auth';
import { isSafeInternalRoute } from './workspace-context';

/**
 * Fixed internal role-to-route allowlist for Stage 3 authenticated dashboard launches.
 * Never accepts arbitrary external URLs from query parameters or user input.
 */
export const TRUSTED_WORKSPACE_ROUTES: Readonly<Record<WorkspaceType, string>> = {
  PATIENT: '/patient',
  DISPATCHER: '/dispatcher',
  AMBULANCE: '/ambulance',
  HOSPITAL: '/hospital',
  CLINICIAN: '/clinician',
  ADMIN: '/admin',
};

const ALLOWED_DASHBOARD_PREFIXES = new Set([
  ...Object.values(TRUSTED_WORKSPACE_ROUTES),
  '/relay/ambulance',
  '/select-workspace',
]);

/**
 * Dynamic in-memory registry mapping logical workspace/tab keys to live same-origin
 * Window references. Size is driven strictly by user activity — never hardcoded to a
 * fixed tab limit.
 */
const openTabRegistry = new Map<string, Window>();

function pruneClosedTabs(): void {
  for (const [key, win] of openTabRegistry.entries()) {
    try {
      if (!win || win.closed) {
        openTabRegistry.delete(key);
      }
    } catch {
      openTabRegistry.delete(key);
    }
  }
}

function isSameOriginInternalUrl(url: string): boolean {
  if (!isSafeInternalRoute(url)) return false;
  if (typeof window === 'undefined') return true;
  try {
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Derives a stable logical tab key for any validated internal route so repeated clicks
 * reuse and focus the existing tab rather than spawning duplicate instances.
 *
 * Examples:
 *  - `/`                                -> `landing`
 *  - `/login?workspace=PATIENT`         -> `login:PATIENT`
 *  - `/relay/fleet`                     -> `relay:fleet`
 *  - `/relay/signup/AMB-M4?crew=...`    -> `relay:signup:AMB-M4`
 *  - `/relay/ambulance/AMB-M4`          -> `relay:dashboard:AMB-M4`
 *  - `/dispatcher`                      -> `dashboard:DISPATCHER`
 *  - `/other/route`                     -> `route:/other/route`
 */
export function deriveWorkspaceTabKey(url: string): string {
  const parsed = new URL(url, 'http://local.invalid');
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/') {
    return 'landing';
  }

  if (pathname === '/login') {
    const ws = parsed.searchParams.get('workspace')?.trim().toUpperCase();
    return ws ? `login:${ws}` : 'login:default';
  }

  if (pathname === '/relay/fleet') {
    return 'relay:fleet';
  }

  if (pathname === '/hospital/directory') {
    return 'hospital:directory';
  }

  const hospSignupMatch = pathname.match(/^\/hospital\/signup\/([^/]+)$/i);
  if (hospSignupMatch?.[1]) {
    return `hospital:signup:${decodeURIComponent(hospSignupMatch[1]).toUpperCase()}`;
  }

  const hospDashMatch = pathname.match(/^\/hospital\/([^/]+)(?:\/|$)/i);
  if (
    hospDashMatch?.[1] &&
    hospDashMatch[1].toLowerCase() !== 'directory' &&
    hospDashMatch[1].toLowerCase() !== 'signup'
  ) {
    return `hospital:dashboard:${decodeURIComponent(hospDashMatch[1]).toUpperCase()}`;
  }

  const relaySignupMatch = pathname.match(/^\/relay\/signup\/([^/]+)$/i);
  if (relaySignupMatch?.[1]) {
    return `relay:signup:${decodeURIComponent(relaySignupMatch[1]).toUpperCase()}`;
  }

  const relayDashMatch = pathname.match(/^\/relay\/ambulance\/([^/]+)(?:\/|$)/i);
  if (relayDashMatch?.[1]) {
    return `relay:dashboard:${decodeURIComponent(relayDashMatch[1]).toUpperCase()}`;
  }

  for (const [workspace, baseRoute] of Object.entries(TRUSTED_WORKSPACE_ROUTES)) {
    if (pathname === baseRoute || pathname.startsWith(`${baseRoute}/`)) {
      return `dashboard:${workspace}`;
    }
  }

  if (pathname === '/select-workspace' || pathname.startsWith('/select-workspace/')) {
    return 'dashboard:SELECT_WORKSPACE';
  }

  return `route:${pathname}${parsed.search}`;
}

/**
 * Converts a logical tab key into a deterministic, browser-safe window target name.
 */
export function toWindowTargetName(tabKey: string): string {
  const sanitized = tabKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `lg_tab_${sanitized}`;
}

/**
 * Validates that a post-authentication destination is strictly a trusted internal route.
 */
export function resolveTrustedDashboardRoute(
  candidateRoute: string | null | undefined,
  requestedWorkspace?: WorkspaceType | null
): string | null {
  if (requestedWorkspace) {
    const fixed = TRUSTED_WORKSPACE_ROUTES[requestedWorkspace];
    if (candidateRoute && isSafeInternalRoute(candidateRoute)) {
      const pathOnly = candidateRoute.split('?')[0] ?? '';
      if (
        pathOnly === fixed ||
        pathOnly.startsWith(`${fixed}/`) ||
        (requestedWorkspace === 'AMBULANCE' && pathOnly.startsWith('/relay/ambulance/'))
      ) {
        return candidateRoute;
      }
    }
    return fixed;
  }

  if (!candidateRoute || !isSafeInternalRoute(candidateRoute)) {
    return null;
  }
  const pathOnly = candidateRoute.split('?')[0] ?? '';
  for (const prefix of ALLOWED_DASHBOARD_PREFIXES) {
    if (pathOnly === prefix || pathOnly.startsWith(`${prefix}/`)) {
      return candidateRoute;
    }
  }
  return null;
}

function readWindowUrl(win: Window): URL | null {
  try {
    const href = win.location.href;
    if (!href || href === 'about:blank') return null;
    return new URL(href);
  } catch {
    return null;
  }
}

function doesWindowMatchTarget(win: Window, targetUrl: string, tabKey: string): boolean {
  const current = readWindowUrl(win);
  if (!current) return false;
  const target = new URL(targetUrl, window.location.origin);
  const currentPath = current.pathname.replace(/\/+$/, '') || '/';
  const targetPath = target.pathname.replace(/\/+$/, '') || '/';

  // Preserve the user's current sub-route and state inside already-open dashboards.
  if (tabKey.startsWith('dashboard:') || tabKey.startsWith('relay:dashboard:')) {
    return currentPath === targetPath || currentPath.startsWith(`${targetPath}/`);
  }

  if (tabKey.startsWith('login:')) {
    return (
      currentPath === targetPath &&
      (current.searchParams.get('workspace') ?? '').toUpperCase() ===
        (target.searchParams.get('workspace') ?? '').toUpperCase()
    );
  }

  if (tabKey.startsWith('relay:signup:')) {
    return (
      currentPath === targetPath &&
      (current.searchParams.get('crew') ?? '') === (target.searchParams.get('crew') ?? '')
    );
  }

  return currentPath === targetPath && current.search === target.search;
}

function focusWindowSafely(win: Window): void {
  try {
    win.focus();
  } catch {
    // Ignore browser focus restrictions.
  }
}

function getLiveWindowForKey(tabKey: string): Window | null {
  pruneClosedTabs();
  const win = openTabRegistry.get(tabKey);
  if (!win) return null;
  try {
    if (win.closed) {
      openTabRegistry.delete(tabKey);
      return null;
    }
    return win;
  } catch {
    openTabRegistry.delete(tabKey);
    return null;
  }
}

/**
 * Returns focus to the existing Landing Page tab if this window was opened from it,
 * preventing duplicate landing pages when clicking "Landing Page" from another tab.
 */
export function focusOpenerIfMatchesPath(expectedPath: string): boolean {
  if (typeof window === 'undefined') return false;
  const opener = window.opener as Window | null;
  if (!opener) return false;
  try {
    if (opener.closed) return false;
    const openerUrl = new URL(opener.location.href);
    const normalizedOpenerPath = openerUrl.pathname.replace(/\/+$/, '') || '/';
    const normalizedExpected = expectedPath.replace(/\/+$/, '') || '/';
    if (openerUrl.origin === window.location.origin && normalizedOpenerPath === normalizedExpected) {
      focusWindowSafely(opener);
      return true;
    }
  } catch {
    // Opener unavailable or cross-origin.
  }
  return false;
}

/**
 * Opens an internal route (e.g., /login?workspace=PATIENT, /relay/fleet, /dispatcher) in a
 * dedicated same-origin tab while preserving the current tab intact.
 *
 * - If a tab for the same logical key is already open, it is focused WITHOUT reloading
 *   or creating a duplicate tab.
 * - Never duplicates the landing page (`/`).
 * - Only accepts strictly validated same-origin internal paths.
 */
export function openWorkspaceInNewTab(url: string, explicitTabKey?: string): boolean {
  if (typeof window === 'undefined') return false;
  if (!isSameOriginInternalUrl(url)) {
    return false;
  }

  const tabKey = explicitTabKey ?? deriveWorkspaceTabKey(url);

  // Never spawn a second landing page tab.
  if (tabKey === 'landing') {
    const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (currentPath === '/') {
      focusWindowSafely(window);
      return true;
    }
    if (focusOpenerIfMatchesPath('/')) {
      return true;
    }
  }

  // 1. Reuse live tab from our dynamic in-memory registry (zero reload, zero duplicate).
  const existing = getLiveWindowForKey(tabKey);
  if (existing) {
    if (!doesWindowMatchTarget(existing, url, tabKey)) {
      try {
        existing.location.replace(url);
      } catch {
        // Fallback if browser denies navigation on existing reference.
      }
    }
    focusWindowSafely(existing);
    return true;
  }

  // 2. Open with empty URL + deterministic target name so browsers ALSO reuse an
  //    already-open named tab non-destructively (without wiping it to about:blank).
  const targetName = toWindowTargetName(tabKey);
  let win: Window | null = null;
  try {
    win = window.open('', targetName);
  } catch {
    return false;
  }
  if (!win) {
    return false;
  }

  openTabRegistry.set(tabKey, win);

  if (!doesWindowMatchTarget(win, url, tabKey)) {
    try {
      win.location.replace(url);
    } catch {
      return false;
    }
  }

  focusWindowSafely(win);
  return true;
}

export interface ReservedDashboardTab {
  blocked: boolean;
  /** Navigates the reserved (or reused existing) tab to a strictly validated internal URL. */
  navigate: (targetUrl: string) => boolean;
  /** Closes a newly reserved blank tab safely when auth fails. Never closes a reused tab. */
  close: () => void;
}

/**
 * Popup-blocker-compatible tab reservation for Stage 2 -> Stage 3 authentication.
 *
 * MUST be invoked synchronously inside the user's manual Sign In click/submit handler.
 * - If a tab for the destination key is already open, reuses and focuses it without
 *   wiping it to about:blank or spawning a duplicate.
 * - If a new blank tab is created and auth fails or role mismatches, `close()` disposes
 *   only the fresh blank tab.
 */
export function reserveAuthenticatedDashboardTab(
  label = 'Dashboard',
  explicitTabKey?: string
): ReservedDashboardTab {
  if (typeof window === 'undefined') {
    return {
      blocked: true,
      navigate: () => false,
      close: () => {},
    };
  }

  const reserveKey = explicitTabKey?.trim() || null;

  // Check if the destination dashboard tab is already open in our live registry.
  if (reserveKey) {
    const existing = getLiveWindowForKey(reserveKey);
    if (existing) {
      return {
        blocked: false,
        navigate: (targetUrl: string): boolean => {
          if (!isSameOriginInternalUrl(targetUrl)) return false;
          if (existing.closed) return false;
          const finalKey = deriveWorkspaceTabKey(targetUrl);
          openTabRegistry.set(finalKey, existing);
          if (!doesWindowMatchTarget(existing, targetUrl, finalKey)) {
            try {
              existing.location.replace(targetUrl);
            } catch {
              return false;
            }
          }
          focusWindowSafely(existing);
          return true;
        },
        // Never close an already-open dashboard tab on failed auth or role mismatch.
        close: () => {},
      };
    }
  }

  const targetName = reserveKey ? toWindowTargetName(reserveKey) : '_blank';
  let tab: Window | null = null;
  try {
    tab = window.open('', targetName);
  } catch {
    tab = null;
  }

  if (!tab) {
    return {
      blocked: true,
      navigate: () => false,
      close: () => {},
    };
  }

  let isFreshBlank = false;
  try {
    isFreshBlank = tab.location.href === 'about:blank';
  } catch {
    isFreshBlank = false;
  }

  if (reserveKey) {
    openTabRegistry.set(reserveKey, tab);
  }

  // Only paint the minimal loading placeholder on a brand-new blank tab.
  if (isFreshBlank) {
    try {
      const doc = tab.document;
      doc.title = `${label} | Lifeline Grid`;
      doc.body.style.margin = '0';
      doc.body.style.minHeight = '100vh';
      doc.body.style.display = 'flex';
      doc.body.style.alignItems = 'center';
      doc.body.style.justifyContent = 'center';
      doc.body.style.background = '#030f1a';
      doc.body.style.color = '#eaf7fc';
      doc.body.style.fontFamily = 'system-ui, -apple-system, sans-serif';
      const msg = doc.createElement('p');
      msg.textContent = `Opening ${label}...`;
      msg.style.fontSize = '14px';
      msg.style.letterSpacing = '0.02em';
      doc.body.replaceChildren(msg);
    } catch {
      // Non-fatal if browser restricts intermediate about:blank document styling.
    }
  }

  return {
    blocked: false,
    navigate: (targetUrl: string): boolean => {
      if (!isSameOriginInternalUrl(targetUrl)) {
        if (isFreshBlank) {
          try {
            tab?.close();
          } catch {
            // ignore
          }
        }
        return false;
      }

      const finalKey = deriveWorkspaceTabKey(targetUrl);
      const alreadyOpen = getLiveWindowForKey(finalKey);

      // If a different live tab already holds this dashboard, focus it and close our temp blank tab.
      if (alreadyOpen && alreadyOpen !== tab) {
        if (!doesWindowMatchTarget(alreadyOpen, targetUrl, finalKey)) {
          try {
            alreadyOpen.location.replace(targetUrl);
          } catch {
            // ignore
          }
        }
        focusWindowSafely(alreadyOpen);
        if (isFreshBlank && tab && !tab.closed) {
          try {
            tab.close();
          } catch {
            // ignore
          }
        }
        return true;
      }

      if (!tab || tab.closed) {
        return false;
      }

      openTabRegistry.set(finalKey, tab);

      if (!doesWindowMatchTarget(tab, targetUrl, finalKey)) {
        try {
          tab.location.replace(targetUrl);
        } catch {
          return false;
        }
      }
      focusWindowSafely(tab);
      return true;
    },
    close: () => {
      if (!isFreshBlank) return;
      if (reserveKey && openTabRegistry.get(reserveKey) === tab) {
        openTabRegistry.delete(reserveKey);
      }
      try {
        if (tab && !tab.closed) {
          tab.close();
        }
      } catch {
        // Ignore browser close restrictions.
      }
    },
  };
}
