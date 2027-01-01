import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Clock,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  AreaSparkline,
  BarSparkline,
  LineSparkline,
  useSparklineHover,
} from '../ui/bklit-sparkline';
import type {
  MapAmbulance,
  OperationalTrendsPayload,
} from '../../services/command-centre.service';
import type { DispatcherSectionId } from './DispatcherSidebar';

interface SparkDatum {
  label: string;
  value: number;
}

interface DispatcherKpiRowProps {
  activeIncidents: number;
  escalatedCount: number;
  availableAmbulances: number;
  totalAmbulances: number;
  verifiedReadyAmbulances: number;
  ambulances: MapAmbulance[];
  hospitalsVerified: number;
  hospitalsTotal: number;
  networkHealthLabel: string;
  networkHealthDetail: string;
  networkHealthTone: 'ok' | 'warn' | 'bad';
  weeklyTrends: OperationalTrendsPayload | null;
  onNavigate: (section: DispatcherSectionId) => void;
}

function toSparkSeries(labels: string[] | undefined, data: number[] | undefined): SparkDatum[] {
  if (!labels || !data || data.length === 0) return [];
  return data.map((value, idx) => ({
    label: labels[idx] ?? `Pt ${idx + 1}`,
    value: Number.isFinite(value) ? value : 0,
  }));
}

export function DispatcherKpiRow({
  activeIncidents,
  escalatedCount,
  availableAmbulances,
  totalAmbulances,
  verifiedReadyAmbulances,
  ambulances,
  hospitalsVerified,
  hospitalsTotal,
  networkHealthLabel,
  networkHealthDetail,
  networkHealthTone,
  weeklyTrends,
  onNavigate,
}: DispatcherKpiRowProps) {
  const missionHover = useSparklineHover<SparkDatum>();
  const refHover = useSparklineHover<SparkDatum>();
  const trustHover = useSparklineHover<SparkDatum>();

  const missionSeries = useMemo(
    () =>
      toSparkSeries(
        weeklyTrends?.metrics.missionsCreated.labels,
        weeklyTrends?.metrics.missionsCreated.data
      ),
    [weeklyTrends]
  );

  const referralSeries = useMemo(
    () =>
      toSparkSeries(
        weeklyTrends?.metrics.referralsAccepted.labels,
        weeklyTrends?.metrics.referralsAccepted.data
      ),
    [weeklyTrends]
  );

  const trustSeries = useMemo(
    () =>
      toSparkSeries(
        weeklyTrends?.metrics.trustnetActivity.labels,
        weeklyTrends?.metrics.trustnetActivity.data
      ),
    [weeklyTrends]
  );

  const fleetCounts = useMemo(() => {
    const avail = ambulances.filter((a) => a.operationalStatus === 'AVAILABLE').length;
    const active = ambulances.filter((a) =>
      ['EN_ROUTE', 'ASSIGNED', 'TRANSPORTING', 'ON_MISSION'].includes(a.operationalStatus)
    ).length;
    const oos = ambulances.filter((a) =>
      ['SUSPENDED', 'OUT_OF_SERVICE', 'MAINTENANCE'].includes(a.operationalStatus)
    ).length;
    const other = Math.max(0, ambulances.length - avail - active - oos);
    const denom = Math.max(1, ambulances.length);
    return {
      availPct: (avail / denom) * 100,
      activePct: (active / denom) * 100,
      otherPct: (other / denom) * 100,
      oosPct: (oos / denom) * 100,
    };
  }, [ambulances]);

  const verifiedPct =
    hospitalsTotal > 0 ? Math.min(100, Math.round((hospitalsVerified / hospitalsTotal) * 100)) : 0;

  const healthColor =
    networkHealthTone === 'ok'
      ? 'text-[#00c99a]'
      : networkHealthTone === 'warn'
        ? 'text-[#ffb547]'
        : 'text-[#ff4d61]';

  return (
    <section
      aria-label="Key operational metrics"
      className="grid grid-cols-1 gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      {/* 1. Active Incidents + real DB weekly mission sparkline */}
      <button
        type="button"
        onClick={() => onNavigate('incidents')}
        className="lg-dispatch-kpi group flex cursor-pointer flex-col justify-between gap-2 p-3.5 text-left"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#a9c2d0]">Active Incidents</p>
            <p className="mt-0.5 font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {activeIncidents}
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ff4d61]/18 text-[#ff4d61]">
            <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>

        {missionSeries.length > 1 ? (
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            <AreaSparkline
              data={missionSeries}
              dataKey="value"
              color="#ff5c72"
              fill="gradient"
              fillOpacity={0.32}
              strokeWidth={1.6}
              height={26}
              aria-label="Weekly missions created trend (synthetic demo DB)"
              {...missionHover.sparklineProps}
            />
          </div>
        ) : null}

        <div className="flex w-full items-center justify-between gap-2 font-mono text-[10px]">
          <span className="truncate text-[#ff8f9c]">{escalatedCount} escalated</span>
          <span className="shrink-0 text-[#84a6b8]">
            {missionHover.datum
              ? `${missionHover.datum.label}: ${missionHover.datum.value}`
              : '7d DB'}
          </span>
        </div>
      </button>

      {/* 2. Available Ambulances + segmented fleet breakdown bar */}
      <button
        type="button"
        onClick={() => onNavigate('fleet')}
        className="lg-dispatch-kpi flex cursor-pointer flex-col justify-between gap-2 p-3.5 text-left"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#a9c2d0]">Available Ambulances</p>
            <p className="mt-0.5 font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {availableAmbulances}{' '}
              <span className="text-sm font-semibold text-[#96b3c4]">/ {totalAmbulances}</span>
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#00d5e8]/18 text-[#27e8f2]">
            <Truck className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>

        <div
          className="flex h-2 w-full overflow-hidden rounded-full bg-[#0c2638]"
          role="img"
          aria-label="Fleet status distribution bar"
        >
          <span style={{ width: `${fleetCounts.availPct}%` }} className="bg-[#00c99a]" />
          <span style={{ width: `${fleetCounts.activePct}%` }} className="bg-[#22d3ee]" />
          <span style={{ width: `${fleetCounts.otherPct}%` }} className="bg-[#f59e0b]" />
          <span style={{ width: `${fleetCounts.oosPct}%` }} className="bg-[#ef4444]" />
        </div>

        <div className="flex w-full items-center justify-between gap-2 font-mono text-[10px]">
          <span className="truncate text-[#7ef2d4]">{verifiedReadyAmbulances} verified ready</span>
          <span className="shrink-0 text-[#84a6b8]">
            {totalAmbulances > 0
              ? `${Math.round((availableAmbulances / totalAmbulances) * 100)}%`
              : '0%'}
          </span>
        </div>
      </button>

      {/* 3. Avg Response Time (truthful — never fabricated!) */}
      <button
        type="button"
        onClick={() => onNavigate('analytics')}
        className="lg-dispatch-kpi flex cursor-pointer flex-col justify-between gap-2 p-3.5 text-left"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#a9c2d0]">Avg Response Time</p>
            <p className="mt-0.5 font-display text-2xl leading-tight font-extrabold text-[#eaf7fc]">
              —
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#35bceb]/18 text-[#35bceb]">
            <Clock className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex h-[26px] w-full items-center">
          <div className="w-full border-t border-dashed border-[#2b5b73]" />
        </div>

        <div className="flex w-full items-center justify-between gap-2 font-mono text-[10px]">
          <span className="truncate text-[#96b3c4]">Unavailable (sim mode)</span>
          <span className="shrink-0 text-[#6e90a3]">No live GPS</span>
        </div>
      </button>

      {/* 4. Hospitals Verified + real weekly accepted referrals sparkline */}
      <button
        type="button"
        onClick={() => onNavigate('hospitals')}
        className="lg-dispatch-kpi flex cursor-pointer flex-col justify-between gap-2 p-3.5 text-left"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#a9c2d0]">Hospitals Verified</p>
            <p className="mt-0.5 font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {hospitalsVerified}{' '}
              <span className="text-sm font-semibold text-[#96b3c4]">/ {hospitalsTotal}</span>
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#00bfa6]/18 text-[#00c99a]">
            <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>

        {referralSeries.length > 1 ? (
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            <BarSparkline
              data={referralSeries}
              dataKey="value"
              color="#00c99a"
              barGap={2}
              barRadius={1.5}
              height={26}
              aria-label="Weekly accepted referrals trend (synthetic demo DB)"
              {...refHover.sparklineProps}
            />
          </div>
        ) : (
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#0c2638]">
            <span style={{ width: `${verifiedPct}%` }} className="block h-full bg-[#00c99a]" />
          </div>
        )}

        <div className="flex w-full items-center justify-between gap-2 font-mono text-[10px]">
          <span className="truncate text-[#a9c2d0]">Capacity tracked apart</span>
          <span className="shrink-0 text-[#84a6b8]">
            {refHover.datum
              ? `${refHover.datum.label}: ${refHover.datum.value}`
              : `${verifiedPct}%`}
          </span>
        </div>
      </button>

      {/* 5. Network Health + real weekly TRUSTNET activity sparkline */}
      <button
        type="button"
        onClick={() => onNavigate('reports')}
        title={networkHealthDetail}
        className="lg-dispatch-kpi flex cursor-pointer flex-col justify-between gap-2 p-3.5 text-left"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#a9c2d0]">Network Health</p>
            <p className={`mt-0.5 font-display text-xl leading-tight font-extrabold ${healthColor}`}>
              {networkHealthLabel}
            </p>
          </div>
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0d2b40] ${healthColor}`}
          >
            {networkHealthTone === 'ok' ? (
              <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <Activity className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </span>
        </div>

        {trustSeries.length > 1 ? (
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            <LineSparkline
              data={trustSeries}
              dataKey="value"
              color={networkHealthTone === 'ok' ? '#22d3ee' : '#f59e0b'}
              strokeWidth={1.6}
              endDot
              height={26}
              aria-label="Weekly TRUSTNET verification activity trend"
              {...trustHover.sparklineProps}
            />
          </div>
        ) : null}

        <div className="flex w-full items-center justify-between gap-2 font-mono text-[10px]">
          <span className="truncate text-[#96b3c4]">{networkHealthDetail}</span>
          <span className="shrink-0 text-[#84a6b8]">
            {trustHover.datum
              ? `${trustHover.datum.label}: ${trustHover.datum.value}`
              : '7d DB'}
          </span>
        </div>
      </button>
    </section>
  );
}
