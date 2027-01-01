import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  HelpCircle,
  Plug,
  PlugZap,
  Radio,
  RefreshCw,
  Server,
  ServerCrash,
  Shield,
} from 'lucide-react';
import {
  fetchSystemReadinessApi,
  type AdminServiceHealthRow,
  type SystemReadinessPayload,
} from '../../services/admin.service';
import { formatIstDateTime } from '../../utils/datetime';
import {
  AnimatedManagementCard,
  type ManagementCardVariant,
} from '../ui/animated-management-card';
import { MetallicButton } from '../ui/button-metallic';
import { EmbossedSearch } from '../ui/embossed-search';
import { AdminEventsDlqPanel } from './AdminEventsDlqPanel';
import {
  computeOverallPlatformStatus,
  normalizeServiceStatus,
  sortServicesByPriority,
  type CanonicalServiceStatus,
} from './status-centre/statusTypes';

export type MonitoringTabId =
  | 'system-health'
  | 'api-monitoring'
  | 'integrations'
  | 'database'
  | 'events-dlq';

interface AdminSystemHealthPanelProps {
  initialTab: MonitoringTabId;
  services: ReadonlyArray<AdminServiceHealthRow>;
  capturedAt?: string | null;
  onRefresh: () => void;
}

const MONITORING_TABS: ReadonlyArray<{
  id: MonitoringTabId;
  label: string;
  description: string;
  icon: typeof Activity;
}> = [
  {
    id: 'system-health',
    label: 'Platform Health',
    description: 'Platform readiness and all backend-reported service checks ordered by priority.',
    icon: Activity,
  },
  {
    id: 'api-monitoring',
    label: 'API & Services',
    description: 'REST API, SSE event stream, Redis rate-limit store, and background sweep status.',
    icon: Server,
  },
  {
    id: 'integrations',
    label: 'Integrations',
    description: 'Honest configuration status of external notification, map, routing, and traffic adapters.',
    icon: Plug,
  },
  {
    id: 'database',
    label: 'Database',
    description: 'Live database connectivity, PostGIS availability, migrations, and probe latency.',
    icon: Database,
  },
  {
    id: 'events-dlq',
    label: 'Events & DLQ',
    description: 'Outbox backlog, retry distribution, lifecycle sweep status, and audited DLQ replay.',
    icon: Radio,
  },
];

function statusToVariant(status: CanonicalServiceStatus): ManagementCardVariant {
  switch (status) {
    case 'HEALTHY':
      return 'emerald';
    case 'DEGRADED':
      return 'amber';
    case 'UNAVAILABLE':
      return 'coral';
    case 'NOT_CONFIGURED':
      return 'cyan';
    case 'UNKNOWN':
      return 'slate';
  }
}

function StatusIcon({ status }: { status: CanonicalServiceStatus }) {
  switch (status) {
    case 'HEALTHY':
      return <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />;
    case 'DEGRADED':
      return <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-[#ffd38f]" aria-hidden="true" />;
    case 'UNAVAILABLE':
      return <ServerCrash className="h-4.5 w-4.5 shrink-0 text-[#ff9aa6]" aria-hidden="true" />;
    case 'NOT_CONFIGURED':
      return <PlugZap className="h-4.5 w-4.5 shrink-0 text-[#9fd8ef]" aria-hidden="true" />;
    case 'UNKNOWN':
      return <HelpCircle className="h-4.5 w-4.5 shrink-0 text-[#b7cfdd]" aria-hidden="true" />;
  }
}

export function AdminSystemHealthPanel({
  initialTab,
  services,
  capturedAt,
  onRefresh,
}: AdminSystemHealthPanelProps) {
  const [activeTab, setActiveTab] = useState<MonitoringTabId>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CanonicalServiceStatus>('ALL');

  const [readiness, setReadiness] = useState<SystemReadinessPayload | null>(null);
  const [readinessCapturedAt, setReadinessCapturedAt] = useState<string | null>(null);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(true);
  const [dlqRefreshSignal, setDlqRefreshSignal] = useState(0);

  const loadReadiness = useCallback(async (signal?: AbortSignal) => {
    setReadinessLoading(true);
    try {
      const res = await fetchSystemReadinessApi(signal);
      if (signal?.aborted) return;
      setReadiness(res.data);
      setReadinessCapturedAt(res.meta?.timestamp ?? new Date().toISOString());
      setReadinessError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setReadinessError(
        err instanceof Error ? err.message : 'Unable to probe /health/ready endpoint.'
      );
    } finally {
      if (!signal?.aborted) setReadinessLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadReadiness(controller.signal);
    return () => controller.abort();
  }, [loadReadiness]);

  const handleRefreshAll = () => {
    onRefresh();
    void loadReadiness();
    setDlqRefreshSignal((n) => n + 1);
  };

  const overall = useMemo(
    () => computeOverallPlatformStatus(services, false),
    [services]
  );
  const sortedAll = useMemo(() => sortServicesByPriority(services), [services]);

  const counts = useMemo(() => {
    let healthy = 0;
    let degraded = 0;
    let unavailable = 0;
    let optional = 0;
    for (const s of services) {
      const n = normalizeServiceStatus(s.status);
      if (n === 'HEALTHY') healthy += 1;
      else if (n === 'DEGRADED') degraded += 1;
      else if (n === 'UNAVAILABLE') unavailable += 1;
      else optional += 1;
    }
    return { healthy, degraded, unavailable, optional };
  }, [services]);

  const tabServices = useMemo(() => {
    if (activeTab === 'api-monitoring') {
      return sortedAll.filter((s) =>
        ['api', 'sse_stream', 'background_sweeps'].includes(s.key)
      );
    }
    if (activeTab === 'integrations') {
      return sortedAll.filter((s) =>
        ['notifications_in_app', 'notifications_external', 'routing_provider'].includes(s.key)
      );
    }
    if (activeTab === 'database') {
      return sortedAll.filter((s) => s.key === 'database');
    }
    return sortedAll;
  }, [activeTab, sortedAll]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabServices.filter((s) => {
      const canon = normalizeServiceStatus(s.status);
      if (statusFilter !== 'ALL' && canon !== statusFilter) return false;
      if (!q) return true;
      return `${s.label} ${s.key} ${s.status} ${s.detail}`.toLowerCase().includes(q);
    });
  }, [tabServices, searchQuery, statusFilter]);

  const activeMeta =
    MONITORING_TABS.find((t) => t.id === activeTab) ?? MONITORING_TABS[0]!;

  const overallBadge =
    overall === 'Operational'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : overall === 'Degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]';

  const latestTimestamp = readinessCapturedAt ?? capturedAt ?? null;

  return (
    <div className="min-w-0 max-w-full space-y-4">
      <section className="lg-admin-panel space-y-4 p-4 sm:p-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Activity className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                System Monitoring Centre
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${overallBadge}`}
              >
                {overall}
              </span>
              {readiness?.status ? (
                <span className="rounded-full border border-[#27e8f2]/35 bg-[#09283c] px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#9cf4fa]">
                  PROBE: {readiness.status.toUpperCase()}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[#96b3c4]">
              Independent backend health sources unified in one workspace. Unconfigured optional adapters are never reported as operational or failed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {latestTimestamp ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#8eb0c3]">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {formatIstDateTime(latestTimestamp)}
              </span>
            ) : null}
            <MetallicButton size="xs" tone="silver" onClick={handleRefreshAll}>
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Refresh All</span>
            </MetallicButton>
          </div>
        </div>

        {/* Independent Readiness Probe Error Banner */}
        {readinessError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ffb547]/45 bg-[#2a2114]/75 px-3.5 py-2 text-xs text-[#fde68a]"
          >
            <span>
              Live readiness probe unavailable ({readinessError}). Showing service health rows from{' '}
              <code className="font-mono">/admin/services/health</code>.
            </span>
          </div>
        ) : null}

        {/* Operational Overview Strip (100% real backend values) */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          {[
            { label: 'Healthy', value: String(counts.healthy), tone: 'text-[#7ef2d4]' },
            { label: 'Degraded', value: String(counts.degraded), tone: 'text-[#ffd38f]' },
            { label: 'Unavailable', value: String(counts.unavailable), tone: 'text-[#ff9aa6]' },
            { label: 'Optional / Unknown', value: String(counts.optional), tone: 'text-[#9fd8ef]' },
            {
              label: 'DB Probe Latency',
              value:
                typeof readiness?.database?.latencyMs === 'number'
                  ? `${readiness.database.latencyMs} ms`
                  : readinessLoading
                    ? '…'
                    : '—',
              tone: 'text-[#27e8f2]',
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-[#17445b] bg-[#051828] px-3 py-2.5"
            >
              <p className="font-mono text-[9.5px] font-bold uppercase tracking-wide text-[#8eb0c3]">
                {item.label}
              </p>
              <p className={`mt-0.5 font-display text-xl font-extrabold tabular-nums ${item.tone}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>

        {/* 4 Unified Category Tabs */}
        <div
          role="tablist"
          aria-label="System Monitoring categories"
          className="inline-flex flex-wrap gap-1 rounded-xl border border-[#17445b] bg-[#041422] p-1 text-xs"
        >
          {MONITORING_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(id);
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#27e8f2] ${
                  active
                    ? 'bg-[#0e3f54] text-[#27e8f2]'
                    : 'text-[#96b3c4] hover:text-[#eaf7fc]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs text-[#9ebcd0]">{activeMeta.description}</p>

          {activeTab !== 'database' && activeTab !== 'events-dlq' ? (
            <div className="flex flex-wrap items-center gap-2">
              <EmbossedSearch
                value={searchQuery}
                onQueryChange={setSearchQuery}
                onSearch={setSearchQuery}
                onOpenChange={(open) => {
                  if (!open && searchQuery.trim()) setSearchQuery('');
                }}
                placeholder="Filter services…"
                label="Filter monitored services"
                className="[--diameter:38px] [--expanded-width:260px]"
              />
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by health status">
                {(['ALL', 'HEALTHY', 'DEGRADED', 'UNAVAILABLE', 'NOT_CONFIGURED', 'UNKNOWN'] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={statusFilter === st}
                      onClick={() => setStatusFilter(st)}
                      className={`cursor-pointer rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                        statusFilter === st
                          ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#27e8f2]'
                          : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
                      }`}
                    >
                      {st.replaceAll('_', ' ')}
                    </button>
                  )
                )}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Tab Content */}
      {activeTab === 'events-dlq' ? (
        <AdminEventsDlqPanel refreshSignal={dlqRefreshSignal} />
      ) : activeTab === 'database' ? (
        <div
          className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
          style={{ perspective: '1200px' }}
        >
          {filteredServices.map((s) => {
            const canon = normalizeServiceStatus(s.status);
            return (
              <AnimatedManagementCard
                key={s.key}
                category="Database Health"
                title={s.label}
                subtitle={readiness?.database?.engine ? `Engine: ${readiness.database.engine}` : s.key}
                leading={<Database className="h-4.5 w-4.5" />}
                statusLabel={s.status}
                variant={statusToVariant(canon)}
                metadata={[
                  {
                    label: 'Connection',
                    value: readiness?.database?.status ?? '—',
                    mono: true,
                  },
                  {
                    label: 'Probe Latency',
                    value:
                      typeof readiness?.database?.latencyMs === 'number'
                        ? `${readiness.database.latencyMs} ms`
                        : '—',
                    mono: true,
                  },
                ]}
                footerText="Connection strings & secrets never exposed"
                details={<p className="text-[11px] text-[#c6dce8]">{s.detail}</p>}
              />
            );
          })}

          {readiness?.database ? (
            <>
              <AnimatedManagementCard
                category="Spatial Extension"
                title="PostGIS & Migrations"
                subtitle={readiness.database.engine}
                leading={<Database className="h-4.5 w-4.5" />}
                statusLabel={readiness.database.postgisAvailable ? 'ENABLED' : 'UNAVAILABLE'}
                variant={readiness.database.postgisAvailable ? 'emerald' : 'amber'}
                metadata={[
                  {
                    label: 'PostGIS',
                    value: readiness.database.postgisAvailable ? 'Available' : 'Unavailable',
                    mono: true,
                  },
                  {
                    label: 'Migrations',
                    value:
                      typeof readiness.database.schemaMigrationsCount === 'number'
                        ? `${readiness.database.schemaMigrationsCount} applied`
                        : '—',
                    mono: true,
                  },
                ]}
                footerText="Read-only readiness probe"
                details={
                  <p className="text-[11px] text-[#c6dce8]">
                    {readiness.database.message ?? 'Readiness check reported by /health/ready.'}
                  </p>
                }
              />
              {readiness.rateLimiting ? (
                <AnimatedManagementCard
                  category="Rate-Limit Store"
                  title="Shared Cache / Redis"
                  subtitle={readiness.rateLimiting.store}
                  leading={<Shield className="h-4.5 w-4.5" />}
                  statusLabel={readiness.rateLimiting.redisConnected ? 'CONNECTED' : 'LOCAL'}
                  variant={readiness.rateLimiting.redisConnected ? 'emerald' : 'amber'}
                  metadata={[
                    {
                      label: 'Redis',
                      value: readiness.rateLimiting.redisConfigured ? 'Configured' : 'Unconfigured',
                      mono: true,
                    },
                    {
                      label: 'Shared Store',
                      value: readiness.rateLimiting.sharedAcrossInstances ? 'Yes' : 'No',
                      mono: true,
                    },
                  ]}
                  footerText="Credentials and key prefixes hidden"
                  details={
                    <p className="text-[11px] text-[#c6dce8]">
                      {readiness.rateLimiting.message ?? 'No extra diagnostic note.'}
                    </p>
                  }
                />
              ) : null}
            </>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredServices.length === 0 ? (
            <div className="lg-admin-panel p-6 text-center text-xs text-[#96b3c4]">
              No monitoring entries match your current filter.
            </div>
          ) : (
            <div
              className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
              style={{ perspective: '1200px' }}
            >
              {filteredServices.map((s) => {
                const canon = normalizeServiceStatus(s.status);
                return (
                  <AnimatedManagementCard
                    key={s.key}
                    category={activeMeta.label}
                    title={s.label}
                    subtitle={s.key}
                    leading={<StatusIcon status={canon} />}
                    statusLabel={s.status}
                    variant={statusToVariant(canon)}
                    className={canon === 'UNAVAILABLE' ? 'lg-admin-critical-pulse' : undefined}
                    metadata={[
                      { label: 'State', value: canon, mono: true },
                      {
                        label: 'Freshness',
                        value: capturedAt ? formatIstDateTime(capturedAt) : 'Unknown',
                        mono: true,
                      },
                    ]}
                    footerText="Source: /admin/services/health"
                    details={<p className="text-[11px] text-[#c6dce8]">{s.detail}</p>}
                  />
                );
              })}
            </div>
          )}

          {/* Additional real readiness diagnostics for API & Services */}
          {activeTab === 'api-monitoring' && readiness?.eventDistribution ? (
            <div
              className="grid items-start gap-4 sm:grid-cols-2"
              style={{ perspective: '1200px' }}
            >
              <AnimatedManagementCard
                category="Event Distribution"
                title="SSE Pub/Sub Transport"
                subtitle={readiness.eventDistribution.mode}
                leading={<Radio className="h-4.5 w-4.5" />}
                statusLabel={
                  readiness.eventDistribution.crossInstanceActive ? 'CONNECTED' : 'FALLBACK'
                }
                variant={readiness.eventDistribution.crossInstanceActive ? 'emerald' : 'amber'}
                metadata={[
                  {
                    label: 'Publisher',
                    value: readiness.eventDistribution.publisherConnected ? 'Up' : 'Down',
                    mono: true,
                  },
                  {
                    label: 'Subscriber',
                    value: readiness.eventDistribution.subscriberConnected ? 'Up' : 'Down',
                    mono: true,
                  },
                ]}
                footerText={`Polling fallback: ${readiness.eventDistribution.pollingFallbackAvailable ? 'Available' : 'Unavailable'}`}
                details={
                  <p className="text-[11px] text-[#c6dce8]">
                    {readiness.eventDistribution.message ?? 'No extra diagnostic note.'}
                  </p>
                }
              />
              {readiness.service ? (
                <AnimatedManagementCard
                  category="API Service Identity"
                  title={readiness.service}
                  subtitle={readiness.phase ?? 'Runtime readiness'}
                  leading={<Server className="h-4.5 w-4.5" />}
                  statusLabel={readiness.status.toUpperCase()}
                  variant={readiness.status === 'ready' ? 'emerald' : 'amber'}
                  metadata={[
                    { label: 'Service', value: readiness.service, mono: true },
                    { label: 'Probe', value: readiness.status, mono: true },
                  ]}
                  footerText="Source: /health/ready"
                />
              ) : null}
            </div>
          ) : null}

          {/* Additional real adapter registry for Integrations */}
          {activeTab === 'integrations' && readiness?.integrations ? (
            <section className="lg-admin-panel p-4">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9ebcd0]">
                Adapter Configuration Snapshot (/health/ready)
              </h3>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Map Provider', value: readiness.integrations.mapProvider ?? 'unknown' },
                  {
                    label: 'Routing Provider',
                    value: readiness.integrations.routingProvider ?? 'unknown',
                  },
                  {
                    label: 'Traffic Provider',
                    value: readiness.integrations.trafficProvider ?? 'unknown',
                  },
                  {
                    label: 'Telemetry Mode',
                    value: readiness.integrations.telemetryMode ?? 'unknown',
                  },
                ].map((ad) => {
                  const unconfigured =
                    ad.value.toLowerCase() === 'unconfigured' ||
                    ad.value.toLowerCase() === 'unknown';
                  return (
                    <div
                      key={ad.label}
                      className="rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2.5 text-xs"
                    >
                      <p className="font-mono text-[9.5px] uppercase text-[#8eb0c3]">{ad.label}</p>
                      <p
                        className={`mt-1 font-mono text-[11px] font-bold ${
                          unconfigured ? 'text-[#ffd38f]' : 'text-[#7ef2d4]'
                        }`}
                      >
                        {ad.value}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
