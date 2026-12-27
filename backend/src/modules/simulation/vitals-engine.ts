/**
 * Deterministic, scenario-driven synthetic patient vitals & ECG waveform engine.
 *
 * SAFETY:
 * - Strictly for educational / technical demonstration simulations.
 * - Never presents readings as real clinical measurements or diagnostic advice.
 */

export type VitalQualityStatus =
  | 'VALID'
  | 'DELAYED'
  | 'MISSING'
  | 'CONFLICTING'
  | 'OUT_OF_RANGE_ARTIFACT'
  | 'DISCONNECTED';

export interface VitalScenarioSpec {
  code: string;
  name: string;
  category: 'CLINICAL_SIM' | 'SENSOR_ANOMALY_SIM';
  description: string;
  defaultTicks: number;
  ecgRhythm: string;
}

export const VITAL_SCENARIOS: ReadonlyArray<VitalScenarioSpec> = [
  {
    code: 'acute_cardiac_deterioration',
    name: 'Cardiac Deterioration During Transport',
    category: 'CLINICAL_SIM',
    description: 'Progressive tachycardia, SpO2 decline, and hypotension during ambulance transit with simulated stabilization after intervention.',
    defaultTicks: 24,
    ecgRhythm: 'SINUS_TACHYCARDIA',
  },
  {
    code: 'stable',
    name: 'Stable Baseline Patient',
    category: 'CLINICAL_SIM',
    description: 'Physiological readings stay within calm bounded ranges with minor natural variability.',
    defaultTicks: 20,
    ecgRhythm: 'NORMAL_SINUS',
  },
  {
    code: 'gradual_deterioration',
    name: 'Gradual Multi-Parameter Deterioration',
    category: 'CLINICAL_SIM',
    description: 'Slow upward drift in HR/RR paired with downward SpO2 and BP trend.',
    defaultTicks: 24,
    ecgRhythm: 'SINUS_TACHYCARDIA',
  },
  {
    code: 'recovery_after_intervention',
    name: 'Recovery After Simulated Intervention',
    category: 'CLINICAL_SIM',
    description: 'Starts distressed and progressively recovers toward target baseline after tick 6.',
    defaultTicks: 24,
    ecgRhythm: 'NORMAL_SINUS',
  },
  {
    code: 'respiratory_distress',
    name: 'Respiratory Distress Simulation',
    category: 'CLINICAL_SIM',
    description: 'Elevated respiratory rate with declining oxygen saturation until supplemental O2 phase.',
    defaultTicks: 20,
    ecgRhythm: 'SINUS_TACHYCARDIA',
  },
  {
    code: 'hypotension',
    name: 'Hypotension Simulation',
    category: 'CLINICAL_SIM',
    description: 'Progressive drop in systolic/diastolic blood pressure with compensatory heart-rate rise.',
    defaultTicks: 20,
    ecgRhythm: 'SINUS_TACHYCARDIA',
  },
  {
    code: 'fever_deterioration',
    name: 'Fever-Related Deterioration',
    category: 'CLINICAL_SIM',
    description: 'Rising temperature paired with elevated HR and respiratory rate.',
    defaultTicks: 20,
    ecgRhythm: 'SINUS_TACHYCARDIA',
  },
  {
    code: 'improving_spo2',
    name: 'Improving Oxygen Saturation',
    category: 'CLINICAL_SIM',
    description: 'Gradual SpO2 recovery from 89% to 98% over simulated transport.',
    defaultTicks: 20,
    ecgRhythm: 'NORMAL_SINUS',
  },
  {
    code: 'unstable_escalation',
    name: 'Unstable Patient Requiring Escalation',
    category: 'CLINICAL_SIM',
    description: 'Oscillating tachycardia/hypotension triggering simulated threshold alerts.',
    defaultTicks: 20,
    ecgRhythm: 'IRREGULAR_SIM',
  },
  {
    code: 'false_sensor_spike',
    name: 'False Sensor Reading (Artifact)',
    category: 'SENSOR_ANOMALY_SIM',
    description: 'Injects transient motion/sensor spikes tagged OUT_OF_RANGE_ARTIFACT.',
    defaultTicks: 18,
    ecgRhythm: 'ARTIFACT_NOISE',
  },
  {
    code: 'missing_sensor_data',
    name: 'Missing Sensor Data Gaps',
    category: 'SENSOR_ANOMALY_SIM',
    description: 'Intermittent null readings tagged MISSING to test UI gap handling.',
    defaultTicks: 18,
    ecgRhythm: 'NORMAL_SINUS',
  },
  {
    code: 'device_disconnection',
    name: 'Simulated Device Disconnection',
    category: 'SENSOR_ANOMALY_SIM',
    description: 'Monitor drops offline between ticks 6 and 12 tagged DISCONNECTED.',
    defaultTicks: 18,
    ecgRhythm: 'LEAD_OFF',
  },
  {
    code: 'delayed_transmission',
    name: 'Delayed Data Transmission',
    category: 'SENSOR_ANOMALY_SIM',
    description: 'Observations arrive tagged DELAYED to exercise staleness indicators.',
    defaultTicks: 18,
    ecgRhythm: 'NORMAL_SINUS',
  },
  {
    code: 'conflicting_measurements',
    name: 'Conflicting Sensor Measurements',
    category: 'SENSOR_ANOMALY_SIM',
    description: 'Alternates diverging readings tagged CONFLICTING.',
    defaultTicks: 18,
    ecgRhythm: 'NORMAL_SINUS',
  },
  {
    code: 'acute_event_spike',
    name: 'Acute Sudden Event Simulation',
    category: 'CLINICAL_SIM',
    description: 'Abrupt deterioration at tick 8 crossing multiple simulated alert thresholds.',
    defaultTicks: 20,
    ecgRhythm: 'SINUS_TACHYCARDIA',
  },
];

export interface GeneratedVitalSample {
  tickNumber: number;
  deviceId: string;
  heartRateBpm: number | null;
  spo2Pct: number | null;
  systolicMmhg: number | null;
  diastolicMmhg: number | null;
  respiratoryRate: number | null;
  temperatureC: number | null;
  bloodGlucoseMgdl: number | null;
  painScore: number | null;
  consciousnessCode: 'ALERT' | 'VOICE' | 'PAIN' | 'UNRESPONSIVE' | null;
  ecgRhythm: string;
  ecgWaveform: number[];
  qualityStatus: VitalQualityStatus;
  alertFlag: boolean;
  alertSummary: string | null;
}

/** Deterministic mulberry32 PRNG so the same seed + tick always yields identical output. */
function seededNoise(seed: number, tick: number, salt: number): number {
  let t = (seed * 1664525 + tick * 1013904223 + salt * 374761393) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return u * 2 - 1; // [-1, 1]
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

/** Generates a 40-sample synthetic P-QRS-T ECG strip scaled to the current heart rate. */
export function generateEcgWaveform(
  hrBpm: number | null,
  rhythm: string,
  tick: number,
  seed: number
): number[] {
  if (hrBpm === null || rhythm === 'LEAD_OFF') return new Array(40).fill(0);
  const samples = 40;
  const out: number[] = [];
  const freq = clamp(hrBpm / 60, 0.7, 3.0);
  for (let i = 0; i < samples; i++) {
    const phase = ((i / samples) * freq * 2 + tick * 0.13) % 1;
    let y = 0;
    if (rhythm === 'ARTIFACT_NOISE') {
      y = seededNoise(seed, tick, i + 90) * 0.8;
    } else {
      // Synthetic Gaussian P-QRS-T approximation
      y += 0.12 * Math.exp(-(((phase - 0.15) / 0.04) ** 2)); // P wave
      y -= 0.14 * Math.exp(-(((phase - 0.30) / 0.015) ** 2)); // Q
      y += 1.0 * Math.exp(-(((phase - 0.33) / 0.018) ** 2)); // R spike
      y -= 0.25 * Math.exp(-(((phase - 0.36) / 0.015) ** 2)); // S
      y += 0.24 * Math.exp(-(((phase - 0.56) / 0.06) ** 2)); // T wave
      if (rhythm === 'IRREGULAR_SIM') {
        y += seededNoise(seed, tick, i + 150) * 0.08;
      }
    }
    out.push(Number(y.toFixed(3)));
  }
  return out;
}

export function generateVitalSample(params: {
  scenarioCode: string;
  seed: number;
  tickNumber: number;
  maxTicks: number;
  deviceId?: string;
}): GeneratedVitalSample {
  const { scenarioCode, seed, tickNumber, maxTicks } = params;
  const deviceId = params.deviceId ?? `SIM-MON-${String(seed % 1000).padStart(3, '0')}`;
  const p = maxTicks > 0 ? clamp(tickNumber / maxTicks, 0, 1) : 0;

  const nHr = seededNoise(seed, tickNumber, 1);
  const nSpo2 = seededNoise(seed, tickNumber, 2);
  const nSys = seededNoise(seed, tickNumber, 3);
  const nDia = seededNoise(seed, tickNumber, 4);
  const nRr = seededNoise(seed, tickNumber, 5);
  const nTemp = seededNoise(seed, tickNumber, 6);
  const nGlu = seededNoise(seed, tickNumber, 7);

  let hr = 76 + nHr * 3;
  let spo2 = 98 + nSpo2 * 0.6;
  let sys = 120 + nSys * 4;
  let dia = 78 + nDia * 3;
  let rr = 15 + nRr * 1;
  let temp = 36.8 + nTemp * 0.15;
  let glucose = 104 + nGlu * 5;
  let pain = 2;
  let consciousness: GeneratedVitalSample['consciousnessCode'] = 'ALERT';
  let rhythm = 'NORMAL_SINUS';
  let quality: VitalQualityStatus = 'VALID';

  switch (scenarioCode) {
    case 'acute_cardiac_deterioration': {
      // Worsens sharply ticks 0..14, simulated intervention at tick 15 stabilizes trend
      const phase = tickNumber <= 14 ? tickNumber / 14 : 1 - (tickNumber - 14) * 0.08;
      hr = 88 + phase * 44 + nHr * 4;
      spo2 = 96 - phase * 8 + nSpo2 * 0.8;
      sys = 126 - phase * 38 + nSys * 4;
      dia = 82 - phase * 24 + nDia * 3;
      rr = 18 + phase * 11 + nRr * 1.2;
      temp = 36.9 + nTemp * 0.2;
      pain = Math.round(clamp(4 + phase * 5, 0, 10));
      consciousness = phase > 0.75 ? 'VOICE' : 'ALERT';
      rhythm = hr >= 105 ? 'SINUS_TACHYCARDIA' : 'NORMAL_SINUS';
      break;
    }
    case 'gradual_deterioration':
      hr = 78 + p * 42 + nHr * 3;
      spo2 = 97 - p * 8 + nSpo2 * 0.6;
      sys = 122 - p * 32 + nSys * 3;
      dia = 80 - p * 18 + nDia * 2;
      rr = 16 + p * 12 + nRr * 1;
      pain = Math.round(clamp(3 + p * 4, 0, 10));
      rhythm = hr >= 100 ? 'SINUS_TACHYCARDIA' : 'NORMAL_SINUS';
      break;
    case 'recovery_after_intervention': {
      const dist = tickNumber < 6 ? 1 : clamp(1 - (tickNumber - 6) / Math.max(1, maxTicks - 6), 0, 1);
      hr = 76 + dist * 46 + nHr * 3;
      spo2 = 98 - dist * 9 + nSpo2 * 0.5;
      sys = 120 - dist * 28 + nSys * 3;
      dia = 78 - dist * 16 + nDia * 2;
      rr = 15 + dist * 12 + nRr * 1;
      pain = Math.round(clamp(1 + dist * 6, 0, 10));
      break;
    }
    case 'respiratory_distress':
      hr = 90 + p * 28 + nHr * 3;
      spo2 = 95 - p * 10 + nSpo2 * 0.6;
      rr = 22 + p * 12 + nRr * 1.5;
      pain = 5;
      rhythm = 'SINUS_TACHYCARDIA';
      break;
    case 'hypotension':
      hr = 82 + p * 40 + nHr * 3;
      sys = 114 - p * 36 + nSys * 3;
      dia = 74 - p * 24 + nDia * 2;
      spo2 = 96 - p * 3 + nSpo2 * 0.5;
      consciousness = sys < 88 ? 'VOICE' : 'ALERT';
      break;
    case 'fever_deterioration':
      temp = 37.4 + p * 2.4 + nTemp * 0.12;
      hr = 84 + p * 34 + nHr * 3;
      rr = 17 + p * 9 + nRr * 1;
      break;
    case 'improving_spo2':
      spo2 = 89 + p * 9 + nSpo2 * 0.4;
      hr = 104 - p * 24 + nHr * 2;
      rr = 24 - p * 8 + nRr * 0.8;
      break;
    case 'unstable_escalation':
      hr = 112 + Math.sin(tickNumber * 1.1) * 20 + nHr * 4;
      sys = 94 + Math.cos(tickNumber * 0.9) * 18 + nSys * 4;
      spo2 = 92 + Math.sin(tickNumber * 0.8) * 3.5 + nSpo2 * 0.7;
      rhythm = 'IRREGULAR_SIM';
      consciousness = tickNumber % 5 === 0 ? 'VOICE' : 'ALERT';
      break;
    case 'acute_event_spike':
      if (tickNumber >= 8) {
        hr = 132 + nHr * 5;
        spo2 = 88 + nSpo2 * 1;
        sys = 84 + nSys * 4;
        dia = 54 + nDia * 3;
        rr = 29 + nRr * 1.5;
        pain = 8;
        consciousness = 'VOICE';
        rhythm = 'SINUS_TACHYCARDIA';
      }
      break;
    case 'false_sensor_spike':
      if (tickNumber % 5 === 2) {
        hr = 218;
        spo2 = 52;
        quality = 'OUT_OF_RANGE_ARTIFACT';
        rhythm = 'ARTIFACT_NOISE';
      }
      break;
    case 'missing_sensor_data':
      if (tickNumber % 4 === 1) {
        quality = 'MISSING';
      }
      break;
    case 'device_disconnection':
      if (tickNumber >= 6 && tickNumber <= 12) {
        quality = 'DISCONNECTED';
        rhythm = 'LEAD_OFF';
      }
      break;
    case 'delayed_transmission':
      quality = tickNumber % 3 === 0 ? 'DELAYED' : 'VALID';
      break;
    case 'conflicting_measurements':
      if (tickNumber % 3 === 1) {
        hr = tickNumber % 2 === 0 ? 128 : 54;
        quality = 'CONFLICTING';
      }
      break;
    default:
      break;
  }

  const isDropped = quality === 'MISSING' || quality === 'DISCONNECTED';
  const finalHr = isDropped ? null : round1(clamp(hr, 35, 240));
  const finalSpo2 = isDropped ? null : round1(clamp(spo2, 45, 100));
  const finalSys = isDropped ? null : round1(clamp(sys, 60, 230));
  const finalDia = isDropped ? null : round1(clamp(dia, 35, 140));
  const finalRr = isDropped ? null : round1(clamp(rr, 6, 48));
  const finalTemp = isDropped ? null : round1(clamp(temp, 34, 42));
  const finalGlu = isDropped ? null : round1(clamp(glucose, 45, 380));

  // Rules-based simulated alert evaluation (explicitly labelled non-clinical)
  const alerts: string[] = [];
  if (quality === 'DISCONNECTED') alerts.push('Simulated sensor disconnected');
  if (quality === 'OUT_OF_RANGE_ARTIFACT') alerts.push('Possible sensor artifact (unverified)');
  if (quality === 'CONFLICTING') alerts.push('Conflicting readings detected');
  if (quality === 'VALID' || quality === 'DELAYED') {
    if (finalHr !== null && finalHr >= 115) alerts.push(`HR elevated (${finalHr} bpm)`);
    if (finalSpo2 !== null && finalSpo2 <= 92) alerts.push(`SpO2 low (${finalSpo2}%)`);
    if (finalSys !== null && finalSys <= 90) alerts.push(`Systolic BP low (${finalSys} mmHg)`);
    if (finalTemp !== null && finalTemp >= 38.8) alerts.push(`Temp elevated (${finalTemp} °C)`);
  }

  return {
    tickNumber,
    deviceId,
    heartRateBpm: finalHr,
    spo2Pct: finalSpo2,
    systolicMmhg: finalSys,
    diastolicMmhg: finalDia,
    respiratoryRate: finalRr,
    temperatureC: finalTemp,
    bloodGlucoseMgdl: finalGlu,
    painScore: isDropped ? null : pain,
    consciousnessCode: isDropped ? null : consciousness,
    ecgRhythm: rhythm,
    ecgWaveform: generateEcgWaveform(finalHr, rhythm, tickNumber, seed),
    qualityStatus: quality,
    alertFlag: alerts.length > 0,
    alertSummary: alerts.length > 0 ? `[SIMULATED RULE] ${alerts.join('; ')}` : null,
  };
}
