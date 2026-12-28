import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Droplet,
  HeartPulse,
  Plus,
  RefreshCw,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  fetchMyVitalsHistoryApi,
  recordMyManualVitalApi,
  type PatientVitalsHistoryPayload,
  type PatientVitalsLatestPayload,
  type VitalRangeKey,
} from '../../services/vitals.service';
import {
  formatMetricValue,
  FreshnessBadge,
  HealthHistoryTable,
  HealthSourceBadge,
  HealthTrendChart,
  VitalSparkline,
} from '../vitals/VitalsDisplay';
import { formatIstDateTime } from '../../utils/datetime';

interface PatientHealthViewProps {
  vitals: PatientVitalsLatestPayload | null;
  onRefreshLatest: () => void;
}

export function PatientHealthView({ vitals, onRefreshLatest }: PatientHealthViewProps) {
  const [range, setRange] = useState<VitalRangeKey>('24h');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [history, setHistory] = useState<PatientVitalsHistoryPayload | null>(null);
  const [histLoading, setHistLoading] = useState(false);

  // Manual entry form state
  const [hr, setHr] = useState('');
  const [spo2, setSpo2] = useState('');
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [temp, setTemp] = useState('');
  const [rr, setRr] = useState('');
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [showAllReadings, setShowAllReadings] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadHistory = useCallback(
    async (signal?: AbortSignal) => {
      setHistLoading(true);
      try {
        const res = await fetchMyVitalsHistoryApi(range, sourceFilter, signal);
        setHistory(res);
      } catch {
        // Retain prior valid history on transient fetch failure
      } finally {
        if (!signal?.aborted) setHistLoading(false);
      }
    },
    [range, sourceFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(controller.signal);
    return () => controller.abort();
  }, [loadHistory, vitals?.lastRecordedAt]);

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    setFormMsg(null);
    setFormErr(null);

    const parseOpt = (raw: string) => {
      const t = raw.trim();
      if (!t) return null;
      const n = Number(t);
      return Number.isFinite(n) ? n : Number.NaN;
    };

    const payload = {
      heartRateBpm: parseOpt(hr),
      spo2Pct: parseOpt(spo2),
      systolicMmhg: parseOpt(sys),
      diastolicMmhg: parseOpt(dia),
      temperatureC: parseOpt(temp),
      respiratoryRate: parseOpt(rr),
    };

    if (Object.values(payload).some((v) => Number.isNaN(v))) {
      setFormErr('Enter valid numeric values only.');
      return;
    }

    setSaving(true);
    try {
      await recordMyManualVitalApi(payload);
      setHr('');
      setSpo2('');
      setSys('');
      setDia('');
      setTemp('');
      setRr('');
      setFormMsg('Manual reading saved to your health record and broadcast to authorized care views.');
      onRefreshLatest();
      await loadHistory();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to save manual reading.');
    } finally {
      setSaving(false);
    }
  }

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
    <div className="space-y-5">
      {/* Header summary */}
      <section className="lg-patient-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#102533]">
            Health Monitoring &amp; Vitals History
          </h2>
          <p className="mt-1 text-xs text-[#526273]">
            Centralized database record
            {vitals?.careMissionCode ? ` · Linked Care Mission ${vitals.careMissionCode}` : ''}
            {vitals?.lastRecordedAt ? ` · Latest: ${formatIstDateTime(vitals.lastRecordedAt)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {vitals ? <HealthSourceBadge sourceType={vitals.sourceType} /> : null}
          {vitals ? <FreshnessBadge freshness={vitals.overallFreshness} /> : null}
          <button
            type="button"
            onClick={() => {
              onRefreshLatest();
              void loadHistory();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#c8dad9] bg-white px-3 py-1.5 text-xs font-semibold text-[#102533] hover:bg-[#e8f6f5]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${histLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </section>

      {/* 5 Primary Metric Cards */}
      {vitals ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {cards.map(({ card, Icon, color }) => (
            <div key={card.key} className="lg-patient-card flex flex-col justify-between p-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#172a40]">
                  <Icon className="h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" />
                  <span className="truncate">{card.label}</span>
                </span>
                <FreshnessBadge freshness={card.freshness} />
              </div>

              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold text-[#102533] tabular-nums">
                  {formatMetricValue(card)}
                </span>
                <span className="text-[11px] font-medium text-[#526273]">{card.unit}</span>
              </div>

              <div className="mt-2">
                <VitalSparkline points={card.sparkline} color={color} height={32} />
              </div>

              <p className="mt-2 font-mono text-[10px] text-[#526273]">
                {formatIstDateTime(card.recordedAt)}
              </p>
              <div className="mt-1.5">
                <HealthSourceBadge sourceType={card.sourceType} />
              </div>
              {card.thresholdNotice ? (
                <p className="mt-2 rounded-lg bg-[#fff4dd] px-2 py-1 text-[10px] font-medium text-[#8a5104]">
                  {card.thresholdNotice}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {/* Interactive Trends Chart + Source filter */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <label className="flex items-center gap-2 text-xs font-semibold text-[#35505c]">
          Source Filter
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-lg border border-[#c8dad9] bg-white px-2.5 py-1 text-xs text-[#102533]"
          >
            <option value="ALL">All Sources</option>
            <option value="SIMULATED_DEMO">Simulated Demo</option>
            <option value="MANUAL_ENTRY">Manual Entry</option>
            <option value="CLINICAL_RECORD">Clinical Record</option>
            <option value="REAL_DEVICE">Connected Device</option>
          </select>
        </label>
      </div>

      <HealthTrendChart
        observations={history?.observations ?? []}
        range={range}
        onRangeChange={setRange}
      />

      {/* Manual Entry Form (collapsible Level 2 interaction, Inter typography) */}
      <section className="lg-patient-card lg-form-surface p-5">
        <button
          type="button"
          onClick={() => setFormOpen((prev) => !prev)}
          aria-expanded={formOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#077d73]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#102533]">Log Manual Measurement</h3>
          </div>
          <span className="rounded-full bg-[#e8f6f5] px-3 py-1 text-[11px] font-semibold text-[#077d73]">
            {formOpen ? 'Hide Form' : 'Add Reading'}
          </span>
        </button>

        {formMsg ? (
          <p role="status" className="mt-3 rounded-xl bg-[#ddf5ef] px-3 py-2 text-xs font-semibold text-[#066c5f]">
            {formMsg}
          </p>
        ) : null}
        {formErr ? (
          <p role="alert" className="mt-3 rounded-xl bg-[#fce8e9] px-3 py-2 text-xs font-semibold text-[#b42332]">
            {formErr}
          </p>
        ) : null}

        {formOpen ? (
        <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="block text-xs text-[#172a40]">
            Heart Rate (BPM)
            <input
              type="number"
              step="1"
              min="25"
              max="250"
              value={hr}
              onChange={(e) => setHr(e.target.value)}
              placeholder="e.g. 76"
              className="mt-1 w-full rounded-lg border border-[#b9c6cf] bg-white px-2.5 py-1.5 text-xs text-[#102533]"
            />
          </label>
          <label className="block text-xs text-[#172a40]">
            SpO₂ (%)
            <input
              type="number"
              step="1"
              min="40"
              max="100"
              value={spo2}
              onChange={(e) => setSpo2(e.target.value)}
              placeholder="e.g. 98"
              className="mt-1 w-full rounded-lg border border-[#b9c6cf] bg-white px-2.5 py-1.5 text-xs text-[#102533]"
            />
          </label>
          <label className="block text-xs text-[#172a40]">
            Systolic (mmHg)
            <input
              type="number"
              step="1"
              min="50"
              max="260"
              value={sys}
              onChange={(e) => setSys(e.target.value)}
              placeholder="e.g. 120"
              className="mt-1 w-full rounded-lg border border-[#b9c6cf] bg-white px-2.5 py-1.5 text-xs text-[#102533]"
            />
          </label>
          <label className="block text-xs text-[#172a40]">
            Diastolic (mmHg)
            <input
              type="number"
              step="1"
              min="25"
              max="160"
              value={dia}
              onChange={(e) => setDia(e.target.value)}
              placeholder="e.g. 78"
              className="mt-1 w-full rounded-lg border border-[#b9c6cf] bg-white px-2.5 py-1.5 text-xs text-[#102533]"
            />
          </label>
          <label className="block text-xs text-[#172a40]">
            Temp (°C)
            <input
              type="number"
              step="0.1"
              min="30"
              max="44"
              value={temp}
              onChange={(e) => setTemp(e.target.value)}
              placeholder="e.g. 36.8"
              className="mt-1 w-full rounded-lg border border-[#b9c6cf] bg-white px-2.5 py-1.5 text-xs text-[#102533]"
            />
          </label>
          <label className="block text-xs text-[#172a40]">
            Resp. Rate (/min)
            <input
              type="number"
              step="1"
              min="4"
              max="60"
              value={rr}
              onChange={(e) => setRr(e.target.value)}
              placeholder="e.g. 16"
              className="mt-1 w-full rounded-lg border border-[#b9c6cf] bg-white px-2.5 py-1.5 text-xs text-[#102533]"
            />
          </label>
          <div className="sm:col-span-3 lg:col-span-6">
            <button
              type="submit"
              disabled={saving}
              className="lg-patient-cta-teal inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2 text-xs font-bold disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Manual Reading'}
            </button>
          </div>
        </form>
        ) : null}
      </section>

      {/* Readings History Table (Level 3 progressive disclosure: latest 6 by default) */}
      <div className="space-y-2.5">
        <HealthHistoryTable
          observations={
            showAllReadings
              ? (history?.observations ?? [])
              : (history?.observations ?? []).slice(0, 6)
          }
        />
        {(history?.observations?.length ?? 0) > 6 ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllReadings((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#077d73]/30 bg-white px-4 py-2 text-xs font-bold text-[#077d73] shadow-xs transition-colors hover:bg-[#e8f6f5]"
            >
              {showAllReadings
                ? 'Show Recent 6 Readings'
                : `View All Readings (${history?.observations.length ?? 0})`}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
