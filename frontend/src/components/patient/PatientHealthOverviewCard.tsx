import {
  Activity,
  ArrowRight,
  Droplet,
  HeartPulse,
  Thermometer,
  Wind,
} from 'lucide-react';
import type {
  MetricSummaryCard,
  PatientVitalsLatestPayload,
} from '../../services/vitals.service';
import {
  formatMetricValue,
  FreshnessBadge,
  HealthSourceBadge,
  VitalSparkline,
} from '../vitals/VitalsDisplay';
import { formatIstTime } from '../../utils/datetime';

interface PatientHealthOverviewCardProps {
  vitals: PatientVitalsLatestPayload | null;
  loading?: boolean;
  error?: string | null;
  onViewDetails: () => void;
}

function DeltaPill({ card }: { card: MetricSummaryCard }) {
  if (card.delta === null) return <span className="font-mono text-[10px] text-[#6d8591]">—</span>;
  const sign = card.delta > 0 ? '+' : '';
  const rounded = card.key === 'temperature_c' ? card.delta.toFixed(1) : Math.round(card.delta);
  return (
    <span className="shrink-0 whitespace-nowrap font-mono text-[10px] font-semibold text-[#3c5966]">
      {sign}
      {rounded} prev
    </span>
  );
}

/**
 * Centralized database-driven Health Overview (5 primary metric cards).
 * Displays only persisted backend readings with explicit source & freshness indicators.
 */
export function PatientHealthOverviewCard({
  vitals,
  loading = false,
  error = null,
  onViewDetails,
}: PatientHealthOverviewCardProps) {
  const cards = vitals
    ? ([
        { card: vitals.metrics.heartRate, Icon: HeartPulse, color: '#077d73' },
        { card: vitals.metrics.spo2, Icon: Droplet, color: '#d7263d' },
        { card: vitals.metrics.bloodPressure, Icon: Activity, color: '#0b6c7a' },
        { card: vitals.metrics.temperature, Icon: Thermometer, color: '#c25412' },
        { card: vitals.metrics.respiratoryRate, Icon: Wind, color: '#245d9b' },
      ] as const)
    : [];

  return (
    <section className="lg-patient-card relative flex flex-col justify-between overflow-hidden p-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-[#077d73]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#102533]">Health Overview</h3>
          </div>
          <button
            type="button"
            onClick={onViewDetails}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#077d73] hover:underline"
          >
            <span>View Details</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Source & Simulator Status Bar */}
        {vitals ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <HealthSourceBadge sourceType={vitals.sourceType} />
            <FreshnessBadge freshness={vitals.overallFreshness} />
            {vitals.simulator.active ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#077d73]/25 bg-[#e6faf8] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#06655d]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#00a99d]" aria-hidden="true" />
                Live Sim ({Math.round(vitals.simulator.intervalMs / 1000)}s)
              </span>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-[#b42332]/25 bg-[#fce8e9] px-3 py-2 text-xs text-[#b42332]"
          >
            {error}
          </p>
        ) : loading && !vitals ? (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-[#e3f2f1]" />
            ))}
          </div>
        ) : !vitals || !vitals.hasReadings ? (
          <p className="mt-4 rounded-xl border border-[#077d73]/18 bg-white/70 px-3 py-3 text-center text-[11px] font-medium text-[#46606d]">
            No health readings recorded yet. Open View Details to log a manual reading.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {cards.map(({ card, Icon, color }, idx) => (
              <div
                key={card.key}
                className={`flex flex-col justify-between rounded-2xl border border-white/90 bg-white/82 p-3 shadow-xs ${
                  idx === 4 ? 'col-span-2' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-[#172a40]">
                    <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden="true" />
                    <span className="truncate">{card.label}</span>
                  </span>
                  <DeltaPill card={card} />
                </div>

                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="font-mono text-lg leading-none font-bold text-[#102533] tabular-nums">
                    {formatMetricValue(card)}
                  </span>
                  <span className="text-[10px] font-medium text-[#526273]">{card.unit}</span>
                </div>

                <div className="mt-1">
                  <VitalSparkline points={card.sparkline} color={color} height={24} />
                </div>

                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-[#526273]">
                  <span className="truncate font-mono">{formatIstTime(card.recordedAt)}</span>
                  <span className="font-semibold uppercase">{card.freshness}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {vitals?.isSimulatedDemo ? (
          <p className="mt-3 rounded-xl border border-[#c27b0e]/25 bg-[#fff8ea] px-3 py-1.5 text-[11px] font-medium text-[#8a5104]">
            SIMULATED DEMO DATA — Synthetic readings persisted in the database for prototype demonstration.
          </p>
        ) : null}
      </div>
    </section>
  );
}
