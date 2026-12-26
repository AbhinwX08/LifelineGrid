import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Droplets,
  Gauge,
  HeartPulse,
  Minus,
  Plus,
  Sparkles,
  Thermometer,
} from 'lucide-react';
import type { ClinicianPacketSummary } from '../../services/clinician.service';

interface ClinicianVitalsAndAiColumnProps {
  selectedPacket: ClinicianPacketSummary | null;
  onOpenPacketReview: () => void;
}

const VITAL_TILES = [
  { key: 'hr', label: 'HR', unit: 'bpm', icon: HeartPulse, color: '#ff7888' },
  { key: 'spo2', label: 'SpO₂', unit: '%', icon: Droplets, color: '#38e8ff' },
  { key: 'temp', label: 'Temp', unit: '°C', icon: Thermometer, color: '#7ef2d4' },
  { key: 'bp', label: 'BP', unit: 'mmHg', icon: Gauge, color: '#c4b5fd' },
] as const;

export function ClinicianVitalsAndAiColumn({
  selectedPacket,
  onOpenPacketReview,
}: ClinicianVitalsAndAiColumnProps) {
  const [assistantCollapsed, setAssistantCollapsed] = useState(false);

  // Deterministic non-AI record completeness check built ONLY from actual packet fields
  const verifiedChecks: string[] = [];
  const gapChecks: string[] = [];

  if (selectedPacket) {
    if (selectedPacket.patient_ref_code) {
      verifiedChecks.push(`Patient linked (${selectedPacket.patient_ref_code})`);
    } else {
      gapChecks.push('No linked patient profile');
    }

    if (selectedPacket.latest_review_outcome === 'APPROVED') {
      verifiedChecks.push('Packet review approved');
    } else {
      gapChecks.push('Clinician packet review pending');
    }

    if (selectedPacket.open_clarifications > 0) {
      gapChecks.push(`${selectedPacket.open_clarifications} open clarification(s)`);
    }

    if (selectedPacket.capacity_confirmation_state === 'CONFIRMED_AVAILABLE') {
      verifiedChecks.push('Hospital capacity confirmed');
    } else {
      gapChecks.push(`Capacity: ${selectedPacket.capacity_confirmation_state ?? 'UNCONFIRMED'}`);
    }

    if (selectedPacket.is_simulated_eta) {
      gapChecks.push('ETA is simulated fallback');
    }
  } else {
    gapChecks.push('Select an authorized packet to inspect');
  }

  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {/* Live Vital Signs — honest unavailable telemetry state */}
      <section className="lg-clin-panel flex min-w-0 flex-col p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Live Vital Signs</h2>
          </div>
          <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2 py-0.5 font-mono text-[9px] font-bold text-[#a9c2d0]">
            Sensor Offline
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          {VITAL_TILES.map(({ key, label, unit, icon: Icon, color }) => (
            <div
              key={key}
              className="rounded-xl border border-[#17445b]/80 bg-[#061c2c]/90 px-2.5 py-2"
            >
              <div className="flex items-center justify-between gap-1">
                <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden="true" />
                <span className="font-mono text-[10px] text-[#96b3c4]">{label}</span>
              </div>
              <p className="mt-1 font-mono text-lg leading-none font-bold text-[#eaf7fc] tabular-nums">
                —
                <span className="ml-1 text-[10px] font-normal text-[#96b3c4]">{unit}</span>
              </p>
            </div>
          ))}
        </div>

        {/* Honest empty waveform area */}
        <div className="mt-3 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#17445b] bg-[#051726]/80 px-3 py-3 text-center">
          <svg viewBox="0 0 200 24" className="h-5 w-full max-w-[180px]" aria-hidden="true">
            <line
              x1="0"
              y1="12"
              x2="200"
              y2="12"
              stroke="#2a556e"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          </svg>
          <p className="mt-1 text-[10px] font-medium text-[#96b3c4]">
            No bedside or wearable monitor connected
          </p>
        </div>
      </section>

      {/* VITALIS ASSISTANT — restrained violet accent, strictly labeled non-AI record summary */}
      <section className="lg-clin-vitalis-panel flex min-w-0 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-4 w-4 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
            <h2 className="whitespace-nowrap font-display text-[11px] font-extrabold tracking-wide text-[#ede9fe]">
              VITALIS CHECK
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setAssistantCollapsed((p) => !p)}
            aria-label={assistantCollapsed ? 'Expand record check panel' : 'Collapse record check panel'}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#7c5cfc]/40 bg-[#7c5cfc]/15 text-[#ddd6fe] hover:bg-[#7c5cfc]/30"
          >
            {assistantCollapsed ? (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <p className="mt-1.5 inline-flex w-fit items-center rounded-full border border-[#a78bfa]/40 bg-[#5b46d9]/25 px-2 py-0.5 font-mono text-[9px] font-bold text-[#e9d5ff]">
          AI OFF · NON-AI SUMMARY
        </p>

        {!assistantCollapsed ? (
          <>
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#d9d6fe]">
              Deterministic check of actual database fields. No autonomous diagnosis or approval.
            </p>

            <ul className="mt-2.5 flex-1 space-y-1.5 text-[11px]">
              {verifiedChecks.map((item) => (
                <li key={item} className="flex items-start gap-1.5 text-[#99f6e4]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2dd4bf]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
              {gapChecks.slice(0, 3).map((item) => (
                <li key={item} className="flex items-start gap-1.5 text-[#fde68a]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fbbf24]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={onOpenPacketReview}
              className="lg-clin-vitalis-btn mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold"
            >
              <span>Open Packet Review</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <p className="mt-2 text-[11px] text-[#c4b5fd]">
            Panel collapsed. Click + to view deterministic completeness checks.
          </p>
        )}
      </section>
    </div>
  );
}
