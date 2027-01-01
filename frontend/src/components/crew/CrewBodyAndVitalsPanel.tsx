import { useEffect, useState } from 'react';
import {
  Activity,
  Droplets,
  Gauge,
  HeartPulse,
  RefreshCw,
  Thermometer,
  UserRound,
  Wind,
} from 'lucide-react';
import type { CrewActiveMission } from '../../services/crew.service';
import {
  fetchMissionVitalsLatestApi,
  isDispatcherVitalsPayload,
  type MetricSummaryCard,
  type PatientVitalsLatestPayload,
} from '../../services/vitals.service';
import { formatIstTime } from '../../utils/datetime';
import { ClinicianBodySystemVisual } from '../clinician/ClinicianBodySystemVisual';

interface CrewBodyAndVitalsPanelProps {
  mission: CrewActiveMission | null;
  onViewPatientDetails: () => void;
  onVitalsChange?: (vitals: PatientVitalsLatestPayload | null) => void;
}

function RealSparkline({ points, color }: { points: MetricSummaryCard['sparkline']; color: string }) {
  const vals = points
    .map((p) => p.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (vals.length < 2) {
    return (
      <svg viewBox="0 0 54 18" className="h-4 w-14 shrink-0" aria-hidden="true">
        <line
          x1="0"
          y1="9"
          x2="54"
          y2="9"
          stroke="#2a556e"
          strokeWidth="1.4"
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const coords = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * 54;
    const y = 16 - ((v - min) / span) * 13;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg viewBox="0 0 54 18" className="h-4 w-14 shrink-0" aria-hidden="true">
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

function formatMetricValue(m: MetricSummaryCard | undefined): string {
  if (!m || m.value === null) return '—';
  if (m.key === 'blood_pressure') {
    return m.secondaryValue !== null
      ? `${Math.round(m.value)}/${Math.round(m.secondaryValue)}`
      : `${Math.round(m.value)}`;
  }
  if (m.key === 'temperature_c') return m.value.toFixed(1);
  return String(Math.round(m.value));
}

export function CrewBodyAndVitalsPanel({
  mission,
  onViewPatientDetails,
  onVitalsChange,
}: CrewBodyAndVitalsPanelProps) {
  const [vitals, setVitals] = useState<PatientVitalsLatestPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const missionId = mission?.id ?? null;
  const awaitingAck = mission?.assignmentStatus === 'OFFERED';

  const loadVitals = (signal?: AbortSignal) => {
    if (!missionId || awaitingAck) {
      setVitals(null);
      setError(null);
      onVitalsChange?.(null);
      return;
    }
    setLoading(true);
    setError(null);
    fetchMissionVitalsLatestApi(missionId, signal)
      .then((res) => {
        if (signal?.aborted) return;
        if (!isDispatcherVitalsPayload(res)) {
          setVitals(res);
          onVitalsChange?.(res);
        } else {
          setVitals(null);
          onVitalsChange?.(null);
        }
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setVitals(null);
        onVitalsChange?.(null);
        setError(err instanceof Error ? err.message : 'Unable to load vitals.');
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    loadVitals(controller.signal);
    if (awaitingAck) {
      return () => controller.abort();
    }
    const t = window.setInterval(() => loadVitals(), 30_000);
    return () => {
      controller.abort();
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId, awaitingAck]);

  const cleanPatientName = mission?.patient?.displayName
    ? mission.patient.displayName.replace(/\s*\[DEMO\]/gi, '')
    : 'Unlinked Patient';

  const freshness = vitals?.overallFreshness ?? 'UNAVAILABLE';
  const badgeTone =
    freshness === 'CURRENT'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : freshness === 'DELAYED' || freshness === 'STALE'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#64748b]/45 bg-[#64748b]/18 text-[#cbd5e1]';

  const metricDefs = [
    {
      key: 'heartRate',
      label: 'Heart Rate',
      unit: 'bpm',
      icon: HeartPulse,
      color: '#ff7888',
      metric: vitals?.metrics.heartRate,
    },
    {
      key: 'spo2',
      label: 'SpO₂',
      unit: '%',
      icon: Droplets,
      color: '#38e8ff',
      metric: vitals?.metrics.spo2,
    },
    {
      key: 'temperature',
      label: 'Temp',
      unit: '°C',
      icon: Thermometer,
      color: '#7ef2d4',
      metric: vitals?.metrics.temperature,
    },
    {
      key: 'bloodPressure',
      label: 'BP',
      unit: 'mmHg',
      icon: Gauge,
      color: '#c4b5fd',
      metric: vitals?.metrics.bloodPressure,
    },
    {
      key: 'respiratoryRate',
      label: 'Resp. Rate',
      unit: '/min',
      icon: Wind,
      color: '#a9c2d0',
      metric: vitals?.metrics.respiratoryRate,
    },
  ];

  return (
    <section className="lg-crew-panel flex min-w-0 flex-col gap-4 overflow-hidden rounded-2xl border border-[#17445b] bg-[#0d2232]/90 p-4">
      {/* Top: Shared Interactive 3D Human Anatomical System (BodyParts3D 4.0) */}
      <ClinicianBodySystemVisual />

      {/* Right: Patient Identity + Live Database Vitals */}
      <div className="flex min-w-0 flex-col justify-between">
        <div>
          {/* Patient compact header */}
          <button
            type="button"
            onClick={onViewPatientDetails}
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b]/80 bg-[#061c2c] px-3 py-2 text-left transition-colors hover:border-[#38bfc4]/60"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#38bfc4]/40 bg-[#0d2b40] text-[#7ef2d4]">
                <UserRound className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-xs font-extrabold text-[#eaf7fc]">
                  {cleanPatientName}
                </p>
                <p className="truncate font-mono text-[9.5px] text-[#91a7b6]">
                  Ref: {mission?.patient?.refCode ?? '—'} · Lang:{' '}
                  {mission?.patient?.preferredLanguage ?? '—'}
                </p>
              </div>
            </div>
            <span className="shrink-0 font-mono text-[9px] font-bold text-[#38bfc4]">
              Details →
            </span>
          </button>

          {/* Vitals header */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-[#38bfc4]" aria-hidden="true" />
              <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Vital Signs</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${badgeTone}`}>
                {vitals?.hasReadings ? freshness : 'AWAITING'}
              </span>
              <button
                type="button"
                onClick={() => loadVitals()}
                aria-label="Refresh vitals"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] text-[#91a7b6] hover:border-[#38bfc4] hover:text-white"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            </div>
          </div>

          {awaitingAck ? (
            <p
              role="status"
              className="mt-2 rounded-lg border border-[#ffb547]/40 bg-[#ffb547]/12 px-2.5 py-1.5 text-[10.5px] text-[#ffd38f]"
            >
              Pending crew acknowledgement — acknowledge this mission assignment to view authorized patient vitals.
            </p>
          ) : error ? (
            <p role="alert" className="mt-2 rounded-lg border border-[#ff4d61]/40 bg-[#ff4d61]/15 px-2.5 py-1.5 text-[10.5px] text-[#ff9aa6]">
              {error}
            </p>
          ) : null}

          <ul className="mt-2.5 space-y-1.5">
            {metricDefs.map(({ key, label, unit, icon: Icon, color, metric }) => {
              const displayVal = formatMetricValue(metric);
              const recorded = metric?.recordedAt ? formatIstTime(metric.recordedAt) : null;
              return (
                <li
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/95 px-2.5 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden="true" />
                    <div className="min-w-0 leading-tight">
                      <p className="font-mono text-sm font-extrabold text-[#eaf7fc] tabular-nums">
                        {displayVal}{' '}
                        <span className="text-[10px] font-normal text-[#91a7b6]">{unit}</span>
                      </p>
                      <p className="truncate text-[9.5px] text-[#91a7b6]">
                        {label}
                        {recorded ? ` · ${recorded}` : ' · Not recorded'}
                      </p>
                    </div>
                  </div>
                  <RealSparkline points={metric?.sparkline ?? []} color={color} />
                </li>
              );
            })}
          </ul>
        </div>

        {/* Honest provenance footer */}
        <p className="mt-2 rounded-lg border border-[#17445b]/60 bg-[#051828] px-2.5 py-1 text-center font-mono text-[9px] text-[#91a7b6]">
          {vitals?.isSimulatedDemo
            ? 'SIMULATED DEMO DATA · DB-persisted prototype vitals'
            : vitals?.hasReadings
              ? `Source: ${vitals.sourceType}`
              : 'No monitor connected · Awaiting recorded readings'}
        </p>
      </div>
    </section>
  );
}
