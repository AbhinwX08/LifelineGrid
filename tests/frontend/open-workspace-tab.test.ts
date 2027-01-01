import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deriveWorkspaceTabKey,
  openWorkspaceInNewTab,
  reserveAuthenticatedDashboardTab,
  toWindowTargetName,
} from '../../frontend/src/utils/open-workspace-tab';
import { resolveRouteDocumentTitle } from '../../frontend/src/utils/route-title';

function createFakeWindow(initialHref = 'about:blank') {
  const doc = {
    title: '',
    body: {
      style: {} as Record<string, string>,
      replaceChildren: vi.fn(),
    },
    createElement: vi.fn(() => ({ textContent: '', style: {} as Record<string, string> })),
  };
  const win = {
    closed: false,
    opener: null as unknown,
    document: doc,
    location: {
      href: initialHref,
      origin: 'http://127.0.0.1:5173',
      pathname: initialHref === 'about:blank' ? '' : new URL(initialHref).pathname,
      replace: vi.fn((nextUrl: string) => {
        const resolved = new URL(nextUrl, 'http://127.0.0.1:5173');
        win.location.href = resolved.href;
        win.location.pathname = resolved.pathname;
      }),
    },
    focus: vi.fn(),
    close: vi.fn(() => {
      win.closed = true;
    }),
  };
  return win;
}

describe('deriveWorkspaceTabKey and toWindowTargetName', () => {
  it('maps landing, login, fleet, relay signup/dashboard, and all six workspaces cleanly', () => {
    expect(deriveWorkspaceTabKey('/')).toBe('landing');
    expect(deriveWorkspaceTabKey('/login?workspace=PATIENT')).toBe('login:PATIENT');
    expect(deriveWorkspaceTabKey('/login')).toBe('login:default');
    expect(deriveWorkspaceTabKey('/relay/fleet')).toBe('relay:fleet');
    expect(deriveWorkspaceTabKey('/relay/signup/amb-m4?crew=abc')).toBe('relay:signup:AMB-M4');
    expect(deriveWorkspaceTabKey('/relay/ambulance/amb-m4/overview')).toBe(
      'relay:dashboard:AMB-M4'
    );
    expect(deriveWorkspaceTabKey('/patient')).toBe('dashboard:PATIENT');
    expect(deriveWorkspaceTabKey('/dispatcher/incidents')).toBe('dashboard:DISPATCHER');
    expect(deriveWorkspaceTabKey('/ambulance')).toBe('dashboard:AMBULANCE');
    expect(deriveWorkspaceTabKey('/hospital')).toBe('dashboard:HOSPITAL');
    expect(deriveWorkspaceTabKey('/clinician')).toBe('dashboard:CLINICIAN');
    expect(deriveWorkspaceTabKey('/admin')).toBe('dashboard:ADMIN');
    expect(deriveWorkspaceTabKey('/select-workspace')).toBe('dashboard:SELECT_WORKSPACE');
    expect(deriveWorkspaceTabKey('/public-stats?view=summary')).toBe(
      'route:/public-stats?view=summary'
    );
    expect(toWindowTargetName('relay:dashboard:AMB-M4')).toBe('lg_tab_relay_dashboard_AMB-M4');
  });
});

describe('resolveRouteDocumentTitle', () => {
  it('gives distinct human-readable titles so tabs never all appear as the landing page', () => {
    const landing = resolveRouteDocumentTitle('/');
    const patientLogin = resolveRouteDocumentTitle('/login', '?workspace=PATIENT');
    const dispatcherLogin = resolveRouteDocumentTitle('/login', '?workspace=DISPATCHER');
    const patientDash = resolveRouteDocumentTitle('/patient');
    const dispatcherDash = resolveRouteDocumentTitle('/dispatcher');
    const relayFleet = resolveRouteDocumentTitle('/relay/fleet');
    const relaySignup = resolveRouteDocumentTitle('/relay/signup/amb-m4');
    const relayDash = resolveRouteDocumentTitle('/relay/ambulance/amb-m4');
    const hospitalDash = resolveRouteDocumentTitle('/hospital');
    const clinicianDash = resolveRouteDocumentTitle('/clinician');
    const adminDash = resolveRouteDocumentTitle('/admin');

    const titles = [
      landing,
      patientLogin,
      dispatcherLogin,
      patientDash,
      dispatcherDash,
      relayFleet,
      relaySignup,
      relayDash,
      hospitalDash,
      clinicianDash,
      adminDash,
    ];
    expect(new Set(titles).size).toBe(titles.length);
    expect(dispatcherDash).toContain('VECTOR');
    expect(patientDash).toContain('MIRA');
    expect(relayDash).toContain('AMB-M4');
    expect(hospitalDash).toContain('HAVEN');
    expect(clinicianDash).toContain('CLARITY');
    expect(adminDash).toContain('SENTINEL');
  });
});

describe('dynamic tab reuse and popup safety', () => {
  let openSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    openSpy = vi.fn();
    vi.stubGlobal('window', {
      location: {
        origin: 'http://127.0.0.1:5173',
        pathname: '/login',
      },
      opener: null,
      open: openSpy,
      focus: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects unsafe external URLs without calling window.open', () => {
    expect(openWorkspaceInNewTab('https://evil.example/phish')).toBe(false);
    expect(openWorkspaceInNewTab('//evil.example/phish')).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('opens a new tab once, reuses and focuses it on repeated clicks without reloading', () => {
    const fakeWin = createFakeWindow('about:blank');
    openSpy.mockReturnValue(fakeWin);

    // First click creates tab and navigates once
    expect(openWorkspaceInNewTab('/dispatcher')).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith('', 'lg_tab_dashboard_DISPATCHER');
    expect(fakeWin.location.replace).toHaveBeenCalledTimes(1);
    expect(fakeWin.location.replace).toHaveBeenCalledWith('/dispatcher');
    expect(fakeWin.focus).toHaveBeenCalledTimes(1);

    // Simulate user navigating to a sub-route inside Dispatcher tab
    fakeWin.location.href = 'http://127.0.0.1:5173/dispatcher/incidents';

    // Second click focuses the existing tab WITHOUT calling window.open again or reloading!
    expect(openWorkspaceInNewTab('/dispatcher')).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(fakeWin.location.replace).toHaveBeenCalledTimes(1);
    expect(fakeWin.focus).toHaveBeenCalledTimes(2);

    // Close the tab so subsequent tests don't share the registry entry
    fakeWin.close();
  });

  it('reuses an already-open dashboard tab in reserveAuthenticatedDashboardTab without wiping or closing it on failure', () => {
    const existingWin = createFakeWindow('http://127.0.0.1:5173/hospital');
    openSpy.mockReturnValue(existingWin);

    const reserved = reserveAuthenticatedDashboardTab('HAVEN', 'dashboard:HOSPITAL');
    expect(reserved.blocked).toBe(false);
    // Did NOT wipe existing page with loading placeholder
    expect(existingWin.document.body.replaceChildren).not.toHaveBeenCalled();

    // Auth failure calls close() -> MUST NOT close already-open dashboard tab!
    reserved.close();
    expect(existingWin.closed).toBe(false);
    expect(existingWin.close).not.toHaveBeenCalled();

    // Cleanup
    existingWin.close();
  });

  it('closes a newly reserved blank tab safely when auth fails', () => {
    const freshWin = createFakeWindow('about:blank');
    openSpy.mockReturnValue(freshWin);

    const reserved = reserveAuthenticatedDashboardTab('CLARITY', 'dashboard:CLINICIAN');
    expect(reserved.blocked).toBe(false);
    reserved.close();
    expect(freshWin.closed).toBe(true);
    expect(freshWin.close).toHaveBeenCalledTimes(1);
  });

  it('returns false / blocked when popup blocker returns null', () => {
    openSpy.mockReturnValue(null);
    expect(openWorkspaceInNewTab('/admin')).toBe(false);
    expect(reserveAuthenticatedDashboardTab('SENTINEL', 'dashboard:ADMIN').blocked).toBe(true);
  });
});
