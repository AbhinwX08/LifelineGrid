import type {
  AuthUser,
  LoginResponse,
  WorkspaceMembership,
  WorkspaceOverviewResponse,
  WorkspaceType,
} from '../types/auth';
import { apiGet, apiPost } from './http-client';

export async function loginApi(email: string, password: string): Promise<LoginResponse> {
  const res = await apiPost<LoginResponse>('/auth/login', { email, password });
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
  return res.data;
}

export async function logoutApi(): Promise<void> {
  await apiPost('/auth/logout', {});
}

export async function refreshSessionApi(): Promise<void> {
  await apiPost('/auth/refresh', {});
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
