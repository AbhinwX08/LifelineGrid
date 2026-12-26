import { BedDouble, Clock, Siren, Users } from 'lucide-react';
import type { HospitalSectionId } from './HospitalSidebar';

interface HospitalKpiRowProps {
  emergencyArrivals: number;
  totalBeds: number | null;
  availableBeds: number | null;
  onNavigate: (section: HospitalSectionId) => void;
}

export function HospitalKpiRow({
  emergencyArrivals,
  totalBeds,
  availableBeds,
  onNavigate,
}: HospitalKpiRowProps) {
  const hasBeds = totalBeds !== null && totalBeds > 0 && availableBeds !== null;
  const availPct = hasBeds ? Math.round((availableBeds! / totalBeds!) * 1000) / 10 : null;
  const estOccupied = hasBeds ? Math.max(0, totalBeds! - availableBeds!) : null;

  return (
    <section aria-label="Hospital key operational metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <button
        type="button"
        onClick={() => onNavigate('incoming')}
        className="lg-hosp-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff4d61]/18 text-[#ff7888]">
          <Siren className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Emergency Arrivals</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {emergencyArrivals}
          </p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">Active incoming referrals</p>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('beds')}
        className="lg-hosp-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00d5e8]/18 text-[#27e8f2]">
          <BedDouble className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Total Beds</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {totalBeds !== null ? totalBeds : '—'}
          </p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">
            {hasBeds ? 'Latest reported snapshots' : 'No bed records reported'}
          </p>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('beds')}
        className="lg-hosp-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00bfa6]/18 text-[#00c99a]">
          <BedDouble className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Available Beds</p>
          <div className="flex items-baseline gap-2">
            <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {availableBeds !== null ? availableBeds : '—'}
            </p>
            {availPct !== null ? (
              <span className="rounded-full bg-[#00c99a]/18 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7ef2d4]">
                {availPct}%
              </span>
            ) : null}
          </div>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">Excludes occupied/unknown</p>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('admissions')}
        className="lg-hosp-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#35bceb]/18 text-[#35bceb]">
          <Users className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Reported Occupied</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {estOccupied !== null ? estOccupied : '—'}
          </p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">
            {estOccupied !== null ? 'Total − available snapshot' : 'No HMIS admission feed'}
          </p>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('reports')}
        className="lg-hosp-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0d2b40] text-[#a9c2d0]">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Avg Handover Time</p>
          <p className="font-display text-xl leading-tight font-extrabold text-[#eaf7fc]">—</p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">Insufficient completed data</p>
        </div>
      </button>
    </section>
  );
}
