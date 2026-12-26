import { ArrowRight } from 'lucide-react';
import type { MapHospital } from '../../services/command-centre.service';

interface DispatcherHospitalCapacityCardProps {
  hospitals: MapHospital[];
  onViewDetails: () => void;
}

export function DispatcherHospitalCapacityCard({
  hospitals,
  onViewDetails,
}: DispatcherHospitalCapacityCardProps) {
  const total = hospitals.length;
  const confirmed = hospitals.filter((h) => h.capacityConfirmationState === 'CONFIRMED_AVAILABLE').length;
  const constrained = hospitals.filter((h) => h.capacityConfirmationState === 'CONSTRAINED').length;
  const diverting = hospitals.filter((h) => h.capacityConfirmationState === 'DIVERTING').length;
  const unconfirmed = Math.max(0, total - confirmed - constrained - diverting);

  const pct = total > 0 ? Math.round((confirmed / total) * 100) : 0;
  const radius = 32;
  const circ = 2 * Math.PI * radius;
  const dash = (pct / 100) * circ;

  return (
    <section className="lg-dispatch-panel flex flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Hospital Capacity</h2>
        <button
          type="button"
          onClick={onViewDetails}
          className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline"
        >
          <span>View Details</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative flex h-[80px] w-[80px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="40" cy="40" r={radius} fill="none" stroke="#17445b" strokeWidth="8" />
            <circle
              cx="40"
              cy="40"
              r={radius}
              fill="none"
              stroke="#00c99a"
              strokeWidth="8"
              strokeDasharray={`${dash} ${circ}`}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute text-center leading-tight">
            <p className="font-display text-sm font-extrabold text-[#eaf7fc] tabular-nums">{pct}%</p>
            <p className="text-[8px] text-[#96b3c4]">Confirmed</p>
          </div>
        </div>

        <ul className="min-w-0 flex-1 space-y-1 text-[11px]">
          <li className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
              <span className="h-2 w-2 rounded-full bg-[#00c99a]" /> Confirmed
            </span>
            <span className="font-mono font-bold text-[#eaf7fc]">{confirmed}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
              <span className="h-2 w-2 rounded-full bg-[#ffb547]" /> Constrained
            </span>
            <span className="font-mono font-bold text-[#eaf7fc]">{constrained}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
              <span className="h-2 w-2 rounded-full bg-[#ff4d61]" /> Diverting
            </span>
            <span className="font-mono font-bold text-[#eaf7fc]">{diverting}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
              <span className="h-2 w-2 rounded-full bg-[#8495a3]" /> Unconfirmed
            </span>
            <span className="font-mono font-bold text-[#eaf7fc]">{unconfirmed}</span>
          </li>
        </ul>
      </div>

      <p className="mt-2.5 text-[10px] text-[#96b3c4]">
        Reporting-state summary — live bed counts unavailable without hospital HMIS feed.
      </p>
    </section>
  );
}
