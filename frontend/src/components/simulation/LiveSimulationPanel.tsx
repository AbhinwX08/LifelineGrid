import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronDown,
  Gauge,
  Loader2,
  Pause,
  Play,
  Square,
  StepForward,
} from 'lucide-react';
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
import {
  FacetedFilterBar,
  type FacetField,
  type FacetFilter,
} from '../ui/faceted-filter-bar';

type SpeedMode = 'RAPID' | 'NORMAL' | 'SLOW' | 'STEP';

const SPEED_OPTIONS: ReadonlyArray<{ value: SpeedMode; label: string; hint: string }> = [
  { value: 'RAPID', label: 'Rapid', hint: '0.75s / tick' },
  { value: 'NORMAL', label: 'Normal', hint: '2s / tick' },
  { value: 'SLOW', label: 'Slow', hint: '5s / tick' },
  { value: 'STEP', label: 'Manual Step', hint: 'On demand' },
];

function EcgStrip({ waveform, rhythm }: { waveform: number[]; rhythm: string }) {
  const W = 420;
  const H = 64;
  const mid = H / 2;
  const pts = waveform.length > 0 ? waveform : new Array(40).fill(0);
  const d = pts
    .map(
      (v, i) =>
        `${i === 0 ? 'M' : 'L'}${((i / (pts.length - 1)) * W).toFixed(1)},${(mid - v * 22).toFixed(1)}`
    )
    .join(' ');
  return (
    <div className="rounded-lg border border-cyan-500/30 bg-[#04141f] p-2.5">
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

function matchesFilters(scenario: VitalScenarioSpec, filters: FacetFilter[]): boolean {
  return filters.every((f) => {
    const actual = f.field === 'category' ? scenario.category : '';
    if (!actual) return true;
    const eq = actual === f.value;
    return f.operator === 'is' ? eq : !eq;
  });
}

const ACTION_BTN_BASE =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold tracking-wide text-white shadow-[0_6px_16px_-8px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.22)] transition-[transform,opacity,background-color,border-color,box-shadow] duration-150 motion-safe:active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#061c2c] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none';

export function LiveSimulationPanel() {
  const [scenarios, setScenarios] = useState<VitalScenarioSpec[]>([]);
  const [selectedCode, setSelectedCode] = useState('acute_cardiac_deterioration');
  const [speedMode, setSpeedMode] = useState<SpeedMode>('NORMAL');
  const [filters, setFilters] = useState<FacetFilter[]>([]);
  const [runs, setRuns] = useState<SimulationRun[]>([]);
  const [activeRun, setActiveRun] = useState<SimulationRun | null>(null);
  const [observations, setObservations] = useState<VitalObservation[]>([]);
  const [pendingAction, setPendingAction] = useState<
    'start' | 'pause' | 'resume' | 'step' | 'stop' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scenarioMenuOpen, setScenarioMenuOpen] = useState(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);

  const inFlightRef = useRef(false);
  const scenarioMenuRef = useRef<HTMLDivElement>(null);
  const speedMenuRef = useRef<HTMLDivElement>(null);

  const busy = pendingAction !== null;

  useEffect(() => {
    if (!scenarioMenuOpen && !speedMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (scenarioMenuRef.current && !scenarioMenuRef.current.contains(target)) {
        setScenarioMenuOpen(false);
      }
      if (speedMenuRef.current && !speedMenuRef.current.contains(target)) {
        setSpeedMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScenarioMenuOpen(false);
        setSpeedMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [scenarioMenuOpen, speedMenuOpen]);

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

  const facetFields = useMemo<FacetField[]>(() => {
    const categories = Array.from(new Set(scenarios.map((s) => s.category))).sort();
    return [
      {
        key: 'category',
        label: 'Category',
        values: categories.map((cat) => ({
          value: cat,
          label: cat === 'SENSOR_ANOMALY_SIM' ? 'Sensor Anomaly' : 'Clinical',
          tone: cat === 'SENSOR_ANOMALY_SIM' ? 'warning' : 'success',
        })),
      },
    ];
  }, [scenarios]);

  const filteredScenarios = useMemo(
    () => scenarios.filter((s) => matchesFilters(s, filters)),
    [scenarios, filters]
  );

  useEffect(() => {
    if (
      filteredScenarios.length > 0 &&
      !filteredScenarios.some((s) => s.code === selectedCode)
    ) {
      setSelectedCode(filteredScenarios[0]!.code);
    }
  }, [filteredScenarios, selectedCode]);

  const countMatching = useCallback(
    (nextFilters: FacetFilter[]) =>
      scenarios.filter((s) => matchesFilters(s, nextFilters)).length,
    [scenarios]
  );

  const selectedScenario =
    filteredScenarios.find((s) => s.code === selectedCode) ??
    scenarios.find((s) => s.code === selectedCode) ??
    null;
  const selectedSpeed = SPEED_OPTIONS.find((s) => s.value === speedMode) ?? SPEED_OPTIONS[1]!;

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
    if (inFlightRef.current) return;
    if (!selectedCode || filteredScenarios.length === 0) {
      setError('Select an available scenario before starting.');
      return;
    }
    inFlightRef.current = true;
    setPendingAction('start');
    setError(null);
    setNotice(null);
    try {
      const res = await startSimulationRun({ scenarioCode: selectedCode, speedMode });
      setActiveRun(res.run);
      setObservations([]);
      setNotice(`Started scenario: ${res.run.scenario_name}`);
      await loadRuns(res.run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start scenario.');
    } finally {
      inFlightRef.current = false;
      setPendingAction(null);
    }
  }

  async function handleControl(action: 'pause' | 'resume' | 'step' | 'stop') {
    if (!activeRun || inFlightRef.current) return;
    inFlightRef.current = true;
    setPendingAction(action);
    setError(null);
    setNotice(null);
    try {
      const res = await controlSimulationRun(activeRun.id, { action, speedMode });
      if (res?.run) setActiveRun(res.run);
      const label =
        action === 'pause'
          ? 'Simulation paused.'
          : action === 'resume'
            ? 'Simulation resumed.'
            : action === 'stop'
              ? 'Simulation stopped.'
              : 'Advanced 1 simulation tick.';
      setNotice(label);
      await loadRuns(activeRun.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} scenario.`);
    } finally {
      inFlightRef.current = false;
      setPendingAction(null);
    }
  }

  const latest = observations[observations.length - 1];
  const isRunning = activeRun?.status === 'RUNNING';
  const isPaused = activeRun?.status === 'PAUSED';
  const canStop = Boolean(
    activeRun && activeRun.status !== 'STOPPED' && activeRun.status !== 'COMPLETED'
  );

  return (
    <section className="rounded-2xl border border-[#17445b] bg-[#061c2c] p-4 text-[#eaf7fc]">
      {/* A. Section heading */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/70 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Activity className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold">
            Live Scenario &amp; Patient Vitals Orchestrator
          </h2>
          <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-300">
            SYNTHETIC ONLY
          </span>
          {activeRun ? (
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                isRunning
                  ? 'border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]'
                  : isPaused
                    ? 'border-[#fbbf24]/50 bg-[#fbbf24]/15 text-[#fde68a]'
                    : 'border-[#41657a] bg-[#0d2b40] text-[#c6dce8]'
              }`}
            >
              {activeRun.status}
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[10px] text-cyan-300">SSE: {sseState}</span>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-rose-500/45 bg-rose-950/70 px-3 py-2 text-xs text-rose-100"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-3 flex items-center gap-1.5 rounded-lg border border-[#00c99a]/40 bg-[#062d28]/80 px-3 py-1.5 text-xs text-[#7ef2d4]"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      ) : null}

      {/* B. Compact Faceted Filter Bar */}
      {scenarios.length > 0 ? (
        <div className="mt-3">
          <FacetedFilterBar
            aria-label="Scenario filters"
            fields={facetFields}
            filters={filters}
            onFiltersChange={setFilters}
            count={countMatching}
            formatCount={(n) => `${n} ${n === 1 ? 'scenario' : 'scenarios'}`}
          />
        </div>
      ) : null}

      {/* C. Unified Dark-Clinical Custom Dropdowns & High-Contrast Action Controls */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {/* Custom Scenario Dropdown (replaces native OS select) */}
        <div ref={scenarioMenuRef} className="relative min-w-[230px] flex-1 sm:max-w-[360px]">
          <button
            type="button"
            disabled={filteredScenarios.length === 0 || busy}
            aria-haspopup="listbox"
            aria-expanded={scenarioMenuOpen}
            onClick={() => {
              setScenarioMenuOpen((p) => !p);
              setSpeedMenuOpen(false);
            }}
            className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#1f5672] bg-[#082236] px-3 text-left text-xs font-medium text-[#eaf7fc] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-[#27e8f2]/60 hover:bg-[#0c2d46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="sr-only">Simulation scenario: </span>
            <span className="flex min-w-0 items-center gap-2">
              {selectedScenario ? (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    selectedScenario.category === 'SENSOR_ANOMALY_SIM'
                      ? 'bg-[#ffb547]'
                      : 'bg-[#00c99a]'
                  }`}
                />
              ) : null}
              <span className="truncate">
                {selectedScenario ? selectedScenario.name : 'No matching scenario'}
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[#8eb0c3] transition-transform duration-150 ${
                scenarioMenuOpen ? 'rotate-180 text-[#27e8f2]' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {scenarioMenuOpen ? (
            <div
              role="listbox"
              aria-label="Available simulation scenarios"
              className="absolute left-0 z-40 mt-1.5 max-h-72 w-full min-w-[290px] overflow-y-auto rounded-xl border border-[#1f5672] bg-[#051a2a] p-1.5 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.88)]"
            >
              {filteredScenarios.map((s) => {
                const isSelected = s.code === selectedCode;
                const isAnomaly = s.category === 'SENSOR_ANOMALY_SIM';
                return (
                  <button
                    key={s.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedCode(s.code);
                      setScenarioMenuOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#0e354f] font-semibold text-[#eaf7fc]'
                        : 'text-[#cde2ed] hover:bg-[#0a273c] hover:text-[#eaf7fc]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isAnomaly ? 'bg-[#ffb547]' : 'bg-[#00c99a]'
                        }`}
                      />
                      <span className="truncate">{s.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                          isAnomaly
                            ? 'bg-[#ffb547]/15 text-[#ffd38f]'
                            : 'bg-[#00c99a]/15 text-[#7ef2d4]'
                        }`}
                      >
                        {isAnomaly ? 'ANOMALY' : 'CLINICAL'}
                      </span>
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Custom Speed Dropdown (replaces native OS select) */}
        <div ref={speedMenuRef} className="relative">
          <button
            type="button"
            disabled={busy}
            aria-haspopup="listbox"
            aria-expanded={speedMenuOpen}
            onClick={() => {
              setSpeedMenuOpen((p) => !p);
              setScenarioMenuOpen(false);
            }}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#1f5672] bg-[#082236] px-3 text-xs font-medium text-[#eaf7fc] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-[#27e8f2]/60 hover:bg-[#0c2d46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="sr-only">Simulation speed: </span>
            <Gauge className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
            <span>{selectedSpeed.label}</span>
            <span className="hidden font-mono text-[10px] text-[#8eb0c3] sm:inline">
              {selectedSpeed.hint}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#8eb0c3] transition-transform duration-150 ${
                speedMenuOpen ? 'rotate-180 text-[#27e8f2]' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {speedMenuOpen ? (
            <div
              role="listbox"
              aria-label="Simulation speed options"
              className="absolute left-0 z-40 mt-1.5 w-48 rounded-xl border border-[#1f5672] bg-[#051a2a] p-1.5 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.88)]"
            >
              {SPEED_OPTIONS.map((opt) => {
                const isSelected = opt.value === speedMode;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSpeedMode(opt.value);
                      setSpeedMenuOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#0e354f] font-semibold text-[#eaf7fc]'
                        : 'text-[#cde2ed] hover:bg-[#0a273c] hover:text-[#eaf7fc]'
                    }`}
                  >
                    <span>
                      <span className="block">{opt.label}</span>
                      <span className="block font-mono text-[10px] text-[#8eb0c3]">{opt.hint}</span>
                    </span>
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* High-Contrast Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || filteredScenarios.length === 0}
            onClick={() => void handleStart()}
            className={`${ACTION_BTN_BASE} border-[#5eead4]/55 bg-[#0f766e] hover:bg-[#115e59]`}
          >
            {pendingAction === 'start' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
            <span>{pendingAction === 'start' ? 'Starting…' : 'Start Scenario'}</span>
          </button>

          {activeRun && (isRunning || isPaused) ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleControl(isRunning ? 'pause' : 'resume')}
              className={`${ACTION_BTN_BASE} ${
                isRunning
                  ? 'border-[#fcd34d]/55 bg-[#b45309] hover:bg-[#d97706]'
                  : 'border-[#6ee7b7]/55 bg-[#059669] hover:bg-[#10b981]'
              }`}
            >
              {pendingAction === 'pause' || pendingAction === 'resume' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : isRunning ? (
                <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              )}
              <span>
                {pendingAction === 'pause'
                  ? 'Pausing…'
                  : pendingAction === 'resume'
                    ? 'Resuming…'
                    : isRunning
                      ? 'Pause'
                      : 'Resume'}
              </span>
            </button>
          ) : null}

          {activeRun ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleControl('step')}
              className={`${ACTION_BTN_BASE} border-[#38bdf8]/50 bg-[#0f3d57] text-[#eaf7fc] hover:bg-[#165375]`}
            >
              {pendingAction === 'step' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Step</span>
            </button>
          ) : null}

          {canStop ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleControl('stop')}
              className={`${ACTION_BTN_BASE} border-[#fda4af]/55 bg-[#be123c] hover:bg-[#e11d48]`}
            >
              {pendingAction === 'stop' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              )}
              <span>{pendingAction === 'stop' ? 'Stopping…' : 'Stop'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* D. Live vitals & ECG strip */}
      {activeRun ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-2">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-[#96b3c4]">
              <span>
                Run: <strong className="text-[#eaf7fc]">{activeRun.scenario_name}</strong>
              </span>
              <span className="font-mono">
                {activeRun.status} · Tick {activeRun.current_tick}/{activeRun.max_ticks} · Route:{' '}
                {activeRun.route_source ?? 'N/A'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">HR (bpm)</p>
                <p className="font-mono text-lg font-bold text-[#27e8f2]">
                  {latest?.heart_rate_bpm ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">SpO₂ (%)</p>
                <p className="font-mono text-lg font-bold text-[#7ef2d4]">
                  {latest?.spo2_pct ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">BP (mmHg)</p>
                <p className="font-mono text-lg font-bold text-[#eaf7fc]">
                  {latest?.systolic_mmhg ?? '—'}/{latest?.diastolic_mmhg ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#17445b] bg-[#04141f] p-2.5">
                <p className="text-[10px] text-[#96b3c4]">Quality</p>
                <p className="font-mono text-xs font-bold text-amber-300">
                  {latest?.quality_status ?? 'IDLE'}
                </p>
              </div>
            </div>
            {latest?.alert_flag && latest.alert_summary ? (
              <p className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200">
                {latest.alert_summary}
              </p>
            ) : null}
          </div>
          <EcgStrip waveform={latest?.ecg_waveform ?? []} rhythm={latest?.ecg_rhythm ?? 'IDLE'} />
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#96b3c4]">
          No simulation run yet ({runs.length} stored). Click <strong>Start Scenario</strong> to
          stream simulated vitals, ECG waveforms, alerts, and simulated ambulance movement across
          authorized workspaces.
        </p>
      )}
    </section>
  );
}
