import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { LoadingState } from '../ui/LoadingState';
import { useAuth } from '../../context/AuthContext';
import { apiGet } from '../../services/http-client';
import { isSafeInternalRoute } from '../../utils/workspace-context';
import type { WorkspaceType } from '../../types/auth';

interface ProtectedRouteProps {
  requiredWorkspace?: WorkspaceType;
  children: React.ReactNode;
}

interface DemoModeStatus {
  demoModeEnabled?: boolean;
  publicDemoAutoLoginEnabled?: boolean;
}

interface DemoAccountLookupItem {
  email: string;
  workspaceType: WorkspaceType;
  hospitalFacilityCode?: string | null;
  ambulanceCode?: string | null;
  ambulanceId?: string | null;
}

function readAndConsumeSkipFlag(): boolean {
  try {
    if (window.sessionStorage.getItem('lg_skip_auto_demo_once') === '1') {
      return true;
    }
  } catch {
    // Ignore storage errors
  }
  return false;
}

/**
 * Protects every operational workspace route using server-verified AuthContext sessions.
 *
 * When `PUBLIC_DEMO_AUTO_LOGIN=true` is explicitly enabled on the backend for an isolated
 * synthetic demonstration deployment, unauthenticated visitors landing directly on a
 * workspace route automatically receive a real server-issued HttpOnly session via
 * `POST /api/v1/auth/demo-login` (strictly restricted to `@demo.lifeline.test` inside
 * `is_demo = TRUE` tenants).
 *
 * Security invariants:
 * - Never bypasses authentication or RBAC.
 * - Authenticated users visiting another role's workspace are STILL sent to `/access-denied`.
 * - Users who explicitly clicked Sign Out in this tab are redirected to `/login` cleanly.
 * - Disabled by default outside explicitly configured synthetic demo environments.
 */
export function ProtectedRoute({ requiredWorkspace, children }: ProtectedRouteProps) {
  const { user, loading, sessionExpired, demoLogin } = useAuth();
  const location = useLocation();
  const params = useParams<{ facilityCode?: string; ambulanceId?: string }>();
  const [autoLoginState, setAutoLoginState] = useState<'idle' | 'checking' | 'done'>('idle');
  const attemptedKeyRef = useRef<string | null>(null);

  const shouldAttemptAutoDemo = Boolean(
    !loading && !user && !sessionExpired && requiredWorkspace && !readAndConsumeSkipFlag()
  );

  const attemptKey = requiredWorkspace
    ? `${requiredWorkspace}:${params.facilityCode ?? ''}:${params.ambulanceId ?? ''}`
    : '';

  useEffect(() => {
    if (!shouldAttemptAutoDemo || !requiredWorkspace) {
      return;
    }
    if (attemptedKeyRef.current === attemptKey) {
      return;
    }
    attemptedKeyRef.current = attemptKey;
    setAutoLoginState('checking');
    const controller = new AbortController();

    (async () => {
      try {
        const modeRes = await apiGet<DemoModeStatus>('/auth/demo-mode', controller.signal);
        if (!modeRes.data?.demoModeEnabled || !modeRes.data?.publicDemoAutoLoginEnabled) {
          if (!controller.signal.aborted) setAutoLoginState('done');
          return;
        }

        const facilityCode = params.facilityCode?.trim() || undefined;
        const ambulanceId = params.ambulanceId?.trim() || undefined;
        let targetEmail: string | undefined;

        if ((requiredWorkspace === 'HOSPITAL' && facilityCode) || (requiredWorkspace === 'AMBULANCE' && ambulanceId)) {
          try {
            const dirRes = await apiGet<{ accounts?: DemoAccountLookupItem[] }>(
              '/auth/demo-accounts',
              controller.signal
            );
            const list = dirRes.data?.accounts ?? [];
            if (requiredWorkspace === 'HOSPITAL' && facilityCode) {
              targetEmail = list.find(
                (a) =>
                  a.workspaceType === 'HOSPITAL' &&
                  a.hospitalFacilityCode?.toUpperCase() === facilityCode.toUpperCase()
              )?.email;
            } else if (requiredWorkspace === 'AMBULANCE' && ambulanceId) {
              targetEmail = list.find(
                (a) =>
                  a.workspaceType === 'AMBULANCE' &&
                  (a.ambulanceCode?.toUpperCase() === ambulanceId.toUpperCase() ||
                    a.ambulanceId === ambulanceId)
              )?.email;
            }
          } catch {
            // Fall through to workspace primary demo account or fail closed cleanly.
          }
        }

        if (controller.signal.aborted) return;

        await demoLogin({
          workspaceType: requiredWorkspace,
          ...(targetEmail ? { email: targetEmail } : {}),
          ...(requiredWorkspace === 'HOSPITAL' && facilityCode
            ? { expectedFacilityCode: facilityCode }
            : {}),
          ...(requiredWorkspace === 'AMBULANCE' && ambulanceId
            ? { expectedAmbulanceId: ambulanceId }
            : {}),
        });
      } catch {
        // Any disabled/denied/network error fails closed to /login.
        if (!controller.signal.aborted) setAutoLoginState('done');
      }
    })();

    return () => {
      controller.abort();
      if (attemptedKeyRef.current === attemptKey) {
        attemptedKeyRef.current = null;
      }
    };
  }, [shouldAttemptAutoDemo, requiredWorkspace, attemptKey, params.facilityCode, params.ambulanceId, demoLogin]);

  if (loading || (shouldAttemptAutoDemo && autoLoginState !== 'done')) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-8">
        <LoadingState
          label={
            loading
              ? 'Verifying authenticated session...'
              : 'Opening synthetic demo workspace...'
          }
        />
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