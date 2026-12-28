import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DemoAccountExplorer } from '../components/auth/DemoAccountExplorer';
import {
  DEMO_ACCESS_PASSWORD,
  DEMO_ACCOUNTS_CATALOG,
  matchesWorkspaceAccount,
  type DemoAccountEntry,
} from '../config/demo-accounts';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/http-client';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  getAuthorizedWorkspaceSummary,
  isSafeInternalRoute,
  parseWorkspaceParam,
  resolvePostLoginRedirect,
  type PostLoginResolution,
} from '../utils/workspace-context';

function mapLoginErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'UNAUTHORIZED' || err.statusCode === 401) {
      return 'Email or password is incorrect.';
    }
    if (err.code === 'SESSION_EXPIRED') {
      return 'Your session has expired. Please sign in again.';
    }
    if (err.code === 'NETWORK_ERROR' || err.statusCode === 0 || err.statusCode >= 502) {
      return 'Unable to connect to the demo server. Please retry.';
    }
    return err.message;
  }
  return 'Unable to connect to the demo server. Please retry.';
}

export function LoginPage() {
  const { login, switchWorkspace, sessionExpired: contextSessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const selectedWorkspace = parseWorkspaceParam(searchParams);
  const navState = (location.state as { from?: unknown; sessionExpired?: unknown } | null) ?? null;
  const showSessionExpired = Boolean(navState?.sessionExpired || contextSessionExpired);
  const rawFrom = typeof navState?.from === 'string' ? navState.from : null;
  const safeFrom =
    rawFrom &&
    isSafeInternalRoute(rawFrom) &&
    !rawFrom.startsWith('/login') &&
    !rawFrom.startsWith('/access-denied')
      ? rawFrom
      : null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<{
    resolution: PostLoginResolution;
    authorizedSummary: string;
    primaryLabel: string;
  } | null>(null);

  useEffect(() => {
    setMismatch(null);
    setError(null);
  }, [selectedWorkspace?.type]);

  function fillDemoAccount(account: DemoAccountEntry, withPassword = true) {
    setEmail(account.email);
    if (withPassword) {
      setPassword(DEMO_ACCESS_PASSWORD);
    }
    setError(null);
    setMismatch(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMismatch(null);
    setSubmitting(true);

    const trimmedEmail = email.trim();

    try {
      const result = await login(trimmedEmail, password);
      const resolution = resolvePostLoginRedirect(result, selectedWorkspace);
      if (resolution.mismatchMessage) {
        const summary = getAuthorizedWorkspaceSummary(result.user.memberships);
        const authorizedSummary =
          summary.labels.length > 0
            ? `This account belongs to the ${summary.labels.join(' and ')}.`
            : 'This account has no matching authorization for the selected workspace.';
        setMismatch({
          resolution,
          authorizedSummary,
          primaryLabel: summary.primaryLabel,
        });
        return;
      }

      // If a multi-role user signed in from /login?workspace=..., switch server session automatically.
      if (selectedWorkspace) {
        const matchedMembership = result.user.memberships.find(
          (m) => m.workspaceType === selectedWorkspace.type
        );
        if (matchedMembership && result.user.activeWorkspace !== matchedMembership.workspaceType) {
          const switchedRoute = await switchWorkspace(
            matchedMembership.workspaceType,
            matchedMembership.organizationId ?? undefined
          );
          navigate(switchedRoute, { replace: true });
          return;
        }
        if (matchedMembership) {
          navigate(matchedMembership.route, { replace: true });
          return;
        }
      }

      if (safeFrom) {
        const authorizedForFrom = result.user.memberships.find(
          (m) => safeFrom === m.route || safeFrom.startsWith(`${m.route}/`) || safeFrom.startsWith(`${m.route}?`)
        );
        if (authorizedForFrom) {
          if (authorizedForFrom.workspaceType !== result.user.activeWorkspace) {
            await switchWorkspace(
              authorizedForFrom.workspaceType,
              authorizedForFrom.organizationId ?? undefined
            );
          }
          navigate(safeFrom, { replace: true });
          return;
        }
      }

      navigate(resolution.targetRoute, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'ACCOUNT_PENDING_APPROVAL') {
          navigate('/pending-approval', { replace: true });
          return;
        }
        if (err.code === 'ACCOUNT_SUSPENDED') {
          navigate('/suspended', { replace: true });
          return;
        }
      }
      setError(mapLoginErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const primaryQuickAccount = selectedWorkspace
    ? DEMO_ACCOUNTS_CATALOG.find(
        (acct) => acct.workspace === selectedWorkspace.type && acct.isPrimary
      ) ?? DEMO_ACCOUNTS_CATALOG.find((acct) => matchesWorkspaceAccount(acct, selectedWorkspace.type))
    : null;

  return (
    <div className="grid w-full min-h-[calc(100svh-4rem)] lg:grid-cols-2 lg:items-stretch">
      {/* LEFT HALF (50% Desktop) — Dedicated Authentication Area */}
      <section
        aria-label="Sign in to Lifeline Grid"
        className="lg-form-surface flex min-w-0 flex-col items-center justify-center bg-white px-5 py-10 sm:px-10 lg:justify-start lg:border-r lg:border-[#e6e1f2] lg:px-12 lg:py-0 xl:px-16"
      >
        <div className="w-full max-w-[440px] lg:sticky lg:top-[69px] lg:flex lg:min-h-[calc(100svh-69px)] lg:flex-col lg:justify-center lg:py-8">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral" label="HttpOnly Cookie + CSRF" />
            {selectedWorkspace ? (
              <StatusBadge tone="healthy" label={selectedWorkspace.label} />
            ) : null}
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--color-navy)] sm:text-[1.9rem]">
            {selectedWorkspace ? `Sign in to your ${selectedWorkspace.label}` : 'Sign in to Lifeline Grid'}
          </h1>
          {selectedWorkspace ? (
            <div
              role="note"
              aria-label="Selected workspace context"
              className="mt-3 flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-teal)]/35 bg-[var(--color-teal-soft)] p-3.5 text-sm text-[var(--color-teal-ink)]"
            >
              <Building2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold">You selected the {selectedWorkspace.label}</p>
                <p className="mt-1 text-[13px] leading-relaxed">{selectedWorkspace.description}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                  {primaryQuickAccount ? (
                    <button
                      type="button"
                      onClick={() => fillDemoAccount(primaryQuickAccount, true)}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[var(--color-slate)]"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Fill {selectedWorkspace.label} Demo Credentials</span>
                    </button>
                  ) : null}
                  <Link
                    to="/login"
                    className="text-xs font-semibold underline underline-offset-2 hover:text-[var(--color-navy)]"
                  >
                    Use standard sign-in instead
                  </Link>
                </div>
              </div>
            </div>
          ) : null}
          <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Your authorized workspace is determined strictly by server-verified memberships and roles.
          </p>

          {showSessionExpired ? (
            <div
              role="status"
              aria-label="Session expired notice"
              className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] p-3.5 text-sm text-[var(--color-amber-ink)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Your session has expired. Please sign in again.</span>
            </div>
          ) : null}

          {mismatch ? (
            <div
              role="alert"
              className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] p-4 text-sm text-[var(--color-amber-ink)]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-bold">{mismatch.resolution.mismatchMessage}</p>
                  <p className="mt-1 font-semibold">{mismatch.authorizedSummary}</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Selecting a workspace in the URL cannot override server-verified account roles.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(mismatch.resolution.targetRoute, { replace: true })}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-3.5 py-2 text-sm font-bold text-white hover:bg-[var(--color-slate)]"
              >
                <span>Continue to {mismatch.primaryLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-bold text-[var(--color-navy)]">
                Work or account email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={(e) => setEmail(e.target.value.trim())}
                placeholder="name@demo.lifeline.test"
                className="mt-1.5 min-h-[46px] w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white px-3.5 py-2.5 text-base text-[var(--color-ink)]"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-bold text-[var(--color-navy)]">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter account password"
                  className="min-h-[46px] w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white px-3.5 py-2.5 pr-11 text-base text-[var(--color-ink)]"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3.5 text-[var(--color-ink-muted)] hover:text-[var(--color-navy)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-coral)]/40 bg-[var(--color-coral-soft)] p-3.5 text-sm font-medium text-[var(--color-coral-ink)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-3 text-base font-bold text-white transition-colors hover:bg-[var(--color-slate)] disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Authenticating...' : 'Sign In'}</span>
            </button>
          </form>

          <div className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-amber)]/40 bg-[var(--color-amber-soft)] p-3.5 text-xs leading-relaxed text-[var(--color-amber-ink)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Prototype demonstration system only. Not a replacement for contacting official emergency services.
            </span>
          </div>
        </div>
      </section>

      {/* RIGHT HALF (50% Desktop) — Complete Mascot Experience */}
      <DemoAccountExplorer
        selectedWorkspace={selectedWorkspace}
        activeEmail={email}
        onUseAccount={(acct) => fillDemoAccount(acct, true)}
      />
    </div>
  );
}
