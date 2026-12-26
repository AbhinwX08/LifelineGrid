import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchCurrentUserApi,
  loginApi,
  logoutApi,
  refreshSessionApi,
  selectWorkspaceApi,
} from '../services/auth.service';
import { ApiClientError, registerSessionExpiredHandler } from '../services/http-client';
import type { AuthUser, LoginResponse, WorkspaceType } from '../types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<LoginResponse>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  switchWorkspace: (workspaceType: WorkspaceType, organizationId?: string | null) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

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
      setSessionExpired(true);
      setUser(null);
    });
    return () => registerSessionExpiredHandler(null);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<LoginResponse> => {
    const response = await loginApi(email, password);
    setSessionExpired(false);
    setUser(response.user);
    return response;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } finally {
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
      const switched = await selectWorkspaceApi(workspaceType, organizationId);
      const updated = await fetchCurrentUserApi();
      setUser(updated);
      return switched.workspace.route;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{ user, loading, sessionExpired, login, logout, refreshUser, switchWorkspace }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
