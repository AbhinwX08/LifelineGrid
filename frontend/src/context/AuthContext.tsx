import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { closeAllMissionSseStreams } from '../hooks/missionSseManager';
import { closeAllWorkspaceSseStreams } from '../hooks/workspaceSseManager';
import {
  demoLoginApi,
  fetchCurrentUserApi,
  loginApi,
  logoutApi,
  refreshSessionApi,
  selectWorkspaceApi,
} from '../services/auth.service';
import { ApiClientError, registerSessionExpiredHandler } from '../services/http-client';
import type { AuthUser, LoginResponse, WorkspaceType } from '../types/auth';
import { clearCsrfTokens } from '../utils/active-workspace-scope';
import { clearDraftsForUser } from '../utils/offline-drafts';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<LoginResponse>;
  demoLogin: (params: {
    workspaceType?: WorkspaceType;
    email?: string;
    expectedAmbulanceId?: string;
    expectedCrewMemberId?: string;
    expectedFacilityCode?: string;
  }) => Promise<LoginResponse>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  switchWorkspace: (workspaceType: WorkspaceType, organizationId?: string | null) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const activeUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user]);

  const restoreSession = useCallback(async (signal?: AbortSignal) => {
    try {
      const current = await fetchCurrentUserApi(signal);
      setUser(current);
      setSessionExpired(false);
    } catch (error) {
      if (signal?.aborted) return;
      if (error instanceof ApiClientError && error.statusCode === 401) {
        try {
          await refreshSessionApi();
          const currentAfterRefresh = await fetchCurrentUserApi(signal);
          setUser(currentAfterRefresh);
          setSessionExpired(false);
          return;
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void restoreSession(controller.signal);
    return () => controller.abort();
  }, [restoreSession]);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      closeAllMissionSseStreams();
      closeAllWorkspaceSseStreams();
      if (activeUserIdRef.current) {
        clearDraftsForUser(activeUserIdRef.current);
      }
      clearCsrfTokens();
      setSessionExpired(true);
      setUser(null);
    });
    return () => registerSessionExpiredHandler(null);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<LoginResponse> => {
    try {
      window.sessionStorage.removeItem('lg_skip_auto_demo_once');
    } catch {
      // Ignore storage restrictions
    }
    closeAllMissionSseStreams();
    closeAllWorkspaceSseStreams();
    const response = await loginApi(email, password);
    closeAllMissionSseStreams();
    closeAllWorkspaceSseStreams();
    setSessionExpired(false);
    setUser(response.user);
    return response;
  }, []);

  const demoLogin = useCallback(
    async (params: {
      workspaceType?: WorkspaceType;
      email?: string;
      expectedAmbulanceId?: string;
      expectedCrewMemberId?: string;
      expectedFacilityCode?: string;
    }): Promise<LoginResponse> => {
      try {
        window.sessionStorage.removeItem('lg_skip_auto_demo_once');
      } catch {
        // Ignore storage restrictions
      }
      closeAllMissionSseStreams();
      closeAllWorkspaceSseStreams();
      const response = await demoLoginApi(params);
      closeAllMissionSseStreams();
      closeAllWorkspaceSseStreams();
      setSessionExpired(false);
      setUser(response.user);
      return response;
    },
    []
  );

  const logout = useCallback(async () => {
    const outgoingUserId = activeUserIdRef.current;
    closeAllMissionSseStreams();
    closeAllWorkspaceSseStreams();
    try {
      await logoutApi();
    } finally {
      closeAllMissionSseStreams();
      closeAllWorkspaceSseStreams();
      if (outgoingUserId) {
        clearDraftsForUser(outgoingUserId);
      }
      try {
        window.sessionStorage.setItem('lg_skip_auto_demo_once', '1');
      } catch {
        // Ignore storage restrictions
      }
      setSessionExpired(false);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const current = await fetchCurrentUserApi();
    setUser(current);
  }, []);

  const switchWorkspace = useCallback(
    async (workspaceType: WorkspaceType, organizationId?: string | null): Promise<string> => {
      closeAllMissionSseStreams();
      closeAllWorkspaceSseStreams();
      const switched = await selectWorkspaceApi(workspaceType, organizationId);
      const updated = await fetchCurrentUserApi();
      setUser(updated);
      return switched.workspace.route;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{ user, loading, sessionExpired, login, demoLogin, logout, refreshUser, switchWorkspace }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
