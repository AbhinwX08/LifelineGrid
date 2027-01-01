import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  fetchRelayVehicleCrewIdentityApi,
  type RelayVehicleCrewIdentityDto,
} from '../services/crew.service';
import {
  deriveWorkspaceTabKey,
  focusOpenerIfMatchesPath,
  reserveAuthenticatedDashboardTab,
  resolveTrustedDashboardRoute,
} from '../utils/open-workspace-tab';
import { LifelineLogo } from '../components/brand/LifelineLogo';

export function RelayCrewSignupPage() {
  const { ambulanceId = '' } = useParams<{ ambulanceId: string }>();
  const [searchParams] = useSearchParams();
  const crewMemberId = searchParams.get('crew');
  const { user, login, demoLogin } = useAuth();

  const [identity, setIdentity] = useState<RelayVehicleCrewIdentityDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [popupBlockedTab, setPopupBlockedTab] = useState<{
    route: string;
    vehicleCode: string;
    email: string;
  } | null>(null);

  const loadIdentity = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await fetchRelayVehicleCrewIdentityApi(ambulanceId, signal, crewMemberId);
        if (signal?.aborted) return;
        setIdentity(data);
        // Prefill strictly the authoritative non-secret crew email returned by the backend.
        // NEVER auto-login, NEVER auto-submit, NEVER redirect automatically.
        setEmail(data.crewDisplayEmail ?? '');
      } catch (err) {
        if (signal?.aborted) return;
        setIdentity(null);
        setLoadError(
          err instanceof Error
            ? err.message
            : `Unable to load crew configuration for ${ambulanceId}.`
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [ambulanceId, crewMemberId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadIdentity(controller.signal);
    return () => controller.abort();
  }, [loadIdentity]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!identity || !identity.crewConfigured || submitLockRef.current) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setSubmitError('Enter the authorized crew account email.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    setPopupBlockedTab(null);

    const dashboardLabel = `RELAY — ${identity.vehicleCode} Cockpit`;
    const targetKey = deriveWorkspaceTabKey(`/relay/ambulance/${encodeURIComponent(identity.vehicleCode)}`);
    // Synchronously reserve (or reuse) Tab 3 inside the user click/submit gesture.
    const reservedTab = reserveAuthenticatedDashboardTab(dashboardLabel, targetKey);

    try {
      let result;
      if (password.length > 0) {
        result = await login(trimmedEmail, password);
        // Verify server-returned account matches the selected vehicle.
        const boundCheck = await fetchRelayVehicleCrewIdentityApi(
          identity.vehicleCode,
          undefined,
          identity.selectedCrewMemberId
        );
        if (!boundCheck.isAuthorizedForCurrentUser) {
          reservedTab.close();
          setSubmitError(
            `Authenticated account ${result.user.email} is not authorized for ${identity.vehicleCode}.`
          );
          return;
        }
      } else if (identity.demoModeEnabled && trimmedEmail.endsWith('@demo.lifeline.test')) {
        result = await demoLogin({
          email: trimmedEmail,
          workspaceType: 'AMBULANCE',
          expectedAmbulanceId: identity.vehicleCode,
          ...(identity.selectedCrewMemberId
            ? { expectedCrewMemberId: identity.selectedCrewMemberId }
            : {}),
        });
      } else {
        reservedTab.close();
        setSubmitError('Enter your account password to sign in.');
        return;
      }

      const targetRoute =
        resolveTrustedDashboardRoute(
          `/relay/ambulance/${encodeURIComponent(identity.vehicleCode)}`,
          'AMBULANCE'
        ) ?? `/relay/ambulance/${encodeURIComponent(identity.vehicleCode)}`;

      const opened = !reservedTab.blocked && reservedTab.navigate(targetRoute);
      setPopupBlockedTab(
        opened
          ? null
          : {
              route: targetRoute,
              vehicleCode: identity.vehicleCode,
              email: result.user.email,
            }
      );
    } catch (err) {
      reservedTab.close();
      setSubmitError(
        err instanceof Error
          ? err.message
          : `Sign-in failed for ${identity.vehicleCode}. Verify credentials and vehicle authorization.`
      );
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-[#fdf8f3] via-[#f7f2ec] to-[#f1ebf8] px-4 py-8 text-[#1a2234]">
      <div className="w-full max-w-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LifelineLogo size={38} />
            <div>
              <p className="font-display text-sm font-extrabold tracking-wide text-[#1a2234]">
                RELAY — Ambulance Crew
              </p>
              <p className="text-[11px] text-[#5b6275]">Prefilled manual sign-in (Tab 2 stays open)</p>
            </div>
          </div>

          <Link
            to="/relay/fleet"
            onClick={(e) => {
              if (focusOpenerIfMatchesPath('/relay/fleet')) {
                e.preventDefault();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e4cbb4] bg-white px-3.5 py-2 text-xs font-bold text-[#7a3706] no-underline hover:border-[#a84e0a]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Fleet Selection
          </Link>
        </div>

        <main id="main-content">
        {loading ? (
          <div
            role="status"
            aria-label="Loading selected vehicle crew configuration"
            className="min-h-[340px] animate-pulse rounded-3xl border border-[#f2d6bd] bg-[#fff4eb]/70 motion-reduce:animate-none"
          />
        ) : loadError || !identity ? (
          <div
            role="alert"
            className="space-y-4 rounded-3xl border border-[#be123c]/35 bg-[#fdebed] p-6 text-sm text-[#881337]"
          >
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Vehicle or crew mapping invalid</span>
            </div>
            <p className="text-xs">{loadError ?? `Ambulance "${ambulanceId}" was not found.`}</p>
            <Link
              to="/relay/fleet"
              className="inline-flex items-center gap-2 rounded-full bg-[#a84e0a] px-4 py-2 text-xs font-bold text-white no-underline hover:bg-[#8c3f07]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Return to Fleet Selection
            </Link>
          </div>
        ) : (
          <div
            style={{ background: 'linear-gradient(140deg, #fff6ee 0%, #fce6d3 100%)' }}
            className="rounded-3xl border border-[#efd0b5] p-6 shadow-[0_18px_36px_-22px_rgba(138,61,6,0.38)]"
          >
            {/* Selected Vehicle & Crew Banner */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#eccab0] pb-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/images/mascots/ambulance-crew.webp"
                  alt=""
                  aria-hidden="true"
                  className="h-16 w-16 shrink-0 rounded-2xl border border-[#f2d6bd] bg-[#fff5eb] object-cover"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f9d8bc] px-2.5 py-0.5 text-[11px] font-bold text-[#8a3d06]">
                      <Ambulance className="h-3.5 w-3.5" aria-hidden="true" />
                      {identity.vehicleCode}
                    </span>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#6e3a10]">
                      {identity.category}
                    </span>
                    {identity.isDemo ? (
                      <span className="rounded-full border border-[#d97706]/35 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#92400e]">
                        DEMO ACCOUNT
                      </span>
                    ) : null}
                  </div>
                  <h1 className="mt-1 font-display text-lg font-extrabold text-[#1a2234]">
                    {identity.categoryDisplayName}
                  </h1>
                  <p className="text-xs text-[#4b5568]">
                    {identity.operatorName.replace(/\s*\[DEMO\]/gi, '')} ·{' '}
                    {(identity.zoneName ?? 'Zone unassigned').replace(/\s*\[DEMO\]/gi, '')}
                  </p>
                </div>
              </div>

              <span className="rounded-full border border-[#e4cbb4] bg-white/85 px-3 py-1 font-mono text-[10px] font-bold text-[#6e3a10]">
                {identity.operationalStatus.replaceAll('_', ' ')} · {identity.trustnetStatus}
              </span>
            </div>

            {popupBlockedTab ? (
              <div
                role="alert"
                data-testid="relay-popup-blocked-fallback"
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b45309]/40 bg-[#fef3e4] p-3.5 text-xs text-[#92400e]"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-bold">
                      Pop-up blocked after sign-in ({popupBlockedTab.email})
                    </p>
                    <p className="mt-0.5">
                      Your session is authenticated and this login tab stayed open. Click below to open your vehicle cockpit.
                    </p>
                  </div>
                </div>
                <a
                  href={popupBlockedTab.route}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPopupBlockedTab(null)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#a84e0a] px-3.5 py-2 text-xs font-bold text-white no-underline hover:bg-[#8c3f07]"
                >
                  <span>Open {popupBlockedTab.vehicleCode} Cockpit</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : null}

            {!popupBlockedTab && user && user.email !== identity.crewDisplayEmail ? (
              <div className="mt-4 rounded-2xl border border-[#b45309]/35 bg-[#fef3e4] px-3.5 py-2.5 text-xs text-[#92400e]">
                Current browser profile session: <strong>{user.email}</strong>. Clicking Sign In updates the shared cookie jar to{' '}
                <strong>{identity.vehicleCode}</strong>. Use separate browser profiles for simultaneous independent crew sessions.
              </div>
            ) : null}

            {!identity.crewConfigured ? (
              <div
                role="alert"
                className="mt-5 space-y-3 rounded-2xl border border-[#be123c]/35 bg-[#fdebed] p-4 text-xs text-[#881337]"
              >
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Missing or Inactive Crew Account Mapping</span>
                </div>
                <p>
                  {identity.blockedReason ??
                    `No active crew account is configured for ${identity.vehicleCode}. Lifeline Grid never reuses another vehicle's account.`}
                </p>
                <Link
                  to="/relay/fleet"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#a84e0a] px-3.5 py-1.5 font-bold text-white no-underline hover:bg-[#8c3f07]"
                >
                  Choose another ambulance
                </Link>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
                <div className="grid gap-3 rounded-2xl border border-[#e7c4a6] bg-white/85 p-3.5 text-xs sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 shrink-0 text-[#a84e0a]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] uppercase text-[#8a6a4e]">Selected Crew</p>
                      <p className="truncate font-bold text-[#1a2234]">
                        {(identity.crewMemberName ?? identity.crewCode ?? 'Configured Crew').replace(
                          /\s*\[DEMO\]/gi,
                          ''
                        )}
                      </p>
                    </div>
                  </div>
                  <div>
                    <p className="font-mono text-[9.5px] uppercase text-[#8a6a4e]">Role &amp; Organization</p>
                    <p className="truncate font-bold text-[#1a2234]">
                      {(identity.crewRole ?? 'AMBULANCE_CREW').replaceAll('_', ' ')} ·{' '}
                      {identity.organizationName.replace(/\s*\[DEMO\]/gi, '')}
                    </p>
                  </div>
                </div>

                {submitError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-[#be123c]/35 bg-[#fdebed] px-3.5 py-2.5 text-xs text-[#881337]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                ) : null}

                <div>
                  <label htmlFor="relay-email" className="block text-xs font-bold text-[#1a2234]">
                    Crew Account Email (Authoritative Backend Mapping)
                  </label>
                  <input
                    id="relay-email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#dfc1a5] bg-white px-3.5 py-2.5 font-mono text-sm text-[#1a2234] focus:border-[#a84e0a] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[#5b6275]">
                    Prefilled for <strong>{identity.vehicleCode}</strong>. You must manually click Sign In to open the dashboard in a third tab.
                  </p>
                </div>

                <div>
                  <label htmlFor="relay-password" className="block text-xs font-bold text-[#1a2234]">
                    Password{' '}
                    {identity.demoModeEnabled ? (
                      <span className="font-normal text-[#5b6275]">
                        (optional for synthetic demo account in non-production mode)
                      </span>
                    ) : null}
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="relay-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        identity.demoModeEnabled
                          ? 'Leave blank for passwordless demo session or enter password'
                          : 'Enter account password'
                      }
                      className="w-full rounded-xl border border-[#dfc1a5] bg-white py-2.5 pr-10 pl-3.5 text-sm text-[#1a2234] placeholder-[#8f7c6b] focus:border-[#a84e0a] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-[#7a6450] hover:text-[#1a2234]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-[#e7d6c5] bg-white/80 px-3 py-2 text-[11px] text-[#4b5568]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#a84e0a]" aria-hidden="true" />
                  <span>
                    Uses HttpOnly cookies, CSRF protection, and server-side vehicle authorization. No passwords or tokens are stored in URLs, localStorage, or sessionStorage.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#a84e0a] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#8c3f07] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {submitting
                      ? `Signing in to ${identity.vehicleCode}…`
                      : `Sign In to RELAY — ${identity.vehicleCode}`}
                  </span>
                </button>
              </form>
            )}
          </div>
        )}
        </main>
      </div>
    </div>
  );
}
