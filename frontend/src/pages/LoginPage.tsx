import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DemoAccountExplorer } from '../components/auth/DemoAccountExplorer';
import {
  DemoCredentialsPanel,
  type DemoDirectoryAccount,
} from '../components/auth/DemoCredentialsPanel';
import {
  DEMO_ACCESS_PASSWORD,
  DEMO_ACCOUNTS_CATALOG,
  isDemoQuickFillEnabled,
  matchesWorkspaceAccount,
  type DemoAccountEntry,
} from '../config/demo-accounts';
import { useAuth } from '../context/AuthContext';
import { apiGet, ApiClientError } from '../services/http-client';
import { StatusBadge } from '../components/ui/StatusBadge';
import type { WorkspaceType } from '../types/auth';
import {
  deriveWorkspaceTabKey,
  openWorkspaceInNewTab,
  reserveAuthenticatedDashboardTab,
  resolveTrustedDashboardRoute,
  TRUSTED_WORKSPACE_ROUTES,
} from '../utils/open-workspace-tab';
import {
  getAuthorizedWorkspaceSummary,
  isSafeInternalRoute,
  parseWorkspaceParam,
  resolvePostLoginRedirect,
  type PostLoginResolution,
} from '../utils/workspace-context';

const WORKSPACE_ASSISTANT_LABEL: Record<WorkspaceType, string> = {
  PATIENT: 'MIRA',
  DISPATCHER: 'VECTOR',
  AMBULANCE: 'RELAY',
  HOSPITAL: 'HAVEN',
  CLINICIAN: 'CLARITY',
  ADMIN: 'SENTINEL',
};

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
  const { user, login, demoLogin, switchWorkspace, sessionExpired: contextSessionExpired } = useAuth();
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
  const submitLockRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<{
    resolution: PostLoginResolution;
    authorizedSummary: string;
    primaryLabel: string;
  } | null>(null);
  const [popupBlockedLaunch, setPopupBlockedLaunch] = useState<{
    route: string;
    label: string;
    email: string;
  } | null>(null);
  const [serverDemoEnabled, setServerDemoEnabled] = useState<boolean>(isDemoQuickFillEnabled());
  const [oneClickDemoSupported, setOneClickDemoSupported] = useState<boolean>(false);
  const [publicAutoLoginEnabled, setPublicAutoLoginEnabled] = useState<boolean>(false);
  const [autoLaunching, setAutoLaunching] = useState<boolean>(false);
  const autoLaunchAttemptedRef = useRef<string | null>(null);
  const [openingEmail, setOpeningEmail] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiGet<{
      demoModeEnabled?: boolean;
      oneClickDemoLoginSupported?: boolean;
      publicDemoAutoLoginEnabled?: boolean;
    }>('/auth/demo-mode', controller.signal)
      .then((res) => {
        const enabled = Boolean(res.data?.demoModeEnabled);
        setServerDemoEnabled(enabled);
        setOneClickDemoSupported(Boolean(res.data?.oneClickDemoLoginSupported));
        setPublicAutoLoginEnabled(
          enabled && Boolean(res.data?.publicDemoAutoLoginEnabled)
        );
      })
      .catch(() => {
        setServerDemoEnabled(false);
        setOneClickDemoSupported(false);
        setPublicAutoLoginEnabled(false);
      });
    return () => controller.abort();
  }, []);

  // When PUBLIC_DEMO_AUTO_LOGIN=true is explicitly enabled on the backend, visiting
  // /login?workspace=<TYPE> immediately issues a real server-verified HttpOnly demo
  // session and navigates into that workspace without stopping on the login form.
  // Plain /login (no workspace query) still renders the full Sign-In form & Demo Access Center.
  useEffect(() => {
    if (!publicAutoLoginEnabled || !selectedWorkspace || showSessionExpired) return;
    let skipped = false;
    try {
      skipped = window.sessionStorage.getItem('lg_skip_auto_demo_once') === '1';
    } catch {
      skipped = false;
    }
    if (skipped) return;

    const key = selectedWorkspace.type;
    if (autoLaunchAttemptedRef.current === key) return;
    autoLaunchAttemptedRef.current = key;
    setAutoLaunching(true);
    setDemoNotice(`Opening ${WORKSPACE_ASSISTANT_LABEL[key]} synthetic demo workspace…`);

    let cancelled = false;
    (async () => {
      try {
        const result = await demoLogin({ workspaceType: key });
        if (cancelled) return;
        const target =
          resolveTrustedDashboardRoute(result.redirectTo, key) ??
          TRUSTED_WORKSPACE_ROUTES[key];
        navigate(target, { replace: true });
      } catch (err) {
        if (cancelled) return;
        setAutoLaunching(false);
        setDemoNotice(null);
        setError(mapLoginErrorMessage(err));
      }
    })();

    return () => {
      cancelled = true;
      if (autoLaunchAttemptedRef.current === key) {
        autoLaunchAttemptedRef.current = null;
      }
    };
  }, [publicAutoLoginEnabled, selectedWorkspace?.type, showSessionExpired, demoLogin, navigate]);

  const primaryQuickAccount = selectedWorkspace
    ? DEMO_ACCOUNTS_CATALOG.find(
        (acct) => acct.workspace === selectedWorkspace.type && acct.isPrimary
      ) ?? DEMO_ACCOUNTS_CATALOG.find((acct) => matchesWorkspaceAccount(acct, selectedWorkspace.type))
    : null;

  const prefilledForKeyRef = useRef<string | null>(null);

  // Automatically prefill the role-specific synthetic demo email when a dashboard card opens
  // /login?workspace=<TYPE> in a new tab. Tracks the prefilled workspace key so a manual
  // Sign In attempt (including a role mismatch) never wipes its own inline alert or edits.
  // Never auto-submits, never auto-authenticates, and never places passwords or tokens in URLs.
  useEffect(() => {
    const key = selectedWorkspace && serverDemoEnabled && primaryQuickAccount
      ? `${selectedWorkspace.type}:${primaryQuickAccount.email}`
      : null;

    if (!key || !selectedWorkspace || !primaryQuickAccount) {
      prefilledForKeyRef.current = null;
      setDemoNotice(null);
      return;
    }

    if (prefilledForKeyRef.current === key) {
      return;
    }

    prefilledForKeyRef.current = key;
    setMismatch(null);
    setError(null);
    setPopupBlockedLaunch(null);
    setEmail(primaryQuickAccount.email);
    setPassword('');
    setDemoNotice(
      user && user.email.toLowerCase() !== primaryQuickAccount.email.toLowerCase()
        ? `DEMO ACCOUNT prefilled for ${WORKSPACE_ASSISTANT_LABEL[selectedWorkspace.type]} (${selectedWorkspace.label}). Note: signing in switches the shared cookie session from ${user.email} on this browser origin.`
        : `DEMO ACCOUNT prefilled for ${WORKSPACE_ASSISTANT_LABEL[selectedWorkspace.type]} (${selectedWorkspace.label}). Review the details and manually click Sign In to open the dashboard in a new tab.`
    );
  }, [selectedWorkspace?.type, serverDemoEnabled, primaryQuickAccount?.email]);

  async function handleSelectWorkspaceAccount(account: DemoAccountEntry) {
    if (openingEmail || submitLockRef.current) return;
    setError(null);
    setMismatch(null);
    setPopupBlockedLaunch(null);
    setDemoNotice(null);

    // Primary Ambulance Crew card routes through the dynamic fleet & crew selection screen
    // instead of silently defaulting to AMB-C3 (crew.c3@demo.lifeline.test).
    if (account.workspace === 'AMBULANCE' && account.isPrimary) {
      const opened = openWorkspaceInNewTab('/relay/fleet', 'relay:fleet');
      if (!opened) {
        setPopupBlockedLaunch({
          route: '/relay/fleet',
          label: 'RELAY Fleet & Crew Selection',
          email: 'Select your ambulance & crew option',
        });
      }
      return;
    }

    // Primary Hospital card routes through the dynamic 6-hospital facility directory
    // instead of silently forcing every user into Northgate.
    if (account.workspace === 'HOSPITAL' && account.isPrimary) {
      const opened = openWorkspaceInNewTab('/hospital/directory', 'hospital:directory');
      if (!opened) {
        setPopupBlockedLaunch({
          route: '/hospital/directory',
          label: 'HAVEN Multi-Hospital Directory',
          email: 'Select a registered hospital facility',
        });
      }
      return;
    }

    // Non-production, server-verified one-click demo session (zero passwords exposed in frontend).
    // Opens (or focuses if already open) the authenticated dashboard tab silently.
    if (oneClickDemoSupported) {
      submitLockRef.current = true;
      setOpeningEmail(account.email);
      setEmail(account.email);
      setDemoNotice(`Initializing secure ${account.roleLabel} session…`);
      const targetKey = deriveWorkspaceTabKey(account.route);
      const reservedTab = reserveAuthenticatedDashboardTab(account.roleLabel, targetKey);
      try {
        const result = await demoLogin({
          email: account.email,
          workspaceType: account.route === '/select-workspace' ? undefined : account.workspace,
        });
        const trustedRoute =
          resolveTrustedDashboardRoute(
            result.redirectTo,
            account.route === '/select-workspace' ? null : account.workspace
          ) ?? '/select-workspace';
        const opened = !reservedTab.blocked && reservedTab.navigate(trustedRoute);
        setDemoNotice(null);
        setPopupBlockedLaunch(
          opened
            ? null
            : {
                route: trustedRoute,
                label: account.roleLabel,
                email: result.user.email,
              }
        );
        return;
      } catch (err) {
        reservedTab.close();
        if (err instanceof ApiClientError) {
          if (err.code === 'ACCOUNT_PENDING_APPROVAL') {
            setDemoNotice(null);
            setError('This demo account is pending organizational approval.');
            return;
          }
          if (err.code === 'ACCOUNT_SUSPENDED') {
            setDemoNotice(null);
            setError('This demo account is suspended or inactive.');
            return;
          }
        }
        setDemoNotice(null);
        setError(mapLoginErrorMessage(err));
        return;
      } finally {
        setOpeningEmail(null);
        submitLockRef.current = false;
      }
    }

    // If already authenticated and authorized for this workspace, open or focus its tab silently!
    if (user) {
      const matched = user.memberships.find((m) => m.workspaceType === account.workspace);
      if (matched) {
        const targetKey = deriveWorkspaceTabKey(matched.route);
        const reservedTab = reserveAuthenticatedDashboardTab(account.roleLabel, targetKey);
        try {
          let target = matched.route;
          if (user.activeWorkspace !== matched.workspaceType) {
            target = await switchWorkspace(
              matched.workspaceType,
              matched.organizationId ?? undefined
            );
          }
          const trustedRoute =
            resolveTrustedDashboardRoute(target, matched.workspaceType) ?? matched.route;
          const opened = !reservedTab.blocked && reservedTab.navigate(trustedRoute);
          setPopupBlockedLaunch(
            opened
              ? null
              : {
                  route: trustedRoute,
                  label: account.roleLabel,
                  email: user.email,
                }
          );
        } catch (err) {
          reservedTab.close();
          setError(mapLoginErrorMessage(err));
        }
        return;
      }
      setError(
        `You are currently signed in as ${user.email}, which is not authorized for ${account.roleLabel}. Sign out first to switch accounts.`
      );
      return;
    }

    if (!serverDemoEnabled) {
      setDemoNotice(
        `Demo quick access is disabled in this environment. Sign in with an authorized ${account.roleLabel} account or administrator invitation.`
      );
      return;
    }

    setEmail(account.email);
    setPassword(DEMO_ACCESS_PASSWORD || '');
    setDemoNotice(
      `Demo email filled for ${account.roleLabel}. Enter your environment DEMO_SEED_PASSWORD and click Sign In to open ${account.route}.`
    );
    const pwdEl = document.getElementById('password');
    if (pwdEl) {
      if (window.innerWidth < 1024) {
        pwdEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      pwdEl.focus({ preventScroll: true });
    }
  }

  function fillDemoAccount(account: DemoAccountEntry, withPassword = false) {
    if (oneClickDemoSupported) {
      void handleSelectWorkspaceAccount(account);
      return;
    }
    if (!serverDemoEnabled) {
      setDemoNotice(
        `Demo quick access is disabled in this environment. Sign in with an authorized ${account.roleLabel} account.`
      );
      return;
    }
    setEmail(account.email);
    if (withPassword && DEMO_ACCESS_PASSWORD) {
      setPassword(DEMO_ACCESS_PASSWORD);
    } else {
      setPassword('');
    }
    setError(null);
    setMismatch(null);
    setDemoNotice(
      `Demo email filled for ${account.roleLabel}. Enter your environment DEMO_SEED_PASSWORD and click Sign In to open ${account.route}.`
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Synchronous re-entry lock prevents double-clicking Sign In from opening duplicate tabs
    // or firing duplicate authentication requests.
    if (submitLockRef.current) return;
    submitLockRef.current = true;

    setError(null);
    setMismatch(null);
    setPopupBlockedLaunch(null);
    setSubmitting(true);

    const trimmedEmail = email.trim();
    const isSyntheticDemoEmail = trimmedEmail.toLowerCase().endsWith('@demo.lifeline.test');
    const useManualDemoSession =
      oneClickDemoSupported && isSyntheticDemoEmail && password.length === 0;
    const dashboardLabel = selectedWorkspace
      ? `${WORKSPACE_ASSISTANT_LABEL[selectedWorkspace.type]} — ${selectedWorkspace.label}`
      : 'Dashboard';
    const expectedTabKey = selectedWorkspace
      ? deriveWorkspaceTabKey(TRUSTED_WORKSPACE_ROUTES[selectedWorkspace.type])
      : safeFrom
        ? deriveWorkspaceTabKey(safeFrom)
        : undefined;

    // Synchronously reserve (or reuse) the destination tab INSIDE the user click/submit gesture
    // so modern browsers allow opening/focusing the dashboard tab after async auth completes.
    const reservedTab = reserveAuthenticatedDashboardTab(dashboardLabel, expectedTabKey);

    try {
      const result = useManualDemoSession
        ? await demoLogin({
            email: trimmedEmail,
            workspaceType: selectedWorkspace?.type,
          })
        : await login(trimmedEmail, password);
      const resolution = resolvePostLoginRedirect(result, selectedWorkspace);
      if (resolution.mismatchMessage) {
        // Role mismatch: close the reserved blank tab immediately and NEVER navigate it.
        reservedTab.close();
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

      let resolvedCandidate = resolution.targetRoute;

      // If a multi-role user signed in from /login?workspace=..., switch server session automatically.
      if (selectedWorkspace) {
        const matchedMembership = result.user.memberships.find(
          (m) => m.workspaceType === selectedWorkspace.type
        );
        if (matchedMembership && result.user.activeWorkspace !== matchedMembership.workspaceType) {
          resolvedCandidate = await switchWorkspace(
            matchedMembership.workspaceType,
            matchedMembership.organizationId ?? undefined
          );
        } else if (matchedMembership) {
          resolvedCandidate = matchedMembership.route;
        }
      } else if (safeFrom) {
        const authorizedForFrom = result.user.memberships.find(
          (m) =>
            safeFrom === m.route ||
            safeFrom.startsWith(`${m.route}/`) ||
            safeFrom.startsWith(`${m.route}?`)
        );
        if (authorizedForFrom) {
          if (authorizedForFrom.workspaceType !== result.user.activeWorkspace) {
            await switchWorkspace(
              authorizedForFrom.workspaceType,
              authorizedForFrom.organizationId ?? undefined
            );
          }
          resolvedCandidate = safeFrom;
        }
      }

      const trustedRoute = resolveTrustedDashboardRoute(
        resolvedCandidate,
        selectedWorkspace?.type ?? null
      );
      if (!trustedRoute) {
        reservedTab.close();
        setError('Unable to resolve a trusted internal dashboard route for this account.');
        return;
      }

      // Navigate (or focus if already open) the dashboard tab silently!
      const opened = !reservedTab.blocked && reservedTab.navigate(trustedRoute);
      setPopupBlockedLaunch(
        opened
          ? null
          : {
              route: trustedRoute,
              label: dashboardLabel,
              email: result.user.email,
            }
      );
    } catch (err) {
      // Failed auth: close the reserved blank tab immediately and show inline error on Tab 2.
      reservedTab.close();
      if (err instanceof ApiClientError) {
        if (err.code === 'ACCOUNT_PENDING_APPROVAL') {
          setError('Your account is pending organizational approval.');
          return;
        }
        if (err.code === 'ACCOUNT_SUSPENDED') {
          setError('This account is suspended or inactive.');
          return;
        }
      }
      setError(mapLoginErrorMessage(err));
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }

  async function handleDirectDemoAccountLogin(account: DemoDirectoryAccount) {
    if (openingEmail || submitLockRef.current) return;
    setError(null);
    setMismatch(null);
    setPopupBlockedLaunch(null);
    setDemoNotice(null);

    submitLockRef.current = true;
    setOpeningEmail(account.email);
    setEmail(account.email);
    setDemoNotice(`Initializing secure ${account.displayName} session…`);
    const targetKey = deriveWorkspaceTabKey(account.route);
    const reservedTab = reserveAuthenticatedDashboardTab(account.displayName, targetKey);
    try {
      const result = await demoLogin({
        email: account.email,
        workspaceType: account.allWorkspaces.length > 1 ? undefined : account.workspaceType,
        ...(account.workspaceType === 'HOSPITAL' && account.hospitalFacilityCode
          ? { expectedFacilityCode: account.hospitalFacilityCode }
          : {}),
        ...(account.workspaceType === 'AMBULANCE' && account.ambulanceCode
          ? { expectedAmbulanceId: account.ambulanceCode }
          : {}),
      });
      let targetRoute = account.route;
      if (account.allWorkspaces.length > 1) {
        targetRoute = '/select-workspace';
      } else if (account.workspaceType === 'HOSPITAL' && account.hospitalFacilityCode) {
        targetRoute = `/hospital/${account.hospitalFacilityCode}`;
      } else if (account.workspaceType === 'AMBULANCE' && account.ambulanceCode) {
        targetRoute = `/relay/ambulance/${account.ambulanceCode}`;
      } else {
        targetRoute = result.redirectTo;
      }
      const trustedRoute =
        resolveTrustedDashboardRoute(
          targetRoute,
          account.allWorkspaces.length > 1 ? null : account.workspaceType
        ) ?? '/select-workspace';
      const opened = !reservedTab.blocked && reservedTab.navigate(trustedRoute);
      setDemoNotice(null);
      setPopupBlockedLaunch(
        opened
          ? null
          : {
              route: trustedRoute,
              label: account.displayName,
              email: result.user.email,
            }
      );
    } catch (err) {
      reservedTab.close();
      setDemoNotice(null);
      setError(mapLoginErrorMessage(err));
    } finally {
      setOpeningEmail(null);
      submitLockRef.current = false;
    }
  }

  const canUseDemoSubmit =
    oneClickDemoSupported && email.trim().toLowerCase().endsWith('@demo.lifeline.test') && password.length === 0;
  const selectedAssistant = selectedWorkspace
    ? WORKSPACE_ASSISTANT_LABEL[selectedWorkspace.type]
    : null;
  const showDemoCredentials =
    serverDemoEnabled || import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true';

  if (autoLaunching && selectedWorkspace) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-[#5b3dad]">
          PUBLIC SYNTHETIC DEMO MODE
        </p>
        <p className="text-lg font-extrabold text-[var(--color-navy)]">
          Opening {WORKSPACE_ASSISTANT_LABEL[selectedWorkspace.type]} — {selectedWorkspace.label}…
        </p>
        <p className="text-xs text-[var(--color-ink-muted)]">
          Establishing a real server-verified synthetic demo session cookie.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="grid w-full min-h-[calc(100svh-4rem)] lg:grid-cols-2 lg:items-stretch">
      {/* LEFT HALF (50% Desktop) — Dedicated Authentication Area */}
      <section
        aria-label="Sign in to Lifeline Grid"
        className="lg-form-surface flex min-w-0 flex-col items-center justify-center bg-white px-5 py-10 sm:px-10 lg:justify-start lg:border-r lg:border-[#e6e1f2] lg:px-12 lg:py-0 xl:px-16"
      >
        <div className="w-full max-w-[440px] lg:sticky lg:top-[69px] lg:flex lg:min-h-[calc(100svh-69px)] lg:flex-col lg:justify-center lg:py-8">
          {selectedWorkspace ? (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge
                tone="healthy"
                label={`${selectedAssistant ? `${selectedAssistant} · ` : ''}${selectedWorkspace.label}`}
              />
              {serverDemoEnabled && primaryQuickAccount ? (
                <span className="rounded-full border border-[#7652c8]/40 bg-[#f4f0fd] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-[#4e3199]">
                  DEMO ACCOUNT
                </span>
              ) : null}
            </div>
          ) : null}
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-navy)] sm:text-[1.9rem]">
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
                  {serverDemoEnabled && primaryQuickAccount ? (
                    <button
                      type="button"
                      disabled={Boolean(openingEmail)}
                      onClick={() => fillDemoAccount(primaryQuickAccount, false)}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[var(--color-slate)] disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {oneClickDemoSupported
                          ? openingEmail === primaryQuickAccount.email
                            ? `Opening ${selectedWorkspace.label}…`
                            : `Open ${selectedWorkspace.label}`
                          : `Fill ${selectedWorkspace.label} Demo Email`}
                      </span>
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
            This is a <strong>synthetic-data demonstration environment</strong>, not a real
            healthcare or emergency service. Enter only a fictional{' '}
            <span className="font-mono text-xs">@demo.lifeline.test</span> demo account from the
            Demo Access Center below — do <strong>not</strong> enter real patient information,
            personal passwords, or live emergency credentials. Sessions use server-verified
            HttpOnly cookies and CSRF protection.{' '}
            <Link
              to="/trust"
              className="font-semibold text-[var(--color-navy)] underline underline-offset-2"
            >
              About this demo
            </Link>
          </p>

          {user ? (
            <div
              role="status"
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-teal)]/40 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]"
            >
              <span>
                Signed in as <strong>{user.email}</strong> ({user.activeWorkspace}).
              </span>
              <button
                type="button"
                onClick={() => {
                  const activeMembership =
                    user.memberships.find((m) => m.workspaceType === user.activeWorkspace) ??
                    user.memberships[0];
                  const target =
                    resolveTrustedDashboardRoute(
                      activeMembership?.route ?? '/select-workspace',
                      activeMembership?.workspaceType ?? null
                    ) ?? '/select-workspace';
                  const opened = openWorkspaceInNewTab(target);
                  setPopupBlockedLaunch(
                    opened
                      ? null
                      : {
                          route: target,
                          label: activeMembership?.workspaceType
                            ? `${WORKSPACE_ASSISTANT_LABEL[activeMembership.workspaceType]} Dashboard`
                            : 'Dashboard',
                          email: user.email,
                        }
                  );
                }}
                className="cursor-pointer rounded bg-[var(--color-navy)] px-2.5 py-1 font-bold text-white hover:bg-[var(--color-slate)]"
              >
                Open Dashboard
              </button>
            </div>
          ) : null}

          {demoNotice ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 rounded-[var(--radius-md)] border border-[#7652c8]/35 bg-[#f4f0fd] p-3 text-xs font-medium text-[#3f267d]"
            >
              {demoNotice}
            </div>
          ) : null}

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

          {popupBlockedLaunch ? (
            <div
              role="alert"
              data-testid="dashboard-popup-blocked-fallback"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-amber)]/60 bg-[var(--color-amber-soft)] p-3.5 text-xs text-[var(--color-amber-ink)]"
            >
              <div className="flex min-w-0 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-bold">
                    Pop-up blocked after sign-in ({popupBlockedLaunch.email})
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    Your session is authenticated and this login tab remained open. Open your dashboard in a new tab or directly in this tab.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={popupBlockedLaunch.route}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPopupBlockedLaunch(null)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-2 text-xs font-bold text-white no-underline hover:bg-[var(--color-slate)]"
                >
                  <span>Open {popupBlockedLaunch.label}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const route = popupBlockedLaunch.route;
                    setPopupBlockedLaunch(null);
                    navigate(route);
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-navy)] bg-white px-3 py-2 text-xs font-bold text-[var(--color-navy)] hover:bg-[#f2f5f9]"
                >
                  <span>Open in this tab</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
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
                onClick={() => {
                  const target = resolveTrustedDashboardRoute(mismatch.resolution.targetRoute, null);
                  if (!target) return;
                  const opened = openWorkspaceInNewTab(target);
                  setPopupBlockedLaunch(
                    opened
                      ? null
                      : {
                          route: target,
                          label: mismatch.primaryLabel,
                          email: email.trim(),
                        }
                  );
                }}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-3.5 py-2 text-sm font-bold text-white hover:bg-[var(--color-slate)]"
              >
                <span>Continue to {mismatch.primaryLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {selectedWorkspace && serverDemoEnabled ? (
            <p
              role="note"
              className="mt-3 rounded-[var(--radius-md)] border border-[#d7e3ee] bg-[#f4f8fc] px-3 py-2 text-[11.5px] leading-relaxed text-[#395066]"
            >
              <strong>Multi-tab note:</strong> Auth sessions use XSS-safe HttpOnly cookies shared per browser origin. For simultaneous independent accounts across all six tabs, use separate browser profiles or incognito windows.
            </p>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="email"
                className="inline-block text-[15px] font-extrabold tracking-tight text-[#101c2c] underline decoration-[#5b3dad]/80 decoration-2 underline-offset-4"
              >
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
              <label
                htmlFor="password"
                className="inline-block text-[15px] font-extrabold tracking-tight text-[#101c2c] underline decoration-[#5b3dad]/80 decoration-2 underline-offset-4"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required={!canUseDemoSubmit}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    canUseDemoSubmit
                      ? 'Optional for local demo account (server-verified)'
                      : 'Enter account password'
                  }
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
              className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] bg-gradient-to-r from-[#5b3dad] to-[#44338c] px-4 py-3 text-base font-bold text-white shadow-[0_12px_24px_-12px_rgba(91,61,173,0.75)] transition-[filter,transform,box-shadow,opacity] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7652c8] focus-visible:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Authenticating...'
                  : canUseDemoSubmit && selectedAssistant
                    ? `Sign In to ${selectedAssistant} Dashboard`
                    : 'Sign In'}
              </span>
            </button>
          </form>
        </div>
      </section>

      {/* RIGHT HALF (50% Desktop) — Complete Mascot Experience */}
      <DemoAccountExplorer
        selectedWorkspace={selectedWorkspace}
        activeEmail={email}
        openingEmail={openingEmail}
        oneClickDemoSupported={oneClickDemoSupported}
        authorizedWorkspaces={user?.memberships.map((m) => m.workspaceType) ?? []}
        demoQuickFillEnabled={serverDemoEnabled}
        onUseAccount={(acct) => void handleSelectWorkspaceAccount(acct)}
      />
      </div>

      {/* FULL-WIDTH DEMO ACCESS CENTER — Live DB-synced inventory of every account, hospital & ambulance */}
      <DemoCredentialsPanel
        visible={showDemoCredentials}
        oneClickDemoSupported={oneClickDemoSupported}
        openingEmail={openingEmail}
        currentUser={user}
        onFillCredentials={(em, pw) => {
          setEmail(em);
          if (pw) setPassword(pw);
          setError(null);
          setMismatch(null);
          setDemoNotice(
            pw
              ? `Demo credentials filled for ${em}. Click Sign In to open the dashboard.`
              : `Demo email filled for ${em}. Enter your environment DEMO_SEED_PASSWORD and click Sign In.`
          );
          const pwdEl = document.getElementById('password');
          if (pwdEl) {
            pwdEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            pwdEl.focus({ preventScroll: true });
          }
        }}
        onDirectDemoLogin={(acct) => void handleDirectDemoAccountLogin(acct)}
        onOpenAuthorizedDashboard={(acct) => {
          const trustedRoute =
            resolveTrustedDashboardRoute(
              acct.route,
              acct.allWorkspaces.length > 1 ? null : acct.workspaceType
            ) ?? '/select-workspace';
          const opened = openWorkspaceInNewTab(trustedRoute);
          setPopupBlockedLaunch(
            opened
              ? null
              : {
                  route: trustedRoute,
                  label: acct.displayName,
                  email: acct.email,
                }
          );
        }}
      />
    </div>
  );
}
