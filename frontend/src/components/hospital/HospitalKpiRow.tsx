import { AlertTriangle, BedDouble, Clock, Siren, Users } from 'lucide-react';
import type { HospitalHandoverStats } from '../../services/hospital-ops.service';
import type { HospitalSectionId } from './HospitalSidebar';

interface HospitalKpiRowProps {
  emergencyArrivals: number;
  totalBeds: number | null;
  availableBeds: number | null;
  departmentCount: number;
  anySnapshotStale: boolean;
  handoverStats?: HospitalHandoverStats;
  onNavigate: (section: HospitalSectionId) => void;
}

export function HospitalKpiRow({
  emergencyArrivals,
  totalBeds,
  availableBeds,
  departmentCount,
  anySnapshotStale,
  handoverStats,
  onNavigate,
}: HospitalKpiRowProps) {
  const hasBeds = totalBeds !== null && totalBeds > 0 && availableBeds !== null;
  const availPct = hasBeds ? Math.round((availableBeds! / totalBeds!) * 1000) / 10 : null;
  const estOccupied = hasBeds ? Math.max(0, totalBeds! - availableBeds!) : null;
  const occPct = hasBeds ? Math.round((estOccupied! / totalBeds!) * 1000) / 10 : null;

  const hasHandoverAvg =
    handoverStats && handoverStats.avgMinutes !== null && handoverStats.sampleCount > 0;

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
          <p className="text-[11px] font-medium text-[#a9c2d0]">Total Capacity</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {totalBeds !== null ? totalBeds : '—'}
          </p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">
            {departmentCount} dept snapshots
            {anySnapshotStale ? ' · STALE' : ''}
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
          <div className="flex flex-wrap items-baseline gap-1.5">
            <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {availableBeds !== null ? availableBeds : '—'}
            </p>
            {availPct !== null ? (
              <span className="rounded-full bg-[#00c99a]/18 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7ef2d4]">
                {availPct}%
              </span>
            ) : null}
          </div>
          <p className="flex items-center gap-1 truncate font-mono text-[10px] text-[#96b3c4]">
            {anySnapshotStale ? (
              <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-[#ffb547]" aria-hidden="true" />
            ) : null}
            <span>{anySnapshotStale ? 'Snapshot expired · not live' : 'Excludes occupied/unknown'}</span>
          </p>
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
          <div className="flex flex-wrap items-baseline gap-1.5">
            <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {estOccupied !== null ? estOccupied : '—'}
            </p>
            {occPct !== null ? (
              <span className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                occPct >= 85
                  ? 'bg-[#ff4d61]/18 text-[#ff9aa6]'
                  : 'bg-[#35bceb]/18 text-[#93dcf8]'
              }`}>
                {occPct}%
              </span>
            ) : null}
          </div>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">
            {estOccupied !== null && totalBeds !== null
              ? `of ${totalBeds} total${anySnapshotStale ? ' · STALE' : ''}`
              : 'No HMIS admission feed'}
          </p>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('reports')}
        className="lg-hosp-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0d2b40] text-[#7ef2f7]">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Avg Handover Time</p>
          {hasHandoverAvg ? (
            <>
              <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
                {handoverStats.avgMinutes!.toFixed(1)}{' '}
                <span className="text-xs font-semibold text-[#7ef2f7]">min</span>
              </p>
              <p className="truncate font-mono text-[10px] text-[#96b3c4]">
                n={handoverStats.sampleCount} of {handoverStats.totalRecords} handovers
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-base leading-tight font-bold text-[#eaf7fc]">
                Insufficient data
              </p>
              <p className="truncate font-mono text-[10px] text-[#96b3c4]">
                {handoverStats ? `0 of ${handoverStats.totalRecords} completed` : 'No completed handovers'}
              </p>
            </>
          )}
        </div>
      </button>
    </section>
  );
}
