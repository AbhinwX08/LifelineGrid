import { useCallback, useEffect, useState } from 'react';
import { AdminVitalsOversightCard } from '../components/vitals/VitalsDisplay';
import { useNavigate } from 'react-router-dom';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import { LiveSimulationPanel } from '../components/simulation/LiveSimulationPanel';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building2,
  ShieldCheck,
  Siren,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminCoreBundle,
  type AdminAlertRow,
  type AdminAnalyticsPayload,
  type AdminAuditEventRow,
  type AdminEcosystemSummary,
  type AdminOrgRow,
  type AdminServiceHealthRow,
} from '../services/admin.service';
import { AdminSidebar, type AdminSectionId } from '../components/admin/AdminSidebar';
import { AdminTopBar } from '../components/admin/AdminTopBar';
import { AdminNetworkOverview } from '../components/admin/AdminNetworkOverview';
import { AdminOverviewBottom } from '../components/admin/AdminOverviewBottom';
import { AdminEcosystemViews } from '../components/admin/AdminEcosystemViews';
import { AdminActivityTrends } from '../components/analytics/AdminActivityTrends';
import '../styles/admin-dashboard.css';

const SECTION_TITLES: Record<AdminSectionId, { title: string; subtitle: string }> = {
  overview: { title: 'Command Centre', subtitle: 'Tricity Regional Demo · Platform Governance & Oversight' },
  users: { title: 'User Management', subtitle: 'Authorized platform accounts without exposed credentials' },
  roles: { title: 'Roles & Permissions', subtitle: 'Database-backed RBAC matrix and permission audit' },
  hospitals: { title: 'Hospital Management', subtitle: 'Registered facilities, capabilities & reported capacity' },
  ambulances: { title: 'Ambulance Network', subtitle: 'Fleet units, operator ownership & TRUSTNET readiness' },
  dispatchers: { title: 'Dispatcher Management', subtitle: 'Coordination centre accounts and active sessions' },
  clinicians: { title: 'Clinician Management', subtitle: 'Credentials and authorized review scopes (no patient PII)' },
  'patient-services': { title: 'Patient Services', subtitle: 'Minimized aggregate intake & mission workflow counts' },
  'system-health': { title: 'System Health', subtitle: 'Live backend readiness and dependency status' },
  'api-monitoring': { title: 'API Monitoring', subtitle: 'Service health and endpoint status' },
  integrations: { title: 'Integrations', subtitle: 'Honest configuration status of external providers' },
  database: { title: 'Database Monitoring', subtitle: 'Relational engine connectivity and migration readiness' },
  trustnet: { title: 'TRUSTNET Verification', subtitle: 'Organization verification lifecycle & evidence oversight' },
  'security-events': { title: 'Security Events & Incidents', subtitle: 'Active operational alerts and auditable incidents' },
  'audit-logs': { title: 'Audit Logs', subtitle: 'Append-only audit investigation and redacted CSV export' },
  access: { title: 'Access Management', subtitle: 'Active user accounts and workspace access' },
  analytics: { title: 'Platform Analytics', subtitle: 'Database-backed operational metrics (synthetic demo)' },
  reports: { title: 'Reports & Insights', subtitle: 'Referral, mission and handover summary figures' },
  settings: { title: 'Settings & Preferences', subtitle: 'Read-only environment status and security policies' },
};

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeSection, setActiveSection] = useState<AdminSectionId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<AdminEcosystemSummary | null>(null);
  const [alerts, setAlerts] = useState<AdminAlertRow[]>([]);
  const [orgs, setOrgs] = useState<AdminOrgRow[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [services, setServices] = useState<AdminServiceHealthRow[]>([]);
  const [auditEvents, setAuditEvents] = useState<AdminAuditEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCore = useCallback(async (signal?: AbortSignal) => {
    try {
      const bundle = await fetchAdminCoreBundle(signal);
      if (signal?.aborted) return;
      setSummary(bundle.summary);
      setAlerts(bundle.alerts);
      setOrgs(bundle.organizations);
      setAnalytics(bundle.analytics);
      setServices(bundle.services);
      setAuditEvents(bundle.auditEvents);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'Unable to load Admin Command Centre data.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  const { state: sseState } = useWorkspaceSse(
    () => {
      void loadCore();
    },
    { onResyncRequired: () => void loadCore() }
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadCore(controller.signal);
    const t =
      sseState === 'LIVE CONNECTION'
        ? null
        : window.setInterval(() => void loadCore(), 30_000);
    return () => {
      controller.abort();
      if (t !== null) window.clearInterval(t);
    };
  }, [loadCore, sseState]);

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  // Derive real platform operational status from actual service health rows
  const hasDown = services.some((s) => s.status === 'DOWN' || s.status === 'UNAVAILABLE');
  const hasDegraded = services.some(
    (s) => s.status === 'DEGRADED' || s.status === 'NOT_CONFIGURED' || s.status === 'SIMULATED'
  );
  const platformStatus: 'Operational' | 'Degraded' | 'Unavailable' =
    error || hasDown ? 'Unavailable' : hasDegraded ? 'Degraded' : services.length > 0 ? 'Operational' : 'Unavailable';

  const healthyCount = services.filter((s) => s.status === 'HEALTHY').length;
  const meta = SECTION_TITLES[activeSection];

  return (
    <div className="lg-admin-shell flex min-h-screen flex-col lg:flex-row">
      <AdminSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((p) => !p)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopBar
          pageTitle={meta.title}
          pageSubtitle={meta.subtitle}
          platformStatus={platformStatus}
          alertCount={alerts.length}
          adminName={user?.displayName ?? 'Admin'}
          hasMultipleWorkspaces={(user?.memberships.length ?? 0) > 1}
          onRefresh={() => void loadCore()}
          onOpenAlerts={() => setActiveSection('security-events')}
          onOpenSettings={() => setActiveSection('settings')}
          onSelectSearchTarget={(target) => setActiveSection(target)}
          onSignOut={() => void handleSignOut()}
        />

        <main className="min-w-0 flex-1 space-y-4 p-4 lg:p-5">
          {error ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-4 py-3 text-xs text-[#fecdd3]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {loading || !summary || !analytics ? (
            <div className="lg-admin-panel p-10 text-center text-sm text-[#96b3c4]">
              Loading Super Admin Command Centre…
            </div>
          ) : activeSection === 'overview' ? (
            <div className="space-y-4">
              <LiveSimulationPanel />
              {/* 5 Primary KPI Cards — exact DB counts, zero invented trends */}
              <section aria-label="Platform key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {[
                  {
                    label: 'Registered Hospitals',
                    value: summary.counts.hospitals,
                    sub: `${summary.counts.organizations} orgs total`,
                    icon: Building2,
                    tone: 'text-[#c4b5fd]',
                    iconBg: 'bg-[#7c5cfc]/20 border-[#7c5cfc]/40',
                    target: 'hospitals' as const,
                  },
                  {
                    label: 'Registered Ambulances',
                    value: summary.counts.ambulances,
                    sub: `${summary.network.zones.length} service zones`,
                    icon: Ambulance,
                    tone: 'text-[#27e8f2]',
                    iconBg: 'bg-[#00d5e8]/20 border-[#27e8f2]/40',
                    target: 'ambulances' as const,
                  },
                  {
                    label: 'Active Platform Users',
                    value: summary.counts.activeUsers,
                    sub: `${summary.counts.dispatchers} dispatchers · ${summary.counts.clinicians} clinicians`,
                    icon: Users,
                    tone: 'text-[#7ef2d4]',
                    iconBg: 'bg-[#00c99a]/20 border-[#00c99a]/40',
                    target: 'users' as const,
                  },
                  {
                    label: 'Active Care Missions',
                    value: summary.counts.activeMissions,
                    sub: `${summary.counts.totalMissions} total · ${summary.counts.totalReferrals} referrals`,
                    icon: Siren,
                    tone: 'text-[#ffd38f]',
                    iconBg: 'bg-[#ffb547]/20 border-[#ffb547]/40',
                    target: 'patient-services' as const,
                  },
                  {
                    label: 'Platform Service Health',
                    value: `${healthyCount} / ${services.length}`,
                    sub: 'Healthy checks reported',
                    icon: Activity,
                    tone: platformStatus === 'Operational' ? 'text-[#7ef2d4]' : 'text-[#ffd38f]',
                    iconBg: 'bg-[#077d73]/30 border-[#27e8f2]/40',
                    target: 'system-health' as const,
                  },
                ].map(({ label, value, sub, icon: Icon, tone, iconBg, target }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setActiveSection(target)}
                    className="lg-admin-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconBg} ${tone}`}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-semibold text-[#a9c2d0]">{label}</p>
                      <p className="mt-0.5 font-mono text-xl leading-none font-extrabold text-[#eaf7fc] tabular-nums">
                        {value}
                      </p>
                      <p className="mt-1 truncate text-[10px] text-[#96b3c4]">{sub}</p>
                    </div>
                  </button>
                ))}
              </section>

              {/* Central Network Overview + Right Health & TRUSTNET Column */}
              <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_288px]">
                <AdminNetworkOverview
                  summary={summary}
                  onNavigate={(target) => setActiveSection(target)}
                />

                <div className="flex min-w-0 flex-col gap-4">
                  {/* Platform Health Card */}
                  <section className="lg-admin-panel flex flex-col p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
                        Platform Health
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveSection('system-health')}
                        className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
                      >
                        View Details →
                      </button>
                    </div>

                    <ul className="mt-3 space-y-2 text-[11px]">
                      {services.map((s) => (
                        <li
                          key={s.key}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#17445b]/80 bg-[#061c2c] px-2.5 py-1.5"
                        >
                          <span className="truncate text-[#d6eaf5]">{s.label}</span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
                              s.status === 'HEALTHY'
                                ? 'bg-[#00c99a]/20 text-[#7ef2d4]'
                                : 'bg-[#ffb547]/20 text-[#ffd38f]'
                            }`}
                          >
                            {s.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>

                  {/* Security & Trust (TRUSTNET) Card */}
                  <section className="lg-admin-panel-glow flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
                          Security &amp; Trust
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActiveSection('trustnet')}
                          className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
                        >
                          View Logs →
                        </button>
                      </div>

                      <div className="mt-3 flex items-center gap-3">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#00c99a]/50 bg-[#00c99a]/20 text-[#7ef2d4]">
                          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-display text-sm font-extrabold text-[#7ef2d4]">
                            {summary.counts.trustnet.verified} Verified
                          </p>
                          <p className="text-[11px] text-[#a9c2d0]">
                            TRUSTNET Evidence Passports
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                      <div className="rounded-lg border border-[#ffb547]/35 bg-[#2a2114]/60 p-1.5">
                        <p className="font-bold text-[#ffd38f]">{summary.counts.trustnet.pendingOrUnknown}</p>
                        <p className="text-[9px] text-[#e5cfa1]">Pending</p>
                      </div>
                      <div className="rounded-lg border border-[#41657a] bg-[#0d2b40] p-1.5">
                        <p className="font-bold text-[#c6dce8]">{summary.counts.trustnet.stale}</p>
                        <p className="text-[9px] text-[#96b3c4]">Stale</p>
                      </div>
                      <div className="rounded-lg border border-[#ff4d61]/40 bg-[#2a161c]/70 p-1.5">
                        <p className="font-bold text-[#ff9aa6]">{summary.counts.trustnet.suspended}</p>
                        <p className="text-[9px] text-[#f3c3c9]">Susp.</p>
                      </div>
                    </div>
                  </section>
                </div>
              </div>

              {/* Bottom Analytics + Recent Activity + Active Alerts */}
              <AdminOverviewBottom
                analytics={analytics}
                auditEvents={auditEvents}
                alerts={alerts}
                onOpenAnalytics={() => setActiveSection('analytics')}
                onOpenAudit={() => setActiveSection('audit-logs')}
                onOpenAlerts={() => setActiveSection('security-events')}
              />

              <AdminVitalsOversightCard />
            </div>
          ) : activeSection === 'analytics' ? (
            <div className="space-y-4">
              <AdminActivityTrends />
              <AdminEcosystemViews
                section={activeSection}
                organizations={orgs}
                services={services}
                alerts={alerts}
                analytics={analytics}
                onRefreshCore={() => void loadCore()}
              />
            </div>
          ) : (
            <AdminEcosystemViews
              section={activeSection}
              organizations={orgs}
              services={services}
              alerts={alerts}
              analytics={analytics}
              onRefreshCore={() => void loadCore()}
            />
          )}
        </main>
      </div>
    </div>
  );
}
