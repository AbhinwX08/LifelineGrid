export type UserRole =
  | 'PATIENT'
  | 'DISPATCHER'
  | 'AMBULANCE_CREW'
  | 'HOSPITAL'
  | 'CLINICIAN'
  | 'ADMIN';

export type WorkspaceType =
  | 'PATIENT'
  | 'DISPATCHER'
  | 'AMBULANCE'
  | 'HOSPITAL'
  | 'CLINICIAN'
  | 'ADMIN';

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

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  tenantId: string;
  activeRole: UserRole;
  activeWorkspace: WorkspaceType;
  activeOrganizationId: string | null;
  subRole: string | null;
  jurisdictionCodes?: string[];
  permissions: string[];
  memberships: WorkspaceMembership[];
}

export interface LoginResponse {
  redirectTo: string;
  requiresWorkspaceSelection: boolean;
  csrfToken: string;
  user: AuthUser;
}

export interface WorkspaceOverviewResponse {
  workspaceType: WorkspaceType;
  scope: string;
  subRole?: string | null;
  jurisdictions?: string[];
  records?: Array<Record<string, unknown>>;
  summary?: Record<string, number>;
}
