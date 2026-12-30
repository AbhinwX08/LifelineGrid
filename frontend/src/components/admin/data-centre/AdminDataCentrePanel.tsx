import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Database,
  HeartPulse,
  RefreshCw,
} from 'lucide-react';
import type { AdminAnalyticsPayload } from '../../../services/admin.service';
import {
  fetchVitalsOversightApi,
  type AdminVitalsOversightPayload,
} from '../../../services/vitals.service';
import { formatIstDateTime } from '../../../utils/datetime';
import { HealthSourceBadge } from '../../vitals/VitalsDisplay';
import { ReferenceRadialRingCard } from './ReferenceRadialRingCard';
import { formatOptionalMetric, type RadialSegmentDatum } from './dataMetrics';

export type DataCentreTab = 'analytics' | 'vitals';

interface AdminDataCentrePanelProps {
  analytics: AdminAnalyticsPayload;
  onOpenReports: () => void;
}

const SOURCE_COLORS: Record<string, string> = {
  REAL_DEVICE: '#00c99a',
  CLINICAL_RECORD: '#27e8f2',
  MANUAL_ENTRY: '#7c5cfc',
  SIMULATED_DEMO: '#f97316',
  UNAVAILABLE: '#64748b',
};

export function AdminDataCentrePanel({
  analytics,
  onOpenReports,
}: AdminDataCentrePanelProps) {
  const [activeTab, setActiveTab] = useState<DataCentreTab>('analytics');
  const [analyticsScope, setAnalyticsScope] = useState<'referrals' | 'missions'>('referrals');
  const [oversight, setOversight] = useState<AdminVitalsOversightPayload | null>(null);
  const [oversightLoading, setOversightLoading] = useState(false);
  const [oversightError, setOversightError] = useState<string | null>(null);

  const loadOversight = useCallback(async (signal?: AbortSignal) => {
    setOversightLoading(true);
    try {
      const res = await fetchVitalsOversightApi(signal);
      if (!signal?.aborted) {
        setOversight(res);
        setOversightError(null);
      }
    } catch (err) {
      if (!signal?.aborted) {
        setOversightError(
          err instanceof Error ? err.message : 'Unable to load vitals data sources.'
        );
      }
    } finally {
      if (!signal?.aborted) setOversightLoading(false);
    }
  }, []);

  // Load Vitals oversight only when the Vitals Data Sources tab is opened (avoids unnecessary initial polling)
  useEffect(() => {
    if (activeTab !== 'vitals' || oversight !== null) return;
    const controller = new AbortController();
    void loadOversight(controller.signal);
    return () => controller.abort();
  }, [activeTab, oversight, loadOversight]);

  const referralItems: RadialSegmentDatum[] = useMemo(() => {
    const otherOrExpired = Math.max(
      0,
      analytics.referrals.sampleSize -
        analytics.referrals.accepted -
        analytics.referrals.pending -
        analytics.referrals.declined
    );
    const items: RadialSegmentDatum[] = [
      {
        id: 'ref-accepted',
        label: 'Accepted',
        value: analytics.referrals.accepted,
        color: '#00c99a',
        description: 'Hospital referrals explicitly accepted or handover acknowledged.',
      },
      {
        id: 'ref-pending',
        label: 'Pending',
        value: analytics.referrals.pending,
        color: '#27e8f2',
        description: 'Referrals awaiting decision or clarification.',
      },
      {
        id: 'ref-declined',
        label: 'Declined',
        value: analytics.referrals.declined,
        color: '#ff4d61',
        description: 'Referrals explicitly declined by the receiving hospital.',
      },
    ];
    if (otherOrExpired > 0) {
      items.push({
        id: 'ref-expired',
        label: 'Expired / Other',
        value: otherOrExpired,
        color: '#f59e0b',
        description: 'Referrals expired or in another non-active outcome state.',
      });
    }
    return items;
  }, [analytics.referrals]);

  const missionItems: RadialSegmentDatum[] = useMemo(() => {
    const inProgressOrPending = Math.max(
      0,
      analytics.handovers.initiated - analytics.handovers.completed
    );
    return [
      {
        id: 'ho-done',
        label: 'Completed',
        value: analytics.handovers.completed,
        color: '#00c99a',
        description: 'Handover records completed or acknowledged by the facility.',
      },
      {
        id: 'ho-pending',
        label: 'In Progress',
        value: inProgressOrPending,
        color: '#7c5cfc',
        description: 'Initiated handovers not yet marked completed.',
      },
    ];
  }, [analytics.handovers]);

  const vitalsSourceItems: RadialSegmentDatum[] = useMemo(() => {
    if (!oversight) return [];
    return oversight.bySourceType.map((s) => ({
      id: `src-${s.sourceType}`,
      label: s.sourceType.replaceAll('_', ' '),
      value: s.count,
      color: SOURCE_COLORS[s.sourceType] ?? '#f59e0b',
      description: `Aggregate observation count from source type ${s.sourceType}. No raw patient readings exposed.`,
    }));
  }, [oversight]);

  return (
    <section
      aria-label="Unified Data & Insights Centre"
      className="lg-admin-panel overflow-hidden"
    >
      {/* Unified Category Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-3">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
            Data &amp; Insights Centre
          </h2>
          <span className="rounded-full border border-[#ffb547]/40 bg-[#ffb547]/12 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            SYNTHETIC DB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Data & Insights categories"
            className="inline-flex flex-wrap rounded-xl border border-[#17445b] bg-[#041422] p-0.5 text-[11px]"
          >
            {(
              [
                ['analytics', 'Platform Analytics', BarChart3],
                ['vitals', 'Vitals Data Sources', HeartPulse],
              ] as const
            ).map(([id, label, Icon]) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#27e8f2] ${
                    selected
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

          <button
            type="button"
            onClick={onOpenReports}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            Reports &amp; Insights →
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="p-4">
        {activeTab === 'analytics' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_270px]">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex gap-1.5">
                  {(
                    [
                      ['referrals', 'Referral Breakdown'],
                      ['missions', 'Missions & Handovers'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={analyticsScope === k}
                      onClick={() => setAnalyticsScope(k)}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                        analyticsScope === k
                          ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#eaf7fc]'
                          : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[10px] text-[#8eb0c3]">
                  Persisted timestamps · No invented trends
                </span>
              </div>

              <ReferenceRadialRingCard
                items={analyticsScope === 'referrals' ? referralItems : missionItems}
                title={
                  analyticsScope === 'referrals'
                    ? 'Referral Outcomes Share'
                    : 'Handover Completion Share'
                }
                subtitle={
                  analyticsScope === 'referrals'
                    ? `Mutually exclusive outcomes · n=${analytics.referrals.sampleSize} referrals`
                    : `n=${analytics.handovers.initiated} initiated handovers (${analytics.missions.sampleSize} missions)`
                }
                sourceTag="PERSISTED SYNTHETIC"
                unitLabel={analyticsScope === 'referrals' ? 'referrals' : 'handovers'}
                ariaLabel={`Interactive radial ring chart showing ${analyticsScope} distribution`}
              />
            </div>

            {/* Companion Exact Metrics Stack (no fake deltas/arrows) */}
            <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-1">
              {[
                {
                  label: 'Avg Assignment Time',
                  value: formatOptionalMetric(analytics.missions.avgMinutesToAssignment, ' min'),
                  sub: `n=${analytics.missions.sampleSize} missions`,
                },
                {
                  label: 'Avg Crew Ack Time',
                  value: formatOptionalMetric(analytics.missions.avgMinutesToCrewAck, ' min'),
                  sub: 'Persisted timestamps',
                },
                {
                  label: 'Avg Handover Duration',
                  value: formatOptionalMetric(analytics.handovers.avgDurationMinutes, ' min'),
                  sub: `${analytics.handovers.completed}/${analytics.handovers.initiated} completed`,
                },
                {
                  label: 'Unconfirmed Capacity',
                  value: formatOptionalMetric(analytics.referrals.unconfirmedCapacity),
                  sub: 'Overlapping flag on referrals',
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="flex flex-col justify-between rounded-xl border border-[#17445b] bg-[#061c2c] p-3"
                >
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#8eb0c3]">
                    {m.label}
                  </p>
                  <p className="mt-1 font-display text-lg font-extrabold text-[#eaf7fc] tabular-nums">
                    {m.value}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#96b3c4]">{m.sub}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#9ebcd0]">
                Aggregate observation source registry only — individual patient readings remain restricted.
              </p>
              <button
                type="button"
                onClick={() => void loadOversight()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1 text-[11px] font-semibold text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-white"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh Sources
              </button>
            </div>

            {oversightError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#ff4d61]/45 bg-[#2a161c] p-3 text-xs text-[#fecdd3]"
              >
                {oversightError}
              </div>
            ) : oversightLoading && !oversight ? (
              <p className="rounded-xl border border-[#17445b] bg-[#061c2c] p-6 text-center text-xs text-[#96b3c4]">
                Loading vitals source registry…
              </p>
            ) : oversight ? (
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_270px]">
                <ReferenceRadialRingCard
                  items={vitalsSourceItems}
                  title="Vitals Observation Sources"
                  subtitle="Aggregate source distribution across persisted observations"
                  sourceTag={oversight.simulator.active ? 'SIMULATOR ACTIVE' : 'SIMULATOR PAUSED'}
                  unitLabel="obs"
                  ariaLabel="Interactive radial ring chart showing vitals observation source distribution"
                />

                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-1">
                    <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                      <p className="font-mono text-[10px] uppercase text-[#8eb0c3]">
                        Total Observations
                      </p>
                      <p className="mt-1 font-display text-lg font-extrabold text-[#eaf7fc] tabular-nums">
                        {oversight.totalObservations}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                      <p className="font-mono text-[10px] uppercase text-[#8eb0c3]">
                        Simulator Status
                      </p>
                      <p
                        className={`mt-1 font-mono text-xs font-bold ${
                          oversight.simulator.active ? 'text-[#7ef2d4]' : 'text-[#ffd38f]'
                        }`}
                      >
                        {oversight.simulator.active ? 'ACTIVE' : 'PAUSED / OFF'} ·{' '}
                        {Math.round(oversight.simulator.intervalMs / 1000)}s
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                      <p className="font-mono text-[10px] uppercase text-[#8eb0c3]">
                        Latest Sync (IST)
                      </p>
                      <p className="mt-1 font-mono text-[11px] font-bold text-[#eaf7fc]">
                        {formatIstDateTime(oversight.latestObservationAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {oversight.bySourceType.map((s) => (
                      <span
                        key={s.sourceType}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#17445b] bg-[#061a2b] px-2.5 py-1 font-mono text-[10px] text-[#c6dce8]"
                      >
                        <HealthSourceBadge sourceType={s.sourceType} dark />
                        <span>{s.count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
