import { Navigate, useLocation } from 'react-router-dom';
import { LoadingState } from '../ui/LoadingState';
import { useAuth } from '../../context/AuthContext';
import { isSafeInternalRoute } from '../../utils/workspace-context';
import type { WorkspaceType } from '../../types/auth';

interface ProtectedRouteProps {
  requiredWorkspace?: WorkspaceType;
  children: React.ReactNode;
}

export function ProtectedRoute({ requiredWorkspace, children }: ProtectedRouteProps) {
  const { user, loading, sessionExpired } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-8">
        <LoadingState label="Verifying authenticated session..." />
      </div>
    );
  }

  if (!user) {
    const requested = `${location.pathname}${location.search}`;
    const safeFrom = isSafeInternalRoute(requested) ? requested : undefined;
    return (
      <Navigate
        to="/login"
        state={{
          ...(safeFrom && safeFrom !== '/login' ? { from: safeFrom } : {}),
          ...(sessionExpired ? { sessionExpired: true } : {}),
        }}
        replace
      />
    );
  }

  if (requiredWorkspace) {
    const allowed = user.memberships.some((m) => m.workspaceType === requiredWorkspace);
    if (!allowed) {
      return <Navigate to="/access-denied" state={{ requestedWorkspace: requiredWorkspace }} replace />;
    }
  }

  return <>{children}</>;
}
