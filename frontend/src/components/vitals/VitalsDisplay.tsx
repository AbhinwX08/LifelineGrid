import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Droplet,
  HeartPulse,
  RefreshCw,
  ShieldAlert,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  fetchMissionVitalsLatestApi,
  fetchVitalsOversightApi,
  isDispatcherVitalsPayload,
  type AdminVitalsOversightPayload,
  type DispatcherVitalsCoordinationPayload,
  type MetricSummaryCard,
  type PatientVitalsLatestPayload,
  type SparklinePoint,
  type VitalFreshnessState,
  type VitalHistoryObservation,
  type VitalRangeKey,
  type VitalSourceType,
} from '../../services/vitals.service';
import { useWorkspaceSse } from '../../hooks/useWorkspaceSse';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';

export function formatSourceLabel(sourceType: VitalSourceType | string): string {
  switch (sourceType) {
    case 'SIMULATED_DEMO':
      return 'Demo Data';
    case 'MANUAL_ENTRY':
      return 'Manual Entry';
    case 'CLINICAL_RECORD':
      return 'Clinical Record';
    case 'REAL_DEVICE':
      return 'Live Device';
    default:
      return 'Unavailable';
  }
}

export function HealthSourceBadge({
  sourceType,
  dark = false,
}: {
  sourceType: VitalSourceType | string;
  dark?: boolean;
}) {
  const tone =
    sourceType === 'SIMULATED_DEMO'
      ? dark
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#c27b0e]/30 bg-[#fff4dd] text-[#8a5104]'
      : sourceType === 'MANUAL_ENTRY'
        ? dark
          ? 'border-[#27e8f2]/40 bg-[#27e8f2]/15 text-[#93f5fa]'
          : 'border-[#077d73]/30 bg-[#e2f6f4] text-[#066c5f]'
        : sourceType === 'CLINICAL_RECORD'
          ? dark
            ? 'border-[#7ef2d4]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
            : 'border-[#0b7b73]/35 bg-[#ddf5ef] text-[#066c5f]'
          : sourceType === 'REAL_DEVICE'
            ? dark
              ? 'border-[#00c99a]/50 bg-[#00c99a]/20 text-[#7ef2d4]'
              : 'border-[#066c5f]/35 bg-[#ddf5ef] text-[#066c5f]'
            : dark
              ? 'border-[#8495a3]/40 bg-[#8495a3]/15 text-[#c6d6e0]'
              : 'border-[#9aaab5]/40 bg-[#edf1f3] text-[#526273]';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide uppercase ${tone}`}
    >
      {formatSourceLabel(sourceType)}
    </span>
  );
}

export function FreshnessBadge({
  freshness,
  dark = false,
}: {
  freshness: VitalFreshnessState;
  dark?: boolean;
}) {
  const tone =
    freshness === 'CURRENT'
      ? dark
        ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
        : 'border-[#077d73]/30 bg-[#ddf5ef] text-[#066c5f]'
      : freshness === 'DELAYED'
        ? dark
          ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
          : 'border-[#c27b0e]/30 bg-[#fff4dd] text-[#8a5104]'
        : freshness === 'STALE'
          ? dark
            ? 'border-[#ff6b7a]/45 bg-[#ff4d61]/15 text-[#ff9aa6]'
            : 'border-[#b42332]/30 bg-[#fce8e9] text-[#b42332]'
          : dark
            ? 'border-[#8495a3]/40 bg-[#8495a3]/15 text-[#c6d6e0]'
            : 'border-[#9aaab5]/40 bg-[#edf1f3] text-[#526273]';

  const label =
    freshness === 'CURRENT'
      ? 'Current'
      : freshness === 'DELAYED'
        ? 'Delayed'
        : freshness === 'STALE'
          ? 'Outdated'
          : 'Unknown';

  return (
    <span
      title={`Freshness code: ${freshness}`}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${tone}`}
    >
      {label}
    </span>
  );
}

export function VitalSparkline({
  points,
  color = '#077d73',
  height = 28,
}: {
  points: SparklinePoint[];
  color?: string;
  height?: number;
}) {
  const valid = points.filter((p) => typeof p.value === 'number' && Number.isFinite(p.value));
  if (valid.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded bg-[#e8f4f3]/60 font-mono text-[10px] text-[#6d8591]"
        style={{ height }}
      >
        —
      </div>
    );
  }
  const vals = valid.map((p) => p.value as number);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 120;
  const coords = valid
    .map((p, i) => {
      const x = (i / (valid.length - 1)) * w;
      const y = height - 4 - (((p.value as number) - min) / span) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export function formatMetricValue(card: MetricSummaryCard): string {
  if (card.value === null) return '—';
  if (card.key === 'blood_pressure') {
    return `${Math.round(card.value)}/${card.secondaryValue !== null ? Math.round(card.secondaryValue) : '—'}`;
  }
  if (card.key === 'temperature_c') return card.value.toFixed(1);
  return String(Math.round(card.value));
}

export function HealthTrendChart({
  observations,
  range,
  onRangeChange,
}: {
  observations: VitalHistoryObservation[];
  range: VitalRangeKey;
  onRangeChange: (r: VitalRangeKey) => void;
}) {
  const [activeMetric, setActiveMetric] = useState<
    'heartRateBpm' | 'spo2Pct' | 'bloodPressure' | 'temperatureC' | 'respiratoryRate'
  >('heartRateBpm');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const cfg = useMemo(() => {
    switch (activeMetric) {
      case 'spo2Pct':
        return { label: 'SpO₂', unit: '%', color: '#d7263d', get: (o: VitalHistoryObservation) => o.spo2Pct };
      case 'bloodPressure':
        return { label: 'Blood Pressure (Sys/Dia)', unit: 'mmHg', color: '#0b6c7a', get: (o: VitalHistoryObservation) => o.systolicMmhg, get2: (o: VitalHistoryObservation) => o.diastolicMmhg };
      case 'temperatureC':
        return { label: 'Body Temperature', unit: '°C', color: '#c25412', get: (o: VitalHistoryObservation) => o.temperatureC };
      case 'respiratoryRate':
        return { label: 'Respiratory Rate', unit: 'breaths/min', color: '#245d9b', get: (o: VitalHistoryObservation) => o.respiratoryRate };
      default:
        return { label: 'Heart Rate', unit: 'BPM', color: '#077d73', get: (o: VitalHistoryObservation) => o.heartRateBpm };
    }
  }, [activeMetric]);

  const series = useMemo(
    () =>
      observations
        .map((obs) => ({
          obs,
          v1: cfg.get(obs),
          v2: cfg.get2 ? cfg.get2(obs) : null,
        }))
        .filter((pt) => pt.v1 !== null && Number.isFinite(pt.v1)),
    [observations, cfg]
  );

  const width = 680;
  const height = 210;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = series.flatMap((s) => (s.v2 !== null ? [s.v1 as number, s.v2] : [s.v1 as number]));
  const rawMin = allVals.length ? Math.min(...allVals) : 0;
  const rawMax = allVals.length ? Math.max(...allVals) : 100;
  const pad = (rawMax - rawMin || 6) * 0.16;
  const minV = Math.floor(rawMin - pad);
  const maxV = Math.ceil(rawMax + pad);
  const spanV = maxV - minV || 1;

  const xOf = (i: number) => (series.length <= 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW);
  const yOf = (v: number) => padT + plotH - ((v - minV) / spanV) * plotH;

  const path1 = series.map((s, i) => `${xOf(i).toFixed(1)},${yOf(s.v1 as number).toFixed(1)}`).join(' ');
  const path2 = cfg.get2
    ? series
        .filter((s) => s.v2 !== null)
        .map((s) => {
          const idx = series.indexOf(s);
          return `${xOf(idx).toFixed(1)},${yOf(s.v2 as number).toFixed(1)}`;
        })
        .join(' ')
    : '';

  const hovered = hoverIdx !== null ? series[hoverIdx] ?? null : null;

  return (
    <section className="lg-patient-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#102533]">Health Trends</h3>
          <p className="text-[11px] text-[#526273]">
            Persisted database readings · {series.length} point{series.length === 1 ? '' : 's'} in range
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Trend time range">
          {(['1h', '6h', '12h', '24h', '7d'] as VitalRangeKey[]).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => onRangeChange(r)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                range === r
                  ? 'border-[#077d73] bg-[#077d73] text-white'
                  : 'border-[#c8dad9] bg-white text-[#35505c] hover:bg-[#e8f6f5]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Metric selector pills */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {(
          [
            ['heartRateBpm', 'Heart Rate'],
            ['spo2Pct', 'SpO₂'],
            ['bloodPressure', 'Blood Pressure'],
            ['temperatureC', 'Temperature'],
            ['respiratoryRate', 'Respiratory Rate'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            aria-pressed={activeMetric === k}
            onClick={() => {
              setActiveMetric(k);
              setHoverIdx(null);
            }}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              activeMetric === k
                ? 'border-[#102533] bg-[#102533] text-white'
                : 'border-[#cde0df] bg-white/80 text-[#35505c] hover:bg-white'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {series.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-xl border border-dashed border-[#077d73]/25 bg-white/60 text-xs text-[#526273]">
          No readings available for the selected {range} period.
        </div>
      ) : (
        <div className="relative mt-4">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`${cfg.label} trend chart`}>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + plotH * t;
              const val = Math.round(maxV - t * spanV);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#d7e6e5" strokeDasharray="3 4" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#526273" fontFamily="IBM Plex Mono, monospace">
                    {val}
                  </text>
                </g>
              );
            })}

            <polyline fill="none" stroke={cfg.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={path1} />
            {path2 ? (
              <polyline fill="none" stroke="#568cff" strokeWidth="2.2" strokeDasharray="5 3" strokeLinejoin="round" strokeLinecap="round" points={path2} />
            ) : null}

            {series.map((s, i) => (
              <circle
                key={s.obs.id}
                cx={xOf(i)}
                cy={yOf(s.v1 as number)}
                r={hoverIdx === i ? 5.5 : 3.2}
                fill={hoverIdx === i ? '#ffffff' : cfg.color}
                stroke={cfg.color}
                strokeWidth="2"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            ))}

            {/* X-axis start/end labels */}
            <text x={padL} y={height - 6} fontSize="10" fill="#526273" fontFamily="IBM Plex Mono, monospace">
              {formatIstTime(series[0]?.obs.recordedAt)}
            </text>
            <text x={width - padR} y={height - 6} textAnchor="end" fontSize="10" fill="#526273" fontFamily="IBM Plex Mono, monospace">
              {formatIstTime(series[series.length - 1]?.obs.recordedAt)}
            </text>
          </svg>

          {hovered ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#cde0df] bg-white/95 px-3 py-2 text-xs">
              <span className="font-mono font-bold text-[#102533]">
                {cfg.label}: {hovered.v1}
                {hovered.v2 !== null ? `/${hovered.v2}` : ''} {cfg.unit}
              </span>
              <span className="font-mono text-[11px] text-[#526273]">
                {formatIstDateTime(hovered.obs.recordedAt)}
              </span>
              <HealthSourceBadge sourceType={hovered.obs.sourceType} />
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

export function HealthHistoryTable({
  observations,
}: {
  observations: VitalHistoryObservation[];
}) {
  const recent = useMemo(() => [...observations].reverse().slice(0, 40), [observations]);
  return (
    <section className="lg-patient-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold text-[#102533]">Readings History</h3>
        <span className="font-mono text-[11px] text-[#526273]">
          Showing {recent.length} of {observations.length}
        </span>
      </div>

      {recent.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-[#077d73]/25 bg-white/60 p-4 text-xs text-[#526273]">
          No persisted readings available in this time window.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#cfe0df] text-[#526273]">
                <th className="py-2 pr-3 font-mono font-bold uppercase">Recorded (IST)</th>
                <th className="py-2 pr-3 font-mono font-bold uppercase">HR</th>
                <th className="py-2 pr-3 font-mono font-bold uppercase">SpO₂</th>
                <th className="py-2 pr-3 font-mono font-bold uppercase">BP</th>
                <th className="py-2 pr-3 font-mono font-bold uppercase">Temp</th>
                <th className="py-2 pr-3 font-mono font-bold uppercase">RR</th>
                <th className="py-2 pr-3 font-mono font-bold uppercase">Source</th>
                <th className="py-2 font-mono font-bold uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#dfeceb]">
              {recent.map((row) => (
                <tr key={row.id} className="hover:bg-[#f1faf9]/70">
                  <td className="py-2 pr-3 font-mono whitespace-nowrap text-[#172a40]">
                    {formatIstDateTime(row.recordedAt)}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#102533]">
                    {row.heartRateBpm !== null ? `${Math.round(row.heartRateBpm)} BPM` : '—'}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#102533]">
                    {row.spo2Pct !== null ? `${Math.round(row.spo2Pct)}%` : '—'}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#102533]">
                    {row.systolicMmhg !== null
                      ? `${Math.round(row.systolicMmhg)}/${row.diastolicMmhg !== null ? Math.round(row.diastolicMmhg) : '—'} mmHg`
                      : '—'}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#102533]">
                    {row.temperatureC !== null ? `${row.temperatureC.toFixed(1)} °C` : '—'}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#102533]">
                    {row.respiratoryRate !== null ? `${Math.round(row.respiratoryRate)} /min` : '—'}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    <HealthSourceBadge sourceType={row.sourceType} />
                  </td>
                  <td className="py-2 whitespace-nowrap">
                    <FreshnessBadge freshness={row.freshness} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * Shared cross-dashboard mission vitals card.
 * Fetches strictly from `/api/v1/vitals/missions/:missionId/latest` so Ambulance Crew,
 * Clinician, Hospital, and Dispatcher all read from the SAME database source of truth.
 */
export function MissionPatientVitalsStrip({
  missionId,
  missionCodeLabel,
  dark = true,
  className = '',
}: {
  missionId: string | null | undefined;
  missionCodeLabel?: string | null;
  dark?: boolean;
  className?: string;
}) {
  const [data, setData] = useState<
    PatientVitalsLatestPayload | DispatcherVitalsCoordinationPayload | null
  >(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!missionId) {
        setData(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetchMissionVitalsLatestApi(missionId, signal);
        setData(res);
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load patient vitals.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [missionId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // Real-time refresh strictly on authorized patient.vitals.updated events
  useWorkspaceSse(
    (ev) => {
      if (ev.eventType === 'patient.vitals.updated') {
        void load();
      }
    },
    { onResyncRequired: () => void load() }
  );

  if (!missionId) return null;

  const panelClass = dark
    ? 'rounded-2xl border border-[#17445b] bg-[#061a2b]/90 p-4 text-[#eaf7fc]'
    : 'rounded-2xl border border-[#cde0df] bg-white/95 p-4 text-[#102533]';

  return (
    <section className={`${panelClass} ${className}`} aria-label="Synchronized Patient Vitals">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartPulse className={`h-4 w-4 ${dark ? 'text-[#27e8f2]' : 'text-[#077d73]'}`} aria-hidden="true" />
          <h3 className="font-display text-xs font-bold">
            Centralized Patient Vitals
            {missionCodeLabel ? ` · ${missionCodeLabel}` : ''}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {data ? <HealthSourceBadge sourceType={data.sourceType} dark={dark} /> : null}
          {data ? <FreshnessBadge freshness={data.overallFreshness} dark={dark} /> : null}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh patient vitals"
            className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border ${
              dark
                ? 'border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:text-white'
                : 'border-[#cde0df] bg-white text-[#35505c]'
            } disabled:opacity-50`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-xs text-[#ff9aa6]">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : !data && loading ? (
        <p className="mt-2.5 text-xs opacity-75">Loading latest patient vitals…</p>
      ) : !data || !data.hasReadings ? (
        <p className="mt-2.5 text-xs opacity-75">
          No vital readings recorded yet for this mission’s patient.
        </p>
      ) : isDispatcherVitalsPayload(data) ? (
        <div className="mt-2.5 space-y-1 text-xs">
          <p className={dark ? 'text-[#c6dce8]' : 'text-[#38525f]'}>
            Last reading:{' '}
            <span className="font-mono font-semibold">
              {formatIstDateTime(data.lastRecordedAt)}
            </span>
            {data.alertFlag && data.alertSummary ? ` · ${data.alertSummary}` : ''}
          </p>
          <p className={`text-[11px] ${dark ? 'text-[#96b3c4]' : 'text-[#526273]'}`}>
            {data.note}
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(
              [
                [data.metrics.heartRate, HeartPulse, '#27e8f2'],
                [data.metrics.spo2, Droplet, '#ff6b7a'],
                [data.metrics.bloodPressure, Activity, '#7ef2d4'],
                [data.metrics.temperature, Thermometer, '#ffb547'],
                [data.metrics.respiratoryRate, Wind, '#93c5fd'],
              ] as const
            ).map(([card, Icon, iconColor]) => (
              <div
                key={card.key}
                className={`rounded-xl border px-3 py-2 ${
                  dark
                    ? 'border-[#17445b]/80 bg-[#092337]/75'
                    : 'border-[#d8e8e7] bg-[#f4fbfa]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] leading-tight opacity-85">
                  <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: iconColor }} aria-hidden="true" />
                  <span className="leading-tight">{card.label}</span>
                </div>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                  {formatMetricValue(card)}{' '}
                  <span className="text-[10px] font-normal opacity-75">{card.unit}</span>
                </p>
              </div>
            ))}
          </div>
          <p className={`text-[11px] ${dark ? 'text-[#96b3c4]' : 'text-[#526273]'}`}>
            Updated: <span className="font-mono">{formatIstDateTime(data.lastRecordedAt)}</span>
            {data.sourceType === 'SIMULATED_DEMO'
              ? ' · Demo readings only'
              : data.disclaimer
                ? ` · ${data.disclaimer}`
                : ''}
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * Admin-only source & simulator oversight card (no raw patient medical readings).
 */
export function AdminVitalsOversightCard() {
  const [data, setData] = useState<AdminVitalsOversightPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetchVitalsOversightApi(signal);
      setData(res);
      setError(null);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : 'Unable to load oversight.');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <section className="lg-admin-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartPulse className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
            Vitals Data Sources &amp; Simulator Oversight
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1 text-[11px] text-[#a9c2d0] hover:text-white"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" /> Refresh
        </button>
      </div>

      {error ? (
        <p className="mt-2 text-xs text-[#ff9aa6]">{error}</p>
      ) : !data ? (
        <p className="mt-2 text-xs text-[#96b3c4]">Loading source registry…</p>
      ) : (
        <div className="mt-3 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-3">
              <p className="text-[11px] text-[#96b3c4]">Total Observations</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#eaf7fc]">{data.totalObservations}</p>
            </div>
            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-3">
              <p className="text-[11px] text-[#96b3c4]">Simulator</p>
              <p className={`mt-1 font-mono text-xs font-bold ${data.simulator.active ? 'text-[#7ef2d4]' : 'text-[#ffd38f]'}`}>
                {data.simulator.active ? 'ACTIVE' : 'PAUSED / OFF'}
              </p>
            </div>
            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-3">
              <p className="text-[11px] text-[#96b3c4]">Interval</p>
              <p className="mt-1 font-mono text-sm font-bold text-[#eaf7fc]">
                {Math.round(data.simulator.intervalMs / 1000)}s
              </p>
            </div>
            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-3">
              <p className="text-[11px] text-[#96b3c4]">Latest Sync (IST)</p>
              <p className="mt-1 font-mono text-[11px] font-bold text-[#eaf7fc]">
                {formatIstDateTime(data.latestObservationAt)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {data.bySourceType.map((s) => (
              <span
                key={s.sourceType}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#17445b] bg-[#061a2b] px-3 py-1 font-mono text-[11px] text-[#c6dce8]"
              >
                <HealthSourceBadge sourceType={s.sourceType} dark />
                <span>{s.count}</span>
              </span>
            ))}
          </div>
          <p className="text-[11px] text-[#96b3c4]">
            Admin oversight displays aggregate source status only — individual patient medical readings remain restricted.
          </p>
        </div>
      )}
    </section>
  );
}
