import type {
  AuthUser,
  LoginResponse,
  WorkspaceMembership,
  WorkspaceOverviewResponse,
  WorkspaceType,
} from '../types/auth';
import { apiGet, apiPost } from './http-client';
import { clearCsrfTokens, rememberCsrfToken } from '../utils/active-workspace-scope';

export async function loginApi(email: string, password: string): Promise<LoginResponse> {
  const res = await apiPost<LoginResponse>('/auth/login', { email, password });
  rememberCsrfToken(res.data.csrfToken, res.data.user.activeWorkspace);
  return res.data;
}

export async function demoLoginApi(params: {
  workspaceType?: WorkspaceType;
  email?: string;
  expectedAmbulanceId?: string;
  expectedCrewMemberId?: string;
  expectedFacilityCode?: string;
}): Promise<LoginResponse> {
  const res = await apiPost<LoginResponse>('/auth/demo-login', params);
  rememberCsrfToken(res.data.csrfToken, res.data.user.activeWorkspace);
  return res.data;
}

export async function logoutApi(): Promise<void> {
  try {
    await apiPost('/auth/logout', {});
  } finally {
    clearCsrfTokens();
  }
}

export async function refreshSessionApi(): Promise<void> {
  const res = await apiPost<{ csrfToken?: string; user?: AuthUser }>('/auth/refresh', {});
  if (res.data?.csrfToken) {
    rememberCsrfToken(res.data.csrfToken, res.data.user?.activeWorkspace ?? null);
  }
}

export async function fetchCurrentUserApi(signal?: AbortSignal): Promise<AuthUser> {
  const res = await apiGet<AuthUser>('/auth/me', signal);
  return res.data;
}

export async function selectWorkspaceApi(
  workspaceType: WorkspaceType,
  organizationId?: string | null
): Promise<{ workspace: WorkspaceMembership; permissions: string[] }> {
  const res = await apiPost<{ workspace: WorkspaceMembership; permissions: string[] }>(
    '/workspaces/select',
    {
      workspaceType,
      ...(organizationId ? { organizationId } : {}),
    }
  );
  return res.data;
}

export async function fetchWorkspaceOverviewApi(
  workspaceType: WorkspaceType,
  signal?: AbortSignal
): Promise<WorkspaceOverviewResponse> {
  const res = await apiGet<WorkspaceOverviewResponse>(
    `/workspaces/${workspaceType}/overview`,
    signal
  );
  return res.data;
}
