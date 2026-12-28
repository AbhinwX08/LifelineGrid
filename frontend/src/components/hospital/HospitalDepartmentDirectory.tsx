import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Clock,
  Info,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
  HospitalServiceRow,
  HospitalStaffRow,
} from '../../services/hospital-ops.service';
import { formatIstDateTime } from '../../utils/datetime';
import { formatDepartmentDisplayName, isCapacitySnapshotStale } from './hospitalFormatters';

interface HospitalDepartmentDirectoryProps {
  open: boolean;
  hospitalName: string;
  departments: HospitalDepartmentCapacity[];
  staff: HospitalStaffRow[];
  services: HospitalServiceRow[];
  capabilities: HospitalCapabilityRow[];
  initialSelectedId?: string | null;
  onClose: () => void;
}

type StatusFilter = 'ALL' | 'OPEN' | 'CONSTRAINED' | 'DIVERTING' | 'UNKNOWN';

function statusBadgeClasses(status: HospitalDepartmentCapacity['capacity_status']): string {
  switch (status) {
    case 'OPEN':
      return 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]';
    case 'CONSTRAINED':
      return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
    case 'DIVERTING':
      return 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#ff9aa6]';
    default:
      return 'border-[#475569]/70 bg-[#112434] text-[#94a8b7]';
  }
}

export function HospitalDepartmentDirectory({
  open,
  hospitalName,
  departments,
  staff,
  services,
  capabilities,
  initialSelectedId = null,
  onClose,
}: HospitalDepartmentDirectoryProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);

  useEffect(() => {
    if (open) {
      setSelectedId(initialSelectedId ?? null);
    }
  }, [open, initialSelectedId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedId) setSelectedId(null);
        else onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, selectedId, onClose]);

  const hasBothEmergencyRows = useMemo(() => {
    const codes = new Set(departments.map((d) => d.department_code.toUpperCase()));
    return codes.has('EMERGENCY_ED') && codes.has('EMERGENCY');
  }, [departments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((d) => {
      const capStatus = d.capacity_status ?? 'UNKNOWN';
      if (statusFilter !== 'ALL' && capStatus !== statusFilter) return false;
      if (!q) return true;
      const display = formatDepartmentDisplayName(d.department_code, d.display_name).toLowerCase();
      return (
        display.includes(q) ||
        d.department_code.toLowerCase().includes(q) ||
        d.display_name.toLowerCase().includes(q)
      );
    });
  }, [departments, search, statusFilter]);

  const selectedDept = useMemo(
    () => (selectedId ? departments.find((d) => d.department_id === selectedId) ?? null : null),
    [departments, selectedId]
  );

  const selectedStaff = useMemo(() => {
    if (!selectedDept) return [];
    return staff.filter((s) => s.department_id === selectedDept.department_id);
  }, [staff, selectedDept]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Hospital Department Directory"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#1d546e] bg-[#051828] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#17445b] bg-[#061e30] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Building2 className="h-4.5 w-4.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
              <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                {selectedDept
                  ? formatDepartmentDisplayName(selectedDept.department_code, selectedDept.display_name)
                  : 'Department Directory'}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#96b3c4]">
              {hospitalName.replace(/\s*\[DEMO\]/i, '')} ·{' '}
              <span className="font-mono font-semibold text-[#7ef2f7]">
                {departments.length} {departments.length === 1 ? 'Department' : 'Departments'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close department directory"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {selectedDept ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#17445b] bg-[#082235] px-2.5 py-1.5 text-[11px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/60"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Directory</span>
            </button>

            {(() => {
              const stale = isCapacitySnapshotStale(selectedDept.expires_at);
              const total = selectedDept.total_beds;
              const avail = selectedDept.available_beds;
              const occupied = total !== null && avail !== null ? Math.max(0, total - avail) : null;
              const occPct = total && occupied !== null ? Math.round((occupied / total) * 100) : null;
              return (
                <>
                  <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-wide text-[#7c99aa]">
                          DB Code: {selectedDept.department_code}
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[#eaf7fc]">
                          {selectedDept.display_name}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusBadgeClasses(selectedDept.capacity_status)}`}>
                          {selectedDept.capacity_status ?? 'UNKNOWN'}
                        </span>
                        {stale ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#ffd38f]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            STALE
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        ['Total Beds', total !== null ? String(total) : '—'],
                        ['Occupied', occupied !== null ? String(occupied) : '—'],
                        ['Available', avail !== null ? String(avail) : '—'],
                        ['Critical Avail.', selectedDept.critical_care_beds_available !== null ? String(selectedDept.critical_care_beds_available) : '—'],
                      ].map(([label, val]) => (
                        <div key={label} className="rounded-lg border border-[#14394d] bg-[#051828] p-2.5">
                          <dt className="font-mono text-[9.5px] uppercase text-[#7c99aa]">{label}</dt>
                          <dd className="mt-1 font-mono text-base font-extrabold text-[#eaf7fc] tabular-nums">{val}</dd>
                        </div>
                      ))}
                    </dl>

                    {occPct !== null ? (
                      <div className="mt-3">
                        <div className="flex justify-between font-mono text-[10px] text-[#96b3c4]">
                          <span>Snapshot Occupancy</span>
                          <span className="font-bold text-[#7ef2f7]">{occPct}%</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#0b2a3d]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#00a99d] to-[#27e8f2]"
                            style={{ width: `${Math.min(100, occPct)}%` }}
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#14394d] pt-2.5 font-mono text-[10px] text-[#8ba7b8]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#27e8f2]" aria-hidden="true" />
                        Observed: {formatIstDateTime(selectedDept.observed_at)}
                      </span>
                      <span>Expires: {formatIstDateTime(selectedDept.expires_at)}</span>
                    </div>
                  </div>

                  {/* Assigned Authorised Staff (real hospital_staff records only) */}
                  <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                        <Users className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                        <span>Assigned Staff ({selectedStaff.length})</span>
                      </h3>
                      <span className="font-mono text-[9.5px] text-[#7c99aa]">hospital_staff</span>
                    </div>

                    {selectedStaff.length === 0 ? (
                      <p className="mt-2.5 text-[11px] text-[#96b3c4]">
                        No staff members are currently assigned to this department record.
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {selectedStaff.map((member) => (
                          <li
                            key={member.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#14394d] bg-[#051828] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#eaf7fc]">
                                {member.display_name.replace(/\s*\[DEMO\]/gi, '')}
                              </p>
                              <p className="font-mono text-[10px] text-[#96b3c4]">
                                {member.staff_role.replaceAll('_', ' ')}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {member.can_decide_referrals ? (
                                <span className="rounded-full border border-[#27e8f2]/35 bg-[#27e8f2]/12 px-2 py-0.5 font-mono text-[9px] text-[#7ef2f7]">
                                  Referrals
                                </span>
                              ) : null}
                              <span className="rounded-full border border-[#00c99a]/40 bg-[#00c99a]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
                                {member.status}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Facility Verification & Services Reference */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                      <h4 className="flex items-center gap-1.5 font-display text-[11px] font-bold text-[#eaf7fc]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#00c99a]" aria-hidden="true" />
                        <span>Hospital Services ({services.length})</span>
                      </h4>
                      <ul className="mt-2 space-y-1 text-[10.5px]">
                        {services.slice(0, 5).map((s) => (
                          <li key={s.id} className="flex justify-between gap-2">
                            <span className="truncate text-[#d4e7f0]">{s.service_name}</span>
                            <span className="shrink-0 font-mono text-[9px] text-[#ffd38f]">{s.service_status}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                      <h4 className="font-display text-[11px] font-bold text-[#eaf7fc]">
                        Capabilities ({capabilities.length})
                      </h4>
                      <ul className="mt-2 space-y-1 text-[10.5px]">
                        {capabilities.slice(0, 5).map((c) => (
                          <li key={c.id} className="flex justify-between gap-2">
                            <span className="truncate text-[#d4e7f0]">{c.capability_name}</span>
                            <span className="shrink-0 font-mono text-[9px] text-[#7ef2d4]">
                              {c.verification_state === 'VERIFIED_CURRENT' ? 'VERIFIED' : c.verification_state}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Search & Status Filters */}
            <div className="space-y-2.5 border-b border-[#17445b]/70 bg-[#061a2b]/60 px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7c99aa]" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search department name or code…"
                  aria-label="Search departments"
                  className="w-full rounded-xl border border-[#17445b] bg-[#051828] py-2 pr-3 pl-9 text-xs text-[#eaf7fc] placeholder-[#7c99aa] focus:border-[#27e8f2] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter departments by status">
                {(['ALL', 'OPEN', 'CONSTRAINED', 'DIVERTING', 'UNKNOWN'] as StatusFilter[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    aria-pressed={statusFilter === st}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold transition-colors ${
                      statusFilter === st
                        ? 'border-[#27e8f2] bg-[#0c394d] text-[#7ef2f7]'
                        : 'border-[#17445b] bg-[#051828] text-[#91a7b6] hover:text-[#eaf7fc]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {hasBothEmergencyRows ? (
                <p className="flex items-start gap-1.5 rounded-lg border border-[#27e8f2]/30 bg-[#072638]/70 px-2.5 py-1.5 text-[10px] leading-snug text-[#b8dbe9]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                  <span>
                    <strong>EMERGENCY_ED</strong> and <strong>EMERGENCY</strong> are separate database department records with distinct bed snapshots. Displayed labels are differentiated without altering DB identifiers.
                  </span>
                </p>
              ) : null}
            </div>

            {/* Department List */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {filtered.length === 0 ? (
                <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-6 text-center text-xs text-[#96b3c4]">
                  No departments match the current search or filter.
                </div>
              ) : (
                filtered.map((d) => {
                  const displayName = formatDepartmentDisplayName(d.department_code, d.display_name);
                  const staffCount = staff.filter((s) => s.department_id === d.department_id).length;
                  const stale = isCapacitySnapshotStale(d.expires_at);
                  const hasBeds = d.total_beds !== null && d.total_beds > 0 && d.available_beds !== null;
                  const occPct = hasBeds ? Math.round(((d.total_beds! - d.available_beds!) / d.total_beds!) * 100) : null;

                  return (
                    <button
                      key={d.department_id}
                      type="button"
                      onClick={() => setSelectedId(d.department_id)}
                      className="flex w-full cursor-pointer flex-col gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] p-3.5 text-left transition-colors hover:border-[#27e8f2]/65 hover:bg-[#08263b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-display text-xs font-bold text-[#eaf7fc]">
                            {displayName}
                          </p>
                          <p className="font-mono text-[9.5px] text-[#7c99aa]">{d.department_code}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${statusBadgeClasses(d.capacity_status)}`}>
                            {d.capacity_status ?? 'UNKNOWN'}
                          </span>
                          {stale ? (
                            <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-[#ffd38f]">
                              STALE
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#a9c2d0]">
                        <span>
                          {hasBeds
                            ? `${d.available_beds} avail / ${d.total_beds} beds (${occPct}% occ)`
                            : 'Capacity unreported'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#7ef2f7]">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          {staffCount} staff
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
