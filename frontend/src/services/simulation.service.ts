import { apiGet, apiPost } from './http-client';

export interface VitalScenarioSpec {
  code: string;
  name: string;
  category: 'CLINICAL_SIM' | 'SENSOR_ANOMALY_SIM';
  description: string;
  defaultTicks: number;
  ecgRhythm: string;
}

export interface SimulationRun {
  id: string;
  scenario_code: string;
  scenario_name: string;
  seed: number;
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'STOPPED' | 'FAILED';
  speed_mode: 'RAPID' | 'NORMAL' | 'SLOW' | 'PAUSED' | 'STEP';
  tick_interval_ms: number;
  current_tick: number;
  max_ticks: number;
  route_distance_meters: number | null;
  route_duration_seconds: number | null;
  route_source: string | null;
  care_mission_id: string | null;
  ambulance_id: string | null;
  hospital_id: string | null;
  updated_at: string;
}

export interface VitalObservation {
  id: string;
  device_id: string;
  scenario_code: string;
  tick_number: number;
  heart_rate_bpm: number | null;
  spo2_pct: number | null;
  systolic_mmhg: number | null;
  diastolic_mmhg: number | null;
  respiratory_rate: number | null;
  temperature_c: number | null;
  blood_glucose_mgdl: number | null;
  pain_score: number | null;
  consciousness_code: string | null;
  ecg_rhythm: string | null;
  ecg_waveform: number[] | null;
  quality_status: string;
  alert_flag: boolean;
  alert_summary: string | null;
  is_simulated: boolean;
  recorded_at: string;
}

export async function fetchScenarios(signal?: AbortSignal) {
  const res = await apiGet<{ isSimulatedOnly: boolean; scenarios: VitalScenarioSpec[] }>(
    '/simulation/scenarios',
    signal
  );
  return res.data;
}

export async function fetchSimulationRuns(signal?: AbortSignal) {
  const res = await apiGet<{ runs: SimulationRun[] }>('/simulation/runs', signal);
  return res.data;
}

export async function fetchRunVitals(runId: string, signal?: AbortSignal) {
  const res = await apiGet<{ runId: string; isSimulated: boolean; observations: VitalObservation[] }>(
    `/simulation/runs/${encodeURIComponent(runId)}/vitals`,
    signal
  );
  return res.data;
}

export async function startSimulationRun(body: {
  scenarioCode: string;
  speedMode?: 'RAPID' | 'NORMAL' | 'SLOW' | 'PAUSED' | 'STEP';
  seed?: number;
  maxTicks?: number;
}) {
  const res = await apiPost<{ run: SimulationRun }>('/simulation/runs', body);
  return res.data;
}

export async function controlSimulationRun(
  runId: string,
  body: { action: 'pause' | 'resume' | 'step' | 'stop' | 'speed'; speedMode?: 'RAPID' | 'NORMAL' | 'SLOW' | 'PAUSED' | 'STEP' }
) {
  const res = await apiPost<{ run: SimulationRun; vital?: VitalObservation }>(
    `/simulation/runs/${encodeURIComponent(runId)}/control`,
    body
  );
  return res.data;
}
