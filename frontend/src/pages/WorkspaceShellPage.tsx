import { Inbox, LogOut, Menu, PhoneCall, RefreshCw, ShieldAlert, Stethoscope, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { StatusBadge } from '../components/ui/StatusBadge';
import { OneTapShiftCheckInCard } from '../components/trustnet/OneTapShiftCheckInCard';
import { TrustnetPassportPanel } from '../components/trustnet/TrustnetPassportPanel';
import { RecommendationPanel } from '../components/allocation/RecommendationPanel';
import { DispatcherReferralPanel } from '../components/referrals/DispatcherReferralPanel';
import { HospitalIncomingReferralsPanel } from '../components/referrals/HospitalIncomingReferralsPanel';
import { MissionOperationsPanel } from '../components/missions/MissionOperationsPanel';
import { DispatcherFamilyRequestsPanel } from '../components/family/DispatcherFamilyRequestsPanel';
import { AdminGovernancePanel } from '../components/admin/AdminGovernancePanel';
import { TricityCommandCentre } from '../components/command-centre/TricityCommandCentre';
import { WORKSPACE_CONFIGS } from '../config/workspaces';
import { useAuth } from '../context/AuthContext';
import { fetchWorkspaceOverviewApi } from '../services/auth.service';
import type { WorkspaceOverviewResponse, WorkspaceType } from '../types/auth';

interface WorkspaceShellPageProps {
  workspaceType: WorkspaceType;
}

export function WorkspaceShellPage({ workspaceType }: WorkspaceShellPageProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const config = WORKSPACE_CONFIGS[workspaceType];

  const [activeNavId, setActiveNavId] = useState(config.navItems[0]?.id ?? 'overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [overview, setOverview] = useState<WorkspaceOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveNavId(config.navItems[0]?.id ?? 'overview');
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchWorkspaceOverviewApi(workspaceType, controller.signal)
      .then((data) => setOverview(data))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load authorized workspace data.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [workspaceType, config.navItems]);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const permittedNavItems = config.navItems.filter(
    (item) => !item.requiredPermission || user?.permissions.includes(item.requiredPermission)
  );
  const activeMembership = user?.memberships.find((m) => m.workspaceType === workspaceType);
  const isDarkRail =
    config.shellStyle === 'command-dark-rail' || config.shellStyle === 'governance-dense';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-offwhite)] lg:flex-row">
      {/* Workspace-specific Sidebar / Mobile Header */}
      <aside
        className={`border-b lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0 ${
          isDarkRail
            ? 'border-[var(--color-border-dark)] bg-[var(--color-navy)] text-[var(--color-ink-inverse)]'
            : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Link
            to="/"
            className={`text-sm font-bold tracking-wide no-underline ${
              isDarkRail ? 'text-white' : 'text-[var(--color-navy)]'
            }`}
          >
            LIFELINE GRID
            <span className="mt-0.5 block font-mono text-[10px] font-normal uppercase opacity-75">
              {workspaceType} Workspace
            </span>
          </Link>
          <button
            type="button"
            aria-label="Toggle workspace navigation"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="cursor-pointer rounded-[var(--radius-sm)] border border-current/25 p-1.5 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        <nav
          aria-label={`${config.title} navigation`}
          className={`${mobileMenuOpen ? 'block' : 'hidden'} space-y-1 px-3 pb-4 lg:block`}
        >
          {permittedNavItems.map(({ id, label, icon: Icon }) => {
            const active = activeNavId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveNavId(id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? isDarkRail
                      ? 'bg-[var(--color-slate)] text-white'
                      : 'bg-[var(--color-navy)] text-white'
                    : isDarkRail
                      ? 'text-[var(--color-ink-inverse-muted)] hover:bg-[var(--color-slate)]/60 hover:text-white'
                      : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-offwhite)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}

          <div
            className={`mt-4 border-t pt-4 ${
              isDarkRail ? 'border-[var(--color-border-dark)]' : 'border-[var(--color-border)]'
            }`}
          >
            {user && user.memberships.length > 1 ? (
              <Link
                to="/select-workspace"
                className={`mb-2 flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-xs font-bold no-underline ${
                  isDarkRail ? 'text-[var(--color-teal)] hover:bg-[var(--color-slate)]' : 'text-[var(--color-teal-ink)] hover:bg-[var(--color-offwhite)]'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Switch Workspace</span>
              </Link>
            ) : null}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className={`flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-left text-xs font-bold ${
                isDarkRail
                  ? 'text-[#f89aa2] hover:bg-[var(--color-slate)]'
                  : 'text-[var(--color-coral-ink)] hover:bg-[var(--color-coral-soft)]'
              }`}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 px-4 py-3.5 shadow-[var(--shadow-xs)] backdrop-blur-sm sm:px-6">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--color-navy)]">{config.title}</h1>
            <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">{config.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-right">
            <div>
              <p className="text-xs font-bold text-[var(--color-navy)]">{user?.displayName}</p>
              <p className="font-mono text-[11px] text-[var(--color-ink-muted)]">
                {activeMembership?.organizationName || 'Personal Scope'}
                {activeMembership?.subRole ? ` · ${activeMembership.subRole}` : ''}
              </p>
            </div>
            <StatusBadge tone="healthy" label={activeMembership?.roleCode ?? workspaceType} />
          </div>
        </header>

        <main className="lg-fade-in min-w-0 flex-1 space-y-6 p-4 sm:p-6">
          {config.disclaimer ? (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] p-3 text-xs text-[var(--color-amber-ink)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{config.disclaimer}</span>
            </div>
          ) : null}

          {workspaceType === 'PATIENT' ? (
            <section className="grid gap-3 sm:grid-cols-3">
              <Link
                to="/intake"
                className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[#00A99D]/35 bg-[#DDF5F1] p-4 text-[var(--brand-navy)] no-underline transition-colors hover:bg-[#c8ede7]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#077D73] text-white">
                  <PhoneCall className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold">Request Assistance</p>
                  <p className="text-xs text-[var(--text-secondary)]">Open short emergency intake</p>
                </div>
              </Link>
              <Link
                to="/family-status"
                className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white p-4 text-[var(--brand-navy)] no-underline transition-colors hover:border-[#00A99D]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#EAF8F7] text-[#077D73]">
                  <RefreshCw className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold">Family Mission Status</p>
                  <p className="text-xs text-[var(--text-secondary)]">Check token-protected updates</p>
                </div>
              </Link>
              <div className="flex flex-col justify-center rounded-[var(--radius-md)] border border-[#B42332]/30 bg-[#FCE8E9] p-4 text-xs text-[#B42332]">
                <p className="font-bold">Official Emergency Helplines</p>
                <div className="mt-1.5 flex flex-wrap gap-2 font-mono font-semibold">
                  <a href="tel:112" className="rounded bg-[#B42332] px-2.5 py-1 text-white no-underline">Call 112</a>
                  <a href="tel:108" className="rounded border border-[#B42332] px-2.5 py-1 text-[#B42332] no-underline">Call 108</a>
                </div>
              </div>
            </section>
          ) : null}

          {workspaceType === 'CLINICIAN' ? (
            <section className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#E8F1FC] text-[#245D9B]">
                    <Stethoscope className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold text-[var(--brand-navy)]">
                      Clinician Verification &amp; Review Boundary
                    </h2>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">
                      Authorized clinicians review and version referral packets inside granted scope.
                      Lifeline Grid does not perform automated clinical diagnosis or treatment selection.
                    </p>
                  </div>
                </div>
                <StatusBadge
                  tone={user?.permissions.includes('referral:review') ? 'verified' : 'pending'}
                  label={user?.permissions.includes('referral:review') ? 'REVIEW AUTHORIZED' : 'PENDING SCOPE'}
                />
              </div>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-3">
                <StatusBadge tone="verified" label="VERIFIED CURRENT" />
                <StatusBadge tone="pending" label="PENDING" />
                <StatusBadge tone="stale" label="EXPIRED" />
                <StatusBadge tone="unavailable" label="UNABLE TO VERIFY" />
                <StatusBadge tone="critical" label="NOT ELIGIBLE" />
              </div>
            </section>
          ) : null}

          {workspaceType === 'DISPATCHER' ? (
            <TricityCommandCentre onNavigateSection={(id) => setActiveNavId(id)} />
          ) : null}
          {['DISPATCHER', 'AMBULANCE', 'HOSPITAL', 'PATIENT'].includes(workspaceType) ? (
            <MissionOperationsPanel workspaceType={workspaceType} />
          ) : null}
          {workspaceType === 'AMBULANCE' ? <OneTapShiftCheckInCard /> : null}
          {workspaceType === 'DISPATCHER' ? <RecommendationPanel /> : null}
          {workspaceType === 'DISPATCHER' ? <DispatcherFamilyRequestsPanel /> : null}
          {workspaceType === 'DISPATCHER' ? <DispatcherReferralPanel /> : null}
          {workspaceType === 'HOSPITAL' ? <HospitalIncomingReferralsPanel /> : null}
          {workspaceType === 'ADMIN' ? <AdminGovernancePanel /> : null}
          {['DISPATCHER', 'HOSPITAL', 'ADMIN'].includes(workspaceType) ? (
            <TrustnetPassportPanel />
          ) : null}

          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-bold text-[var(--color-navy)]">
                Authorized Database Read-Model Snapshot ({activeNavId})
              </h2>
              {overview ? (
                <StatusBadge tone="neutral" label={`scope: ${overview.scope}`} />
              ) : null}
            </div>

            <div className="mt-4">
              {loading ? <LoadingState label="Loading authorized workspace records..." /> : null}
              {error ? (
                <ErrorBanner title="Unable to load workspace snapshot" message={error} />
              ) : null}

              {!loading && !error && overview?.summary ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(overview.summary).map(([key, value]) => (
                    <div
                      key={key}
                      className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-4"
                    >
                      <p className="font-mono text-[11px] uppercase text-[var(--color-ink-muted)]">
                        {key}
                      </p>
                      <p className="mt-1 text-2xl font-bold text-[var(--color-navy)] tabular-nums">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}

              {!loading && !error && overview?.records ? (
                overview.records.length === 0 ? (
                  <EmptyState
                    icon={Inbox}
                    title="No records in this view yet"
                    description={config.emptyStateMessage}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--color-border)] text-[var(--color-ink-muted)]">
                          {Object.keys(overview.records[0] ?? {}).slice(0, 6).map((col) => (
                            <th key={col} className="py-2 pr-4 font-mono font-bold uppercase">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {overview.records.map((row, idx) => (
                          <tr key={idx} className="hover:bg-[var(--color-offwhite)]">
                            {Object.keys(overview.records?.[0] ?? {}).slice(0, 6).map((col) => (
                              <td key={col} className="py-2.5 pr-4 font-mono text-[11px] text-[var(--color-ink)]">
                                {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : null}
            </div>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
              Server-Verified Permissions ({user?.permissions.length ?? 0})
            </h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(user?.permissions ?? []).map((perm) => (
                <span
                  key={perm}
                  className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[11px] text-[var(--color-ink)]"
                >
                  {perm}
                </span>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
