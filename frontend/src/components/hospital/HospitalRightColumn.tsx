import { AlertTriangle, ArrowRight, Siren } from 'lucide-react';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import type { ReferralRecord } from '../../services/referrals.service';
import { formatIstTime } from '../../utils/datetime';
import { formatDepartmentDisplayName, isCapacitySnapshotStale } from './hospitalFormatters';
import { HospitalIncomingWidget } from './HospitalIncomingWidget';

interface HospitalRightColumnProps {
  departments: HospitalDepartmentCapacity[];
  incomingReferrals: ReferralRecord[];
  lastUpdatedAt?: string | null;
  onOpenEd: () => void;
  onOpenIncoming: () => void;
  onSelectDepartment?: (departmentId: string) => void;
}

export function HospitalRightColumn({
  departments,
  incomingReferrals,
  lastUpdatedAt = null,
  onOpenEd,
  onOpenIncoming,
  onSelectDepartment,
}: HospitalRightColumnProps) {
  // Keep distinct EMERGENCY_ED and EMERGENCY records separate — NEVER merge into a misleading sum
  const emergencyDepts = departments.filter((d) => {
    const code = d.department_code.toUpperCase();
    return code === 'EMERGENCY_ED' || code === 'EMERGENCY';
  });
  const displayList = emergencyDepts.length > 0 ? emergencyDepts : departments.slice(0, 1);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Emergency Department Occupancy Comparison (distinct DB records) */}
      <section className="lg-hosp-panel-glow flex flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
            <Siren className="h-4 w-4 text-[#ff7888]" aria-hidden="true" />
            <span>Emergency Occupancy</span>
          </h2>
          <span className="font-mono text-[9.5px] text-[#7c99aa]">
            {displayList.length} dept{displayList.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="mt-3 space-y-3">
          {displayList.map((dept) => {
            const hasBeds =
              dept.total_beds !== null && dept.total_beds > 0 && dept.available_beds !== null;
            const occupied = hasBeds ? Math.max(0, dept.total_beds! - dept.available_beds!) : 0;
            const occPct = hasBeds ? Math.round((occupied / dept.total_beds!) * 100) : 0;
            const stale = isCapacitySnapshotStale(dept.expires_at);
            const barColor =
              occPct >= 85
                ? 'from-[#e11d48] to-[#ff6b81]'
                : occPct >= 65
                  ? 'from-[#d97706] to-[#fbbf24]'
                  : 'from-[#00a99d] to-[#27e8f2]';

            return (
              <button
                key={dept.department_id}
                type="button"
                onClick={() => (onSelectDepartment ? onSelectDepartment(dept.department_id) : onOpenEd())}
                className="w-full cursor-pointer rounded-xl border border-[#17445b] bg-[#061c2c] p-3 text-left transition-colors hover:border-[#27e8f2]/65 hover:bg-[#08263b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      title={`Code: ${dept.department_code}`}
                      className="truncate text-xs font-bold text-[#eaf7fc]"
                    >
                      {formatDepartmentDisplayName(dept.department_code, dept.display_name)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {stale ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#ffd38f]">
                        <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                        Outdated
                      </span>
                    ) : null}
                    <span className="font-mono text-sm font-extrabold text-[#eaf7fc] tabular-nums">
                      {hasBeds ? `${occPct}%` : '—'}
                    </span>
                  </div>
                </div>

                {/* Stacked Occupancy Bar */}
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#0b2a3d]">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all`}
                    style={{ width: hasBeds ? `${Math.max(4, occPct)}%` : '0%' }}
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                  <span className="text-[#ff9aa6]">
                    Occupied: <strong className="text-[#eaf7fc]">{hasBeds ? occupied : '—'}</strong>
                  </span>
                  <span className="text-[#7ef2d4]">
                    Available: <strong className="text-[#eaf7fc]">{hasBeds ? dept.available_beds : '—'}</strong>
                  </span>
                  <span className="text-[#ffd38f]">
                    ICU: <strong className="text-[#eaf7fc]">{dept.critical_care_beds_available ?? '—'}</strong>
                  </span>
                  <span className="text-[#96b3c4]">
                    Total: <strong className="text-[#eaf7fc]">{dept.total_beds ?? '—'}</strong>
                  </span>
                </div>

                {dept.observed_at ? (
                  <p className="mt-1.5 font-mono text-[9px] text-[#7c99aa]">
                    Updated {formatIstTime(dept.observed_at)}
                  </p>
                ) : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenEd}
          className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#077d73] py-2 text-xs font-bold text-white transition-colors hover:bg-[#066960]"
        >
          <span>View Incoming Referrals</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </section>

      {/* Compact Interactive Incoming Ambulance Indicator */}
      <HospitalIncomingWidget
        incomingReferrals={incomingReferrals}
        lastUpdatedAt={lastUpdatedAt}
        onOpenFullQueue={onOpenIncoming}
      />
    </div>
  );
}
