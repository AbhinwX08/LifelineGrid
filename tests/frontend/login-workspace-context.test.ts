import { describe, expect, it } from 'vitest';
import {
  DEMO_ACCESS_PASSWORD,
  DEMO_ACCOUNTS_CATALOG,
  isDemoQuickFillEnabled,
  matchesWorkspaceAccount,
} from '../../frontend/src/config/demo-accounts';
import type { LoginResponse, WorkspaceType } from '../../frontend/src/types/auth';
import {
  WORKSPACE_CONTEXT_MAP,
  getAuthorizedWorkspaceSummary,
  isSafeInternalRoute,
  parseWorkspaceParam,
  resolvePostLoginRedirect,
} from '../../frontend/src/utils/workspace-context';

function makeLoginResponse(
  workspaceType: WorkspaceType,
  redirectTo: string,
  extraMemberships: WorkspaceType[] = []
): LoginResponse {
  const all = [workspaceType, ...extraMemberships];
  return {
    redirectTo,
    requiresWorkspaceSelection: all.length > 1,
    csrfToken: 'mock-csrf-token',
    user: {
      id: 'user-1',
      email: 'test@demo.lifeline.test',
      displayName: 'Test User',
      tenantId: 'tenant-1',
      activeRole: workspaceType === 'AMBULANCE' ? 'AMBULANCE_CREW' : workspaceType,
      activeWorkspace: workspaceType,
      activeOrganizationId: null,
      subRole: null,
      permissions: [],
      memberships: all.map((ws) => ({
        membershipId: `m-${ws}`,
        organizationId: null,
        organizationName: null,
        organizationType: null,
        roleCode: ws === 'AMBULANCE' ? 'AMBULANCE_CREW' : ws,
        subRole: null,
        workspaceType: ws,
        route: WORKSPACE_CONTEXT_MAP[ws].route,
        jurisdictionCodes: [],
      })),
    },
  };
}

describe('LG-002: Login workspace context utilities', () => {
  it('returns null when workspace query parameter is missing or empty', () => {
    expect(parseWorkspaceParam(new URLSearchParams(''))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace='))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace=%20%20'))).toBeNull();
  });

  it.each<[WorkspaceType, string, string]>([
    ['PATIENT', 'Patient Workspace', '/patient'],
    ['DISPATCHER', 'Dispatcher Workspace', '/dispatcher'],
    ['AMBULANCE', 'Ambulance Crew Workspace', '/ambulance'],
    ['HOSPITAL', 'Hospital Workspace', '/hospital'],
    ['CLINICIAN', 'Clinician Workspace', '/clinician'],
    ['ADMIN', 'Admin Workspace', '/admin'],
  ])('parses canonical workspace %s', (workspaceType, label, route) => {
    const parsed = parseWorkspaceParam(new URLSearchParams(`workspace=${workspaceType}`));
    expect(parsed).toMatchObject({ type: workspaceType, label, route });
  });

  it('normalizes casing and surrounding whitespace for canonical values', () => {
    expect(parseWorkspaceParam(new URLSearchParams('workspace=%20clinician%20'))?.type).toBe(
      'CLINICIAN'
    );
    expect(parseWorkspaceParam(new URLSearchParams('workspace=hospital'))?.type).toBe('HOSPITAL');
    expect(parseWorkspaceParam(new URLSearchParams('workspace=Ambulance'))?.type).toBe('AMBULANCE');
  });

  it('accepts AMBULANCE_CREW alias and resolves to AMBULANCE workspace', () => {
    expect(parseWorkspaceParam(new URLSearchParams('workspace=AMBULANCE_CREW'))?.type).toBe(
      'AMBULANCE'
    );
    expect(parseWorkspaceParam(new URLSearchParams('workspace=ambulance_crew'))?.route).toBe(
      '/ambulance'
    );
  });

  it('falls back to null for unknown, non-canonical, and prototype-property values', () => {
    expect(parseWorkspaceParam(new URLSearchParams('workspace=UNKNOWN'))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace=INVALID_ROLE'))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace=https://evil.test'))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace=toString'))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace=constructor'))).toBeNull();
    expect(parseWorkspaceParam(new URLSearchParams('workspace=__proto__'))).toBeNull();
  });

  it('summarizes authorized workspaces cleanly and covers all six workspaces in demo catalog', () => {
    expect(DEMO_ACCESS_PASSWORD).toBe('');
    expect(isDemoQuickFillEnabled({ PROD: true, DEV: false, MODE: 'production' })).toBe(false);
    expect(isDemoQuickFillEnabled({ PROD: false, DEV: true, MODE: 'development' })).toBe(true);
    const summary = getAuthorizedWorkspaceSummary([
      { workspaceType: 'DISPATCHER' },
      { workspaceType: 'CLINICIAN' },
      { workspaceType: 'DISPATCHER' },
    ]);
    expect(summary).toEqual({
      labels: ['Dispatcher Workspace', 'Clinician Workspace'],
      primaryLabel: 'Dispatcher Workspace',
      primaryRoute: '/dispatcher',
    });

    const workspaceTypes: WorkspaceType[] = [
      'PATIENT',
      'DISPATCHER',
      'AMBULANCE',
      'HOSPITAL',
      'CLINICIAN',
      'ADMIN',
    ];
    for (const ws of workspaceTypes) {
      const matches = DEMO_ACCOUNTS_CATALOG.filter((acct) => matchesWorkspaceAccount(acct, ws));
      expect(matches.length).toBeGreaterThan(0);
      expect(matches.some((acct) => acct.isPrimary)).toBe(true);
    }
  });

  it('handles repeated workspace query parameters deterministically (uses first)', () => {
    const params = new URLSearchParams('workspace=CLINICIAN&workspace=ADMIN');
    expect(parseWorkspaceParam(params)?.type).toBe('CLINICIAN');
  });

  it('validates safe internal routes and blocks open redirects', () => {
    expect(isSafeInternalRoute('/patient')).toBe(true);
    expect(isSafeInternalRoute('/select-workspace')).toBe(true);
    expect(isSafeInternalRoute('https://evil.test/admin')).toBe(false);
    expect(isSafeInternalRoute('http://evil.test')).toBe(false);
    expect(isSafeInternalRoute('//evil.test/admin')).toBe(false);
    expect(isSafeInternalRoute('javascript:alert(1)')).toBe(false);
    expect(isSafeInternalRoute('/javascript:alert(1)')).toBe(false);
    expect(isSafeInternalRoute('/\\evil.test')).toBe(false);
    expect(isSafeInternalRoute('')).toBe(false);
  });

  it('routes directly to server redirectTo when no workspace hint or when membership matches', () => {
    const clinicianLogin = makeLoginResponse('CLINICIAN', '/clinician');
    expect(resolvePostLoginRedirect(clinicianLogin, null)).toEqual({
      targetRoute: '/clinician',
      mismatchMessage: null,
    });
    expect(resolvePostLoginRedirect(clinicianLogin, WORKSPACE_CONTEXT_MAP.CLINICIAN)).toEqual({
      targetRoute: '/clinician',
      mismatchMessage: null,
    });
  });

  it('preserves server workspace selector redirect for authorized multi-role accounts', () => {
    const multiRoleLogin = makeLoginResponse('DISPATCHER', '/select-workspace', ['HOSPITAL']);
    expect(resolvePostLoginRedirect(multiRoleLogin, WORKSPACE_CONTEXT_MAP.HOSPITAL)).toEqual({
      targetRoute: '/select-workspace',
      mismatchMessage: null,
    });
  });

  it('blocks mismatched workspace hint from escalating access and returns a non-sensitive notice', () => {
    const patientLogin = makeLoginResponse('PATIENT', '/patient');
    expect(resolvePostLoginRedirect(patientLogin, WORKSPACE_CONTEXT_MAP.ADMIN)).toEqual({
      targetRoute: '/patient',
      mismatchMessage: 'This account is not authorized for the Admin Workspace.',
    });

    const dispatcherLogin = makeLoginResponse('DISPATCHER', '/dispatcher');
    expect(resolvePostLoginRedirect(dispatcherLogin, WORKSPACE_CONTEXT_MAP.HOSPITAL)).toEqual({
      targetRoute: '/dispatcher',
      mismatchMessage: 'This account is not authorized for the Hospital Workspace.',
    });
  });

  it('neutralizes crafted external redirectTo values', () => {
    const tampered = makeLoginResponse('PATIENT', 'https://evil.example/steal');
    expect(resolvePostLoginRedirect(tampered, null)).toEqual({
      targetRoute: '/select-workspace',
      mismatchMessage: null,
    });
    expect(resolvePostLoginRedirect(tampered, WORKSPACE_CONTEXT_MAP.ADMIN)).toEqual({
      targetRoute: '/select-workspace',
      mismatchMessage: 'This account is not authorized for the Admin Workspace.',
    });
  });
});
