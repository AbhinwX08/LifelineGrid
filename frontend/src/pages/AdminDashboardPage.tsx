import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DashboardAssistantWidget } from '../components/chatbot/DashboardAssistantWidget';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import { LiveSimulationPanel } from '../components/simulation/LiveSimulationPanel';
import { EntityInfoCard, type EntityStatusTone } from '../components/ui/entity-info-card';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building2,
  Siren,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminCoreBundle,
  fetchAdminIncidentsApi,
  type AdminAlertRow,
  type AdminAnalyticsPayload,
  type AdminEcosystemSummary,
  type AdminOperationalIncidentRow,
  type AdminOrgRow,
  type AdminServiceHealthRow,
} from '../services/admin.service';
import { AdminSidebar, type AdminSectionId } from '../components/admin/AdminSidebar';
import { AdminTopBar } from '../components/admin/AdminTopBar';
import { AdminNetworkOverview } from '../components/admin/AdminNetworkOverview';
import { AdminConnectionsHub } from '../components/admin/connections/AdminConnectionsHub';
import { AdminEcosystemViews } from '../components/admin/AdminEcosystemViews';
import { AdminDataCentrePanel } from '../components/admin/data-centre/AdminDataCentrePanel';
import { SystemStatusCentre } from '../components/admin/status-centre/SystemStatusCentre';
import { computeOverallPlatformStatus } from '../components/admin/status-centre/statusTypes';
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
  'system-health': { title: 'System Monitoring', subtitle: 'Unified platform, API, integration & database health' },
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
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSection = searchParams.get('section') as AdminSectionId | null;
  const activeSection: AdminSectionId =
    rawSection && rawSection in SECTION_TITLES ? rawSection : 'overview';

  const setActiveSection = useCallback(
    (section: AdminSectionId) => {
      const next = new URLSearchParams(searchParams);
      if (section === 'overview') {
        next.delete('section');
      } else {
        next.set('section', section);
      }
      setSearchParams(next, { replace: false });
    },
    [searchParams, setSearchParams]
  );

  const [trustnetInitialTab, setTrustnetInitialTab] = useState<'lifecycle' | 'evidence'>('lifecycle');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<AdminEcosystemSummary | null>(null);
  const [alerts, setAlerts] = useState<AdminAlertRow[]>([]);
  const [incidents, setIncidents] = useState<AdminOperationalIncidentRow[]>([]);
  const [incidentsAllowed, setIncidentsAllowed] = useState(true);
  const [orgs, setOrgs] = useState<AdminOrgRow[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [services, setServices] = useState<AdminServiceHealthRow[]>([]);
  const [servicesCapturedAt, setServicesCapturedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCore = useCallback(async (signal?: AbortSignal) => {
    try {
      const [bundle, incRes] = await Promise.all([
        fetchAdminCoreBundle(signal),
        fetchAdminIncidentsApi(signal)
          .then((r) => ({ ok: true as const, incidents: r.data.incidents }))
          .catch(() => ({ ok: false as const, incidents: [] as AdminOperationalIncidentRow[] })),
      ]);
      if (signal?.aborted) return;
      setSummary(bundle.summary);
      setAlerts(bundle.alerts);
      setOrgs(bundle.organizations);
      setAnalytics(bundle.analytics);
      setServices(bundle.services);
      setServicesCapturedAt(bundle.servicesCapturedAt);
      if (incRes.ok) {
        setIncidents(incRes.incidents);
        setIncidentsAllowed(true);
      } else {
        setIncidentsAllowed(false);
      }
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

  // Single authoritative platform health calculation shared with System Status Centre.
  const platformStatus = computeOverallPlatformStatus(services, Boolean(error));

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
          services={services}
          alerts={alerts}
          alertCount={alerts.length}
          adminName={user?.displayName ?? 'Admin'}
          hasMultipleWorkspaces={(user?.memberships.length ?? 0) > 1}
          onRefresh={() => void loadCore()}
          onOpenAlerts={() => setActiveSection('security-events')}
          onOpenSettings={() => setActiveSection('settings')}
          onOpenSystemHealth={() => setActiveSection('system-health')}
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
            <div className="space-y-4" role="status" aria-label="Loading Super Admin Command Centre">
              <div className="lg-admin-panel min-h-[188px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none" />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="lg-admin-panel min-h-[124px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none"
                  />
                ))}
              </div>
              <div className="lg-admin-panel min-h-[340px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none" />
            </div>
          ) : activeSection === 'overview' ? (
            <div className="space-y-4">
              <LiveSimulationPanel />
              {/* 5 Primary Entity Information Cards (adapted Info Card, real DB counts) */}
              <section aria-label="Platform key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {[
                  {
                    label: 'Registered Hospitals',
                    value: summary.counts.hospitals,
                    sub: `${summary.counts.organizations} orgs total`,
                    icon: Building2,
                    tone: 'text-[#c4b5fd]',
                    iconBg: 'bg-[#7c5cfc]/20 border-[#7c5cfc]/40',
                    statusTone: 'info' as EntityStatusTone,
                    statusLabel: 'Registered',
                    verified: true,
                    target: 'hospitals' as const,
                  },
                  {
                    label: 'Registered Ambulances',
                    value: summary.counts.ambulances,
                    sub: `${summary.network.zones.length} service zones`,
                    icon: Ambulance,
                    tone: 'text-[#27e8f2]',
                    iconBg: 'bg-[#00d5e8]/20 border-[#27e8f2]/40',
                    statusTone: 'info' as EntityStatusTone,
                    statusLabel: 'Fleet tracked',
                    verified: false,
                    target: 'ambulances' as const,
                  },
                  {
                    label: 'Active Platform Users',
                    value: summary.counts.activeUsers,
                    sub: `${summary.counts.dispatchers} dispatchers · ${summary.counts.clinicians} clinicians`,
                    icon: Users,
                    tone: 'text-[#7ef2d4]',
                    iconBg: 'bg-[#00c99a]/20 border-[#00c99a]/40',
                    statusTone: 'healthy' as EntityStatusTone,
                    statusLabel: 'Active',
                    verified: false,
                    target: 'users' as const,
                  },
                  {
                    label: 'Active Care Missions',
                    value: summary.counts.activeMissions,
                    sub: `${summary.counts.totalMissions} total · ${summary.counts.totalReferrals} referrals`,
                    icon: Siren,
                    tone: 'text-[#ffd38f]',
                    iconBg: 'bg-[#ffb547]/20 border-[#ffb547]/40',
                    statusTone: 'warning' as EntityStatusTone,
                    statusLabel: 'In progress',
                    verified: false,
                    target: 'patient-services' as const,
                  },
                  {
                    label: 'Platform Service Health',
                    value: `${healthyCount} / ${services.length}`,
                    sub: 'Healthy checks reported',
                    icon: Activity,
                    tone: platformStatus === 'Operational' ? 'text-[#7ef2d4]' : 'text-[#ffd38f]',
                    iconBg: 'bg-[#077d73]/30 border-[#27e8f2]/40',
                    statusTone: (platformStatus === 'Operational'
                      ? 'healthy'
                      : platformStatus === 'Degraded'
                        ? 'warning'
                        : 'critical') as EntityStatusTone,
                    statusLabel: platformStatus,
                    verified: platformStatus === 'Operational',
                    target: 'system-health' as const,
                  },
                ].map(({ label, value, sub, icon: Icon, tone, iconBg, statusTone, statusLabel, verified, target }) => (
                  <EntityInfoCard
                    key={label}
                    label={label}
                    value={value}
                    subtitle={sub}
                    icon={<Icon className="h-5 w-5" />}
                    iconContainerClassName={`${iconBg} ${tone}`}
                    statusTone={statusTone}
                    statusLabel={statusLabel}
                    verified={verified}
                    onClick={() => setActiveSection(target)}
                  />
                ))}
              </section>

              {/* Compact Futuristic System Status Centre (replaces permanently expanded panels) */}
              <SystemStatusCentre
                platformStatus={platformStatus}
                services={services}
                servicesCapturedAt={servicesCapturedAt}
                trustnet={summary.counts.trustnet}
                alerts={alerts}
                incidents={incidents}
                incidentsAllowed={incidentsAllowed}
                onRefreshCore={() => loadCore()}
                onOpenSystemHealth={() => setActiveSection('system-health')}
                onOpenTrustnet={() => setActiveSection('trustnet')}
                onOpenSecurityEvents={() => setActiveSection('security-events')}
              />

              {/* Full-Width 3D Healthcare Command Map */}
              <AdminNetworkOverview
                summary={summary}
                onNavigate={(target) => setActiveSection(target)}
              />

              {/* Unified Data & Insights Centre (Platform Analytics + Vitals Data Sources) */}
              <AdminDataCentrePanel
                analytics={analytics}
                onOpenReports={() => setActiveSection('reports')}
              />

              {/* Interactive Healthcare Network Connections Hub (replaces Recent Activity) */}
              <AdminConnectionsHub
                summary={summary}
                alerts={alerts}
                incidents={incidents}
                incidentsAllowed={incidentsAllowed}
                organizations={orgs}
                analytics={analytics}
                onNavigate={(target, opts) => {
                  if (target === 'trustnet' && opts?.trustnetTab) {
                    setTrustnetInitialTab(opts.trustnetTab);
                  }
                  setActiveSection(target);
                }}
              />
            </div>
          ) : activeSection === 'analytics' ? (
            <AdminActivityTrends />
          ) : (
            <AdminEcosystemViews
              section={activeSection}
              initialTrustnetTab={trustnetInitialTab}
              organizations={orgs}
              services={services}
              servicesCapturedAt={servicesCapturedAt}
              alerts={alerts}
              analytics={analytics}
              onRefreshCore={() => void loadCore()}
            />
          )}
        </main>
      </div>
      <DashboardAssistantWidget />
    </div>
  );
}
