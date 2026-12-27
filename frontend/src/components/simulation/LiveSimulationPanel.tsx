import { useCallback, useEffect, useState } from 'react';
import { Activity, Pause, Play, Square, StepForward } from 'lucide-react';
import { useWorkspaceSse } from '../../hooks/useWorkspaceSse';
import {
  controlSimulationRun,
  fetchRunVitals,
  fetchScenarios,
  fetchSimulationRuns,
  startSimulationRun,
  type SimulationRun,
  type VitalObservation,
  type VitalScenarioSpec,
} from '../../services/simulation.service';

function EcgStrip({ waveform, rhythm }: { waveform: number[]; rhythm: string }) {
  const W = 420;
  const H = 64;
  const mid = H / 2;
  const pts = waveform.length > 0 ? waveform : new Array(40).fill(0);
  const d = pts
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${((i / (pts.length - 1)) * W).toFixed(1)},${(mid - v * 22).toFixed(1)}`)
    .join(' ');
  return (
    <div className="rounded-lg border border-cyan-500/30 bg-[#04141f] p-2">
      <div className="mb-1 flex justify-between font-mono text-[10px] text-cyan-300">
        <span>SIMULATED ECG ({rhythm})</span>
        <span>NOT CLINICAL</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-full" aria-label="Simulated ECG waveform">
        <path d={d} fill="none" stroke="#22d3ee" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function LiveSimulationPanel() {
  const [scenarios, setScenarios] = useState<VitalScenarioSpec[]>([]);
  const [selectedCode, setSelectedCode] = useState('acute_cardiac_deterioration');
  const [speedMode, setSpeedMode] = useState<'RAPID' | 'NORMAL' | 'SLOW' | 'STEP'>('NORMAL');
  const [runs, setRuns] = useState<SimulationRun[]>([]);
  const [activeRun, setActiveRun] = useState<SimulationRun | null>(null);
  const [observations, setObservations] = useState<VitalObservation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = useCallback(async (preferredRunId?: string | null) => {
    try {
      const [sc, rn] = await Promise.all([fetchScenarios(), fetchSimulationRuns()]);
      setScenarios(sc.scenarios);
      setRuns(rn.runs);
      const targetId = preferredRunId ?? null;
      const current = targetId
        ? rn.runs.find((r) => r.id === targetId) ?? rn.runs[0] ?? null
        : rn.runs[0] ?? null;
      setActiveRun(current);
      if (current) {
        const vit = await fetchRunVitals(current.id);
        setObservations(vit.observations);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load simulation runs.');
    }
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  // Patch vitals directly from SSE payload to avoid hammering REST APIs on RAPID ticks;
  // only refresh full run metadata on lifecycle transitions or resync_required.
  const { state: sseState } = useWorkspaceSse(
    (ev) => {
      if (ev.eventType === 'patient.vitals.updated') {
        const p = ev.payload as Record<string, unknown>;
        const runId = typeof p['runId'] === 'string' ? p['runId'] : null;
        if (!runId || (activeRun && runId !== activeRun.id)) return;
        const tickNumber = typeof p['tickNumber'] === 'number' ? p['tickNumber'] : 0;
        const maxTicks = typeof p['maxTicks'] === 'number' ? p['maxTicks'] : undefined;
        setActiveRun((prev) =>
          prev && prev.id === runId
            ? {
                ...prev,
                current_tick: Math.max(prev.current_tick, tickNumber),
                max_ticks: maxTicks ?? prev.max_ticks,
              }
            : prev
        );
        setObservations((prev) => {
          if (prev.some((o) => o.tick_number === tickNumber)) return prev;
          const patched: VitalObservation = {
            id: ev.eventId,
            device_id: 'SIM-SSE',
            scenario_code: typeof p['scenarioCode'] === 'string' ? p['scenarioCode'] : '',
            tick_number: tickNumber,
            heart_rate_bpm: typeof p['heartRateBpm'] === 'number' ? p['heartRateBpm'] : null,
            spo2_pct: typeof p['spo2Pct'] === 'number' ? p['spo2Pct'] : null,
            systolic_mmhg: typeof p['systolicMmhg'] === 'number' ? p['systolicMmhg'] : null,
            diastolic_mmhg: typeof p['diastolicMmhg'] === 'number' ? p['diastolicMmhg'] : null,
            respiratory_rate: typeof p['respiratoryRate'] === 'number' ? p['respiratoryRate'] : null,
            temperature_c: typeof p['temperatureC'] === 'number' ? p['temperatureC'] : null,
            blood_glucose_mgdl: null,
            pain_score: null,
            consciousness_code: null,
            ecg_rhythm: typeof p['ecgRhythm'] === 'string' ? p['ecgRhythm'] : null,
            ecg_waveform: prev[prev.length - 1]?.ecg_waveform ?? null,
            quality_status: typeof p['qualityStatus'] === 'string' ? p['qualityStatus'] : 'VALID',
            alert_flag: Boolean(p['alertFlag']),
            alert_summary: typeof p['alertSummary'] === 'string' ? p['alertSummary'] : null,
            is_simulated: true,
            recorded_at: ev.occurredAt,
          };
          return [...prev.slice(-199), patched];
        });
        return;
      }
      if (
        ev.eventType === 'simulation.started' ||
        ev.eventType === 'simulation.paused' ||
        ev.eventType === 'simulation.resumed' ||
        ev.eventType === 'simulation.completed'
      ) {
        void loadRuns(activeRun?.id ?? null);
      }
    },
    { onResyncRequired: () => void loadRuns(activeRun?.id ?? null) }
  );

  async function handleStart() {
    setBusy(true);
    setError(null);
    try {
      const res = await startSimulationRun({ scenarioCode: selectedCode, speedMode });
      setActiveRun(res.run);
      setObservations([]);
      await loadRuns(res.run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start scenario.');
    } finally {
      setBusy(false);
    }
  }

  async function handleControl(action: 'pause' | 'resume' | 'step' | 'stop') {
    if (!activeRun) return;
    setBusy(true);
    setError(null);
    try {
      await controlSimulationRun(activeRun.id, { action, speedMode });
      await loadRuns(activeRun.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} scenario.`);
    } finally {
      setBusy(false);
    }
  }

  const latest = observations[observations.length - 1];

  return (
    <section className="rounded-2xl border border-[#17445b] bg-[#061c2c] p-4 text-[#eaf7fc]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold">
            Live Synthetic Scenario & Patient Vitals Orchestrator
          </h2>
          <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-300">
            SYNTHETIC ONLY
          </span>
        </div>
        <span className="font-mono text-[10px] text-cyan-300">SSE: {sseState}</span>
      </div>

      {error && <p className="mt-2 rounded bg-rose-950/60 px-2.5 py-1.5 text-xs text-rose-200">{error}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Select simulation scenario"
          value={selectedCode}
          onChange={(e) => setSelectedCode(e.target.value)}
          className="rounded-lg border border-[#1e5c78] bg-[#092337] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
        >
          {scenarios.map((s) => (
            <option key={s.code} value={s.code}>
              [{s.category === 'SENSOR_ANOMALY_SIM' ? 'ANOMALY' : 'CLINICAL'}] {s.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Select simulation speed"
          value={speedMode}
          onChange={(e) => setSpeedMode(e.target.value as 'RAPID' | 'NORMAL' | 'SLOW' | 'STEP')}
          className="rounded-lg border border-[#1e5c78] bg-[#092337] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
        >
          <option value="RAPID">Rapid (0.75s/tick)</option>
          <option value="NORMAL">Normal (2s/tick)</option>
          <option value="SLOW">Slow (5s/tick)</option>
          <option value="STEP">Manual Step</option>
        </select>

        <button type="button" disabled={busy} onClick={() => void handleStart()} className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50">
          <Play className="h-3.5 w-3.5" aria-hidden="true" /> Start Scenario
        </button>

        {activeRun && (
          <>
            <button type="button" disabled={busy} onClick={() => void handleControl(activeRun.status === 'RUNNING' ? 'pause' : 'resume')} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#1e5c78] px-2.5 py-1.5 text-xs hover:bg-[#0d3048]">
              {activeRun.status === 'RUNNING' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {activeRun.status === 'RUNNING' ? 'Pause' : 'Resume'}
            </button>
            <button type="button" disabled={busy} onClick={() => void handleControl('step')} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#1e5c78] px-2.5 py-1.5 text-xs hover:bg-[#0d3048]">
              <StepForward className="h-3.5 w-3.5" /> Step
            </button>
            <button type="button" disabled={busy} onClick={() => void handleControl('stop')} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/50 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-950/50">
              <Square className="h-3.5 w-3.5" /> Stop
            </button>
          </>
        )}
      </div>

      {activeRun ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-2">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-[#96b3c4]">
              <span>Run: <strong className="text-[#eaf7fc]">{activeRun.scenario_name}</strong></span>
              <span className="font-mono">
                {activeRun.status} · Tick {activeRun.current_tick}/{activeRun.max_ticks} · Route: {activeRun.route_source ?? 'N/A'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">HR (bpm)</p>
                <p className="font-mono text-lg font-bold text-[#27e8f2]">{latest?.heart_rate_bpm ?? '—'}</p>
              </div>
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">SpO₂ (%)</p>
                <p className="font-mono text-lg font-bold text-[#7ef2d4]">{latest?.spo2_pct ?? '—'}</p>
              </div>
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">BP (mmHg)</p>
                <p className="font-mono text-lg font-bold text-[#eaf7fc]">
                  {latest?.systolic_mmhg ?? '—'}/{latest?.diastolic_mmhg ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">Quality</p>
                <p className="font-mono text-xs font-bold text-amber-300">{latest?.quality_status ?? 'IDLE'}</p>
              </div>
            </div>
            {latest?.alert_flag && latest.alert_summary && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200">
                {latest.alert_summary}
              </p>
            )}
          </div>
          <EcgStrip waveform={latest?.ecg_waveform ?? []} rhythm={latest?.ecg_rhythm ?? 'IDLE'} />
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#96b3c4]">
          No simulation run yet ({runs.length} stored). Click <strong>Start Scenario</strong> to stream live synthetic vitals, ECG waveforms, alerts, and simulated ambulance movement across all authorized workspaces.
        </p>
      )}
    </section>
  );
}
