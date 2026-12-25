export const USER_ROLES = [
  'PATIENT',
  'DISPATCHER',
  'AMBULANCE_CREW',
  'HOSPITAL',
  'CLINICIAN',
  'ADMIN',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const WORKSPACE_TYPES = [
  'PATIENT',
  'DISPATCHER',
  'AMBULANCE',
  'HOSPITAL',
  'CLINICIAN',
  'ADMIN',
] as const;

export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];

export const ROLE_TO_WORKSPACE: Record<UserRole, WorkspaceType> = {
  PATIENT: 'PATIENT',
  DISPATCHER: 'DISPATCHER',
  AMBULANCE_CREW: 'AMBULANCE',
  HOSPITAL: 'HOSPITAL',
  CLINICIAN: 'CLINICIAN',
  ADMIN: 'ADMIN',
};

export const WORKSPACE_ROUTES: Record<WorkspaceType, string> = {
  PATIENT: '/patient',
  DISPATCHER: '/dispatcher',
  AMBULANCE: '/ambulance',
  HOSPITAL: '/hospital',
  CLINICIAN: '/clinician',
  ADMIN: '/admin',
};

export interface WorkspaceMembership {
  membershipId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  organizationType: string | null;
  roleCode: UserRole;
  subRole: string | null;
  workspaceType: WorkspaceType;
  route: string;
  jurisdictionCodes: string[];
}

export interface AuthenticatedPrincipal {
  userId: string;
  email: string;
  displayName: string;
  tenantId: string;
  sessionId: string;
  role: UserRole;
  roles: UserRole[];
  permissions: string[];
  organizationId?: string;
  subRole?: string;
  workspaceType: WorkspaceType;
  cityCodes: string[];
  jurisdictionCodes: string[];
  memberships: WorkspaceMembership[];
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  PATIENT: 'Patient / Caller — views only own requests, mission status, referral outcome, and notifications.',
  DISPATCHER: 'Dispatcher — manages active mission queue, eligibility, TRUSTNET evidence, assignments, overrides, and referral chains.',
  AMBULANCE_CREW: 'Ambulance / Crew — manages shift readiness, checklists, assigned missions, accept/decline reasons, and journey updates.',
  HOSPITAL: 'Hospital — manages capabilities, time-sensitive availability, referral queues, tokens, decisions, and handovers.',
  CLINICIAN: 'Clinician / Referral Author — prepares, reviews, versions, and authorises referral packets within granted scope.',
  ADMIN: 'Administrator — manages tenants, organizations, users, policies, service zones, decline reviews, audits, and analytics.',
};
