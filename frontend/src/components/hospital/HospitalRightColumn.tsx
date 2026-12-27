import { ArrowRight, Siren, Truck } from 'lucide-react';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import type { ReferralRecord } from '../../services/referrals.service';

interface HospitalRightColumnProps {
  departments: HospitalDepartmentCapacity[];
  incomingReferrals: ReferralRecord[];
  onOpenEd: () => void;
  onOpenIncoming: () => void;
}

export function HospitalRightColumn({
  departments,
  incomingReferrals,
  onOpenEd,
  onOpenIncoming,
}: HospitalRightColumnProps) {
  const ed =
    departments.find(
      (d) =>
        d.department_code.toUpperCase().includes('ED') ||
        d.department_code.toUpperCase().includes('EMERG') ||
        d.display_name.toLowerCase().includes('emergency')
    ) ?? departments[0] ?? null;

  const hasEdBeds = ed !== null && ed.total_beds !== null && ed.total_beds > 0 && ed.available_beds !== null;
  const occupied = hasEdBeds ? Math.max(0, ed!.total_beds! - ed!.available_beds!) : 0;
  const occPct = hasEdBeds ? Math.round((occupied / ed!.total_beds!) * 100) : 0;
  const radius = 34;
  const circ = 2 * Math.PI * radius;
  const dash = (occPct / 100) * circ;

  const queue = incomingReferrals.slice(0, 20);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Emergency Department Panel */}
      <section className="lg-hosp-panel-glow flex flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
            <Siren className="h-4 w-4 text-[#ff7888]" aria-hidden="true" />
            <span>Emergency Department</span>
          </h2>
        </div>

        <div className="mt-3 flex items-center gap-4">
          <div className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center">
            <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="42" cy="42" r={radius} fill="none" stroke="#17445b" strokeWidth="8" />
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke={occPct >= 85 ? '#ff4d61' : occPct >= 65 ? '#ffb547' : '#00c99a'}
                strokeWidth="8"
                strokeDasharray={`${hasEdBeds ? dash : 0} ${circ}`}
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute text-center leading-tight">
              <p className="font-display text-sm font-extrabold text-[#eaf7fc] tabular-nums">
                {hasEdBeds ? `${occPct}%` : '—'}
              </p>
              <p className="text-[8px] text-[#96b3c4]">Occupancy</p>
            </div>
          </div>

          <ul className="min-w-0 flex-1 space-y-1 text-[11px]">
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#ff4d61]" /> Occupied
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{hasEdBeds ? occupied : '—'}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#00c99a]" /> Available
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{hasEdBeds ? ed!.available_beds : '—'}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#ffb547]" /> Critical Care
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">
                {ed?.critical_care_beds_available ?? '—'}
              </span>
            </li>
            <li className="flex justify-between border-t border-[#17445b] pt-1">
              <span className="text-[#96b3c4]">Total</span>
              <span className="font-mono font-bold text-[#eaf7fc]">{ed?.total_beds ?? '—'}</span>
            </li>
          </ul>
        </div>

        <button
          type="button"
          onClick={onOpenEd}
          className="mt-3.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#077d73] py-2 text-xs font-bold text-white transition-colors hover:bg-[#066960]"
        >
          <span>View Details</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </section>

      {/* Incoming Ambulance Queue */}
      <section className="lg-hosp-panel flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
            <Truck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <span>Incoming Ambulances</span>
          </h2>
          <button
            type="button"
            onClick={onOpenIncoming}
            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline"
          >
            <span>View All</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {queue.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[#17445b] p-4 text-center text-[11px] text-[#96b3c4]">
            No incoming referrals addressed to this hospital right now.
          </p>
        ) : (
          <ul tabIndex={0} aria-label="Incoming referral queue" className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
            {queue.map((r) => {
              const barColor =
                r.status === 'PENDING' || r.status === 'SUBMITTED'
                  ? 'border-l-[#ff4d61]'
                  : r.status === 'NEEDS_CLARIFICATION'
                    ? 'border-l-[#ffb547]'
                    : 'border-l-[#00c99a]';
              const etaText =
                r.etaMaxSeconds != null
                  ? `~${Math.max(1, Math.round(r.etaMaxSeconds / 60))}m ${r.isSimulatedEta ? 'SIM' : 'ETA'}`
                  : r.status.replaceAll('_', ' ');
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={onOpenIncoming}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b] border-l-4 ${barColor} bg-[#061a2b]/85 px-3 py-2.5 text-left hover:border-[#27e8f2]/55`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-bold text-[#eaf7fc]">
                        {r.missionCode}
                      </p>
                      <p className="truncate text-[10px] text-[#96b3c4]">
                        {r.requiredCapabilityCode.replaceAll('_', ' ')}
                        {r.assignedAmbulanceCode ? ` • ${r.assignedAmbulanceCode}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#0d2b40] px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                      {etaText}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
