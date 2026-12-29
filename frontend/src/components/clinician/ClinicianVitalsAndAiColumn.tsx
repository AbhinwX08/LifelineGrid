import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Gauge,
  HeartPulse,
  RefreshCw,
  Sparkles,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { ClinicianPacketSummary } from '../../services/clinician.service';
import type {
  MetricSummaryCard,
  PatientVitalsLatestPayload,
} from '../../services/vitals.service';
import { formatIstDateTime } from '../../utils/datetime';
import { FreshnessBadge, HealthSourceBadge } from '../vitals/VitalsDisplay';

interface ClinicianVitalsAndAiColumnProps {
  selectedPacket: ClinicianPacketSummary | null;
  vitals: PatientVitalsLatestPayload | null;
  vitalsLoading: boolean;
  vitalsError: string | null;
  onRefreshVitals: () => void;
  onOpenPacketReview: () => void;
}

function formatVitalValue(card: MetricSummaryCard | undefined): string {
  if (!card || card.value === null || !Number.isFinite(card.value)) return '—';
  if (card.key === 'blood_pressure') {
    return card.secondaryValue !== null && Number.isFinite(card.secondaryValue)
      ? `${card.value}/${card.secondaryValue}`
      : String(card.value);
  }
  return card.key === 'temperature_c' ? card.value.toFixed(1) : String(card.value);
}

function RealSparkline({
  points,
  color,
}: {
  points: MetricSummaryCard['sparkline'] | undefined;
  color: string;
}) {
  const vals = (points ?? [])
    .map((p) => p.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (vals.length < 2) return null;

  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const coords = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * 56;
    const y = 18 - ((v - min) / span) * 14;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg viewBox="0 0 56 20" className="h-5 w-14 shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  );
}

export function ClinicianVitalsAndAiColumn({
  selectedPacket,
  vitals,
  vitalsLoading,
  vitalsError,
  onRefreshVitals,
  onOpenPacketReview,
}: ClinicianVitalsAndAiColumnProps) {
  // Compact by default so Live Vitals stays the unmistakable primary focus
  const [checksOpen, setChecksOpen] = useState(false);

  // Deterministic non-AI record completeness check built ONLY from actual packet fields
  const verifiedChecks: string[] = [];
  const gapChecks: string[] = [];

  if (selectedPacket) {
    if (selectedPacket.patient_ref_code) {
      verifiedChecks.push(`Patient linked (${selectedPacket.patient_ref_code})`);
    } else {
      gapChecks.push('No patient linked');
    }

    if (selectedPacket.latest_review_outcome === 'APPROVED') {
      verifiedChecks.push('Review approved');
    } else {
      gapChecks.push('Review pending');
    }

    if (selectedPacket.open_clarifications > 0) {
      gapChecks.push(`${selectedPacket.open_clarifications} open question${selectedPacket.open_clarifications === 1 ? '' : 's'}`);
    }

    if (selectedPacket.capacity_confirmation_state === 'CONFIRMED_AVAILABLE') {
      verifiedChecks.push('Capacity confirmed');
    } else if (selectedPacket.capacity_confirmation_state === 'CONSTRAINED') {
      gapChecks.push('Capacity limited');
    } else {
      gapChecks.push('Capacity unconfirmed');
    }

    if (selectedPacket.is_simulated_eta) {
      gapChecks.push('ETA is estimated');
    }
  } else {
    gapChecks.push('Select a referral packet');
  }

  const vitalCards: Array<{
    key: string;
    label: string;
    fullName: string;
    unit: string;
    value: string;
    icon: typeof HeartPulse;
    color: string;
    alert?: string | null;
    sparkline?: MetricSummaryCard['sparkline'];
  }> = [
    {
      key: 'hr',
      label: 'HR',
      fullName: 'Heart Rate',
      unit: 'bpm',
      value: formatVitalValue(vitals?.metrics.heartRate),
      icon: HeartPulse,
      color: '#ff7888',
      alert: vitals?.metrics.heartRate.thresholdNotice,
      sparkline: vitals?.metrics.heartRate.sparkline,
    },
    {
      key: 'spo2',
      label: 'SpO₂',
      fullName: 'Oxygen Saturation',
      unit: '%',
      value: formatVitalValue(vitals?.metrics.spo2),
      icon: Droplets,
      color: '#38e8ff',
      alert: vitals?.metrics.spo2.thresholdNotice,
      sparkline: vitals?.metrics.spo2.sparkline,
    },
    {
      key: 'temp',
      label: 'Temp',
      fullName: 'Body Temperature',
      unit: '°C',
      value: formatVitalValue(vitals?.metrics.temperature),
      icon: Thermometer,
      color: '#7ef2d4',
      alert: vitals?.metrics.temperature.thresholdNotice,
      sparkline: vitals?.metrics.temperature.sparkline,
    },
    {
      key: 'rr',
      label: 'RR',
      fullName: 'Respiratory Rate',
      unit: 'br/m',
      value: formatVitalValue(vitals?.metrics.respiratoryRate),
      icon: Wind,
      color: '#93c5fd',
      alert: vitals?.metrics.respiratoryRate.thresholdNotice,
      sparkline: vitals?.metrics.respiratoryRate.sparkline,
    },
    {
      key: 'bp',
      label: 'BP',
      fullName: 'Blood Pressure',
      unit: 'mmHg',
      value: formatVitalValue(vitals?.metrics.bloodPressure),
      icon: Gauge,
      color: '#c4b5fd',
      alert: vitals?.metrics.bloodPressure.thresholdNotice,
      sparkline: vitals?.metrics.bloodPressure.sparkline,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3 xl:h-full">
      {/* Live Vitals — SINGLE primary location for current patient vital readings */}
      <section
        className="lg-clin-panel flex min-w-0 flex-1 flex-col justify-between p-4"
        aria-label="Live Vitals"
      >
        <div className="flex flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/70 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
              <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Live Vitals</h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {vitals ? (
                <>
                  <HealthSourceBadge sourceType={vitals.sourceType} dark />
                  <FreshnessBadge freshness={vitals.overallFreshness} dark />
                </>
              ) : (
                <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2 py-0.5 text-[9.5px] font-bold text-[#a9c2d0]">
                  {vitalsLoading ? 'Loading…' : 'Unavailable'}
                </span>
              )}
              <button
                type="button"
                onClick={onRefreshVitals}
                disabled={vitalsLoading}
                aria-label="Refresh live vitals"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${vitalsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            </div>
          </div>

          {vitalsError ? (
            <p role="alert" className="mt-2.5 text-[11px] text-[#ff9aa6]">
              {vitalsError}
            </p>
          ) : null}

          <ul className="mt-3 flex flex-1 flex-col justify-between gap-2.5">
            {vitalCards.map(({ key, label, fullName, unit, value, icon: Icon, color, alert, sparkline }) => (
              <li
                key={key}
                title={alert ?? undefined}
                className={`flex flex-1 flex-col justify-between gap-2 rounded-xl border bg-[#061c2c]/90 px-3.5 py-3 transition-colors ${
                  alert ? 'border-[#ff6b7a]/55' : 'border-[#17445b]/80 hover:border-[#27e8f2]/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#17445b]/80 bg-[#092337]"
                      aria-hidden="true"
                    >
                      <Icon className="h-3.5 w-3.5" style={{ color }} />
                    </span>
                    <span className="truncate text-xs font-semibold text-[#eaf7fc]">
                      {fullName}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#96b3c4]">
                    {label}
                    {alert ? (
                      <span className="ml-1.5 font-sans font-semibold text-[#ff9aa6]">• Alert</span>
                    ) : null}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <RealSparkline points={sparkline} color={color} />
                  <p className="ml-auto whitespace-nowrap text-right font-mono text-lg font-bold leading-none text-[#eaf7fc] tabular-nums">
                    {value}
                    <span className="ml-1 text-[10.5px] font-normal text-[#96b3c4]">{unit}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-3 border-t border-[#17445b]/60 pt-2.5 text-[10.5px] text-[#96b3c4]">
          {vitals?.hasReadings && vitals.lastRecordedAt
            ? `Updated: ${formatIstDateTime(vitals.lastRecordedAt)}${vitals.isSimulatedDemo ? ' · Demo data' : ''}`
            : 'No vital readings recorded yet.'}
        </p>
      </section>

      {/* Compact collapsible Record Completeness Check (unique non-AI functionality preserved) */}
      <section
        aria-label="Record Completeness Check"
        className="lg-clin-vitalis-panel overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={checksOpen}
          onClick={() => setChecksOpen((p) => !p)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
            <span className="font-display text-[11px] font-extrabold tracking-wide text-[#ede9fe]">
              VITALIS CHECK
            </span>
            <span className="rounded-full border border-[#a78bfa]/35 bg-[#5b46d9]/25 px-1.5 py-0.5 text-[9px] font-semibold text-[#e9d5ff]">
              {verifiedChecks.length} OK · {gapChecks.length} note{gapChecks.length === 1 ? '' : 's'}
            </span>
          </span>
          {checksOpen ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#ddd6fe]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#ddd6fe]" aria-hidden="true" />
          )}
        </button>

        {checksOpen ? (
          <div className="space-y-2 border-t border-[#7c5cfc]/30 px-3.5 pt-2.5 pb-3">
            <p className="text-[10.5px] text-[#d9d6fe]">
              Non-AI completeness check of saved records only.
            </p>
            <ul className="space-y-1 text-[11px]">
              {verifiedChecks.map((item) => (
                <li key={item} className="flex items-start gap-1.5 text-[#99f6e4]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2dd4bf]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
              {gapChecks.map((item) => (
                <li key={item} className="flex items-start gap-1.5 text-[#fde68a]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fbbf24]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onOpenPacketReview}
              className="lg-clin-vitalis-btn inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
            >
              <span>Open Packet Review</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
