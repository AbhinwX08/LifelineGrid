import type { LoginResponse, WorkspaceType } from '../types/auth';

export interface WorkspaceContextMeta {
  type: WorkspaceType;
  label: string;
  description: string;
  route: string;
}

/**
 * Canonical workspace presentation metadata matching backend WORKSPACE_TYPES.
 * UI hint only — never used for authorization or permission decisions.
 */
export const WORKSPACE_CONTEXT_MAP: Record<WorkspaceType, WorkspaceContextMeta> = {
  PATIENT: {
    type: 'PATIENT',
    label: 'Patient Workspace',
    description: 'Request emergency coordination, track Care Mission status, and view updates.',
    route: '/patient',
  },
  DISPATCHER: {
    type: 'DISPATCHER',
    label: 'Dispatcher Workspace',
    description: 'Coordinate active missions, eligibility-first recommendations, and referrals.',
    route: '/dispatcher',
  },
  AMBULANCE: {
    type: 'AMBULANCE',
    label: 'Ambulance Crew Workspace',
    description: 'Manage shift readiness, assigned missions, and handover updates.',
    route: '/ambulance',
  },
  HOSPITAL: {
    type: 'HOSPITAL',
    label: 'Hospital Workspace',
    description: 'Manage incoming referrals, bed readiness, and acceptance decisions.',
    route: '/hospital',
  },
  CLINICIAN: {
    type: 'CLINICIAN',
    label: 'Clinician Workspace',
    description: 'Review clinical referral packets, author notes, and verify handovers.',
    route: '/clinician',
  },
  ADMIN: {
    type: 'ADMIN',
    label: 'Admin Workspace',
    description: 'Govern organizations, RBAC, TRUSTNET verification, audits, and system health.',
    route: '/admin',
  },
};

/**
 * Reads and normalizes the first `workspace` query parameter against canonical WorkspaceType values.
 * Returns null for missing, empty, unknown, or non-canonical values.
 */
export function parseWorkspaceParam(searchParams: URLSearchParams): WorkspaceContextMeta | null {
  const raw = searchParams.get('workspace');
  if (!raw) return null;

  const normalized = raw.trim().toUpperCase();
  if (!normalized) return null;

  if (!Object.prototype.hasOwnProperty.call(WORKSPACE_CONTEXT_MAP, normalized)) {
    return null;
  }

  return WORKSPACE_CONTEXT_MAP[normalized as WorkspaceType];
}

/**
 * Rejects external URLs, protocol-relative URLs, backslashes, and control characters.
 */
export function isSafeInternalRoute(route: string): boolean {
  if (!route || !route.startsWith('/') || route.startsWith('//')) {
    return false;
  }
  if (/[\\\u0000-\u001f\u007f]/.test(route)) {
    return false;
  }
  const firstSlashEnd = route.indexOf('/', 1);
  const firstSegment = firstSlashEnd === -1 ? route.slice(1) : route.slice(1, firstSlashEnd);
  if (firstSegment.includes(':')) {
    return false;
  }
  return true;
}

export interface PostLoginResolution {
  targetRoute: string;
  mismatchMessage: string | null;
}

/**
 * Always routes based strictly on the server-verified LoginResponse.
 * If the user selected a workspace hint their account is not authorized for,
 * returns a non-sensitive mismatch message while keeping targetRoute server-authorized.
 */
export function resolvePostLoginRedirect(
  result: LoginResponse,
  requestedWorkspace: WorkspaceContextMeta | null
): PostLoginResolution {
  const safeDefaultRoute = isSafeInternalRoute(result.redirectTo)
    ? result.redirectTo
    : '/select-workspace';

  if (!requestedWorkspace) {
    return { targetRoute: safeDefaultRoute, mismatchMessage: null };
  }

  const hasMembership = result.user.memberships.some(
    (membership) => membership.workspaceType === requestedWorkspace.type
  );

  if (!hasMembership) {
    return {
      targetRoute: safeDefaultRoute,
      mismatchMessage: `This account is not authorized for the ${requestedWorkspace.label}.`,
    };
  }

  return { targetRoute: safeDefaultRoute, mismatchMessage: null };
}
