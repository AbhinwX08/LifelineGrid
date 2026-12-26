import { ArrowRight, Droplet, HeartPulse, Thermometer } from 'lucide-react';

interface PatientHealthOverviewCardProps {
  onViewDetails: () => void;
}

/**
 * Health Overview card strictly honoring operational truthfulness:
 * No connected wearable/vitals feed exists yet in the backend schema,
 * so zero fabricated medical readings are displayed.
 */
export function PatientHealthOverviewCard({ onViewDetails }: PatientHealthOverviewCardProps) {
  return (
    <section className="lg-patient-card relative flex flex-col justify-between overflow-hidden p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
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

        {/* Reference-matched 3-metric circular structure with honest unavailable values */}
        <div className="mt-5 grid grid-cols-3 gap-3 text-center">
          <div className="flex flex-col items-center">
            <div className="flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border-[5px] border-[#00a99d]/25 bg-white/80">
              <HeartPulse className="h-4 w-4 text-[#077d73]" aria-hidden="true" />
              <span className="mt-0.5 font-mono text-sm font-bold text-[#102533]">—</span>
              <span className="text-[9px] font-medium text-[#526273]">BPM</span>
            </div>
            <p className="mt-2 text-xs font-semibold text-[#172a40]">Heart Rate</p>
          </div>

          <div className="flex flex-col items-center">
            <div className="flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border border-[#d7263d]/18 bg-white/65">
              <Droplet className="h-4 w-4 text-[#d7263d]" aria-hidden="true" />
              <span className="mt-0.5 font-mono text-sm font-bold text-[#102533]">—</span>
              <span className="text-[9px] font-medium text-[#526273]">%</span>
            </div>
            <p className="mt-2 text-xs font-semibold text-[#172a40]">SpO₂</p>
          </div>

          <div className="flex flex-col items-center">
            <div className="flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border border-[#d76a26]/20 bg-white/65">
              <Thermometer className="h-4 w-4 text-[#c25412]" aria-hidden="true" />
              <span className="mt-0.5 font-mono text-sm font-bold text-[#102533]">—</span>
              <span className="text-[9px] font-medium text-[#526273]">°C</span>
            </div>
            <p className="mt-2 text-xs font-semibold text-[#172a40]">Body Temp</p>
          </div>
        </div>

        <p className="mt-4 rounded-xl border border-[#077d73]/18 bg-white/70 px-3 py-2 text-center text-[11px] font-medium text-[#46606d]">
          No health readings available. Wearable vitals integration is not connected.
        </p>
      </div>

      {/* Subtle aqua bottom wave accent echoing reference */}
      <svg
        viewBox="0 0 360 36"
        className="pointer-events-none mt-2 h-6 w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0,20 C75,38 145,2 225,22 C285,36 330,10 360,18 L360,36 L0,36 Z"
          fill="rgba(0, 169, 157, 0.22)"
        />
        <path
          d="M0,26 C90,10 180,38 270,18 C315,10 340,22 360,26 L360,36 L0,36 Z"
          fill="rgba(35, 199, 183, 0.30)"
        />
      </svg>
    </section>
  );
}
