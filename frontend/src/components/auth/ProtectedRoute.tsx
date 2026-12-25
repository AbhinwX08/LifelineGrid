import { Navigate, useLocation } from 'react-router-dom';
import { LoadingState } from '../ui/LoadingState';
import { useAuth } from '../../context/AuthContext';
import type { WorkspaceType } from '../../types/auth';

interface ProtectedRouteProps {
  requiredWorkspace?: WorkspaceType;
  children: React.ReactNode;
}

export function ProtectedRoute({ requiredWorkspace, children }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-8">
        <LoadingState label="Verifying authenticated session..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requiredWorkspace) {
    const allowed = user.memberships.some((m) => m.workspaceType === requiredWorkspace);
    if (!allowed) {
      return <Navigate to="/access-denied" state={{ requestedWorkspace: requiredWorkspace }} replace />;
    }
  }

  return <>{children}</>;
}
