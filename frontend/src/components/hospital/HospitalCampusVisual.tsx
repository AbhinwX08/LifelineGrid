import { lazy, Suspense, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  DoorOpen,
  Layers,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import type { Hospital3DCutawayStyle, Hospital3DMode } from './hospital-3d/sceneController';
import {
  formatDepartmentDisplayName,
  getDiversionStatusMeta,
  isCapacitySnapshotStale,
} from './hospitalFormatters';
import {
  findRoomById,
  getDepartmentsOnFloor,
  HOSPITAL_FLOORS,
  type HospitalFloorId,
} from './hospitalFloorConfig';

const Hospital3DScene = lazy(() => import('./Hospital3DScene'));

interface HospitalCampusVisualProps {
  hospitalName: string;
  operatingStatus: string;
  lastUpdatedAt: string | null;
  departments: HospitalDepartmentCapacity[];
  onSelectDepartment?: (departmentId: string) => void;
}

export function HospitalCampusVisual({
  hospitalName,
  operatingStatus,
  lastUpdatedAt,
  departments,
  onSelectDepartment,
}: HospitalCampusVisualProps) {
  const [selectedFloor, setSelectedFloor] = useState<HospitalFloorId | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [mode, setMode] = useState<Hospital3DMode>('overview');
  const [cutawayStyle, setCutawayStyle] = useState<Hospital3DCutawayStyle>('cutaway');
  const [zoomSignal, setZoomSignal] = useState({ seq: 0, delta: 0 });
  const [resetSignal, setResetSignal] = useState(0);

  const floorObj = selectedFloor
    ? HOSPITAL_FLOORS.find((f) => f.id === selectedFloor) ?? HOSPITAL_FLOORS[4]!
    : null;
  const diversionMeta = getDiversionStatusMeta(operatingStatus);

  const floorDepts = useMemo(
    () => (selectedFloor ? getDepartmentsOnFloor(selectedFloor, departments) : departments),
    [selectedFloor, departments]
  );

  const selectedDept = useMemo(
    () => (selectedDeptId ? departments.find((d) => d.department_id === selectedDeptId) ?? null : null),
    [selectedDeptId, departments]
  );

  const selectedRoom = useMemo(() => findRoomById(selectedRoomId), [selectedRoomId]);

  const handleSelectFloor = (id: HospitalFloorId) => {
    setSelectedFloor(id);
    setSelectedDeptId(null);
    setSelectedRoomId(null);
    setMode('floor');
  };

  const handleSelectDept = (deptId: string) => {
    const dept = departments.find((d) => d.department_id === deptId);
    if (dept) {
      const f = HOSPITAL_FLOORS.find((fl) =>
        fl.departmentCodes.includes(dept.department_code.toUpperCase())
      );
      if (f) setSelectedFloor(f.id);
    }
    setSelectedDeptId(deptId);
    setSelectedRoomId(null);
    setMode('detail');
  };

  const handleSelectRoom = (
    roomId: string,
    floorId: HospitalFloorId,
    departmentCode: string | null
  ) => {
    setSelectedFloor(floorId);
    setSelectedRoomId(roomId);
    if (departmentCode) {
      const dept = departments.find(
        (d) => d.department_code.toUpperCase() === departmentCode.toUpperCase()
      );
      setSelectedDeptId(dept?.department_id ?? null);
    } else {
      setSelectedDeptId(null);
    }
    setMode('detail');
  };

  const handleOverviewMode = () => {
    setSelectedFloor(null);
    setSelectedDeptId(null);
    setSelectedRoomId(null);
    setCutawayStyle('cutaway');
    setMode('overview');
  };

  const capacityStatusDot = (pct: number | null) => {
    if (pct === null) return 'bg-[#64748b]';
    if (pct >= 85) return 'bg-[#ff4d61]';
    if (pct >= 65) return 'bg-[#ffb547]';
    return 'bg-[#00c99a]';
  };

  return (
    <section
      aria-label={`${hospitalName} interactive 3D hospital model`}
      className="lg-hosp-panel-glow relative flex min-h-[480px] flex-col overflow-hidden bg-[#03111d] sm:min-h-[520px] lg:min-h-[540px]"
    >
      {/* Interactive Three.js Architectural 5-Floor Hospital Model (lazy-loaded) */}
      <div className="absolute inset-0">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-[#96b3c4]">
              Loading interactive 3D hospital architecture…
            </div>
          }
        >
          <Hospital3DScene
            selectedFloor={selectedFloor}
            selectedDepartmentId={selectedDeptId}
            selectedRoomId={selectedRoomId}
            mode={mode}
            cutawayStyle={cutawayStyle}
            departments={departments}
            zoomSignal={zoomSignal}
            resetSignal={resetSignal}
            onSelectFloor={handleSelectFloor}
            onSelectDepartment={handleSelectDept}
            onSelectRoom={handleSelectRoom}
          />
        </Suspense>
      </div>

      {/* Top Overlay: Floor Selector (left / horizontal on mobile) + Scope & Camera Controls (right) */}
      <div className="pointer-events-none relative z-10 flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between sm:p-3.5">
        <div className="pointer-events-auto flex flex-col gap-2 sm:w-[154px]">
          <div className="rounded-2xl border border-[#17445b] bg-[#061a2b]/90 p-2 backdrop-blur-md">
            <p className="mb-1.5 hidden items-center gap-1.5 px-1 text-[10px] font-bold text-[#a9c2d0] sm:flex">
              <Layers className="h-3 w-3 text-[#27e8f2]" aria-hidden="true" />
              <span>Select Floor</span>
            </p>
            <div className="flex gap-1 overflow-x-auto sm:flex-col sm:gap-1 sm:overflow-visible">
              {HOSPITAL_FLOORS.map((f) => {
                const active = selectedFloor === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleSelectFloor(f.id)}
                    aria-pressed={active}
                    className={`flex shrink-0 cursor-pointer items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] sm:w-full ${
                      active
                        ? 'bg-[#077d73] text-white shadow-sm'
                        : 'text-[#d4e7f0] hover:bg-[#0d2b40]'
                    }`}
                  >
                    <span className="sm:hidden">{f.shortLabel}</span>
                    <span className="hidden sm:inline">{f.label}</span>
                    {active ? <ChevronRight className="hidden h-3 w-3 sm:inline" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {mode !== 'overview' ? (
            <div className="inline-flex w-fit rounded-xl border border-[#17445b] bg-[#061a2b]/90 p-0.5 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setCutawayStyle('cutaway')}
                aria-pressed={cutawayStyle === 'cutaway'}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[10px] font-bold transition-colors ${
                  cutawayStyle === 'cutaway'
                    ? 'bg-[#0d4d63] text-[#eaf7fc]'
                    : 'text-[#96b3c4] hover:text-white'
                }`}
              >
                Cutaway
              </button>
              <button
                type="button"
                onClick={() => setCutawayStyle('exploded')}
                aria-pressed={cutawayStyle === 'exploded'}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[10px] font-bold transition-colors ${
                  cutawayStyle === 'exploded'
                    ? 'bg-[#0d4d63] text-[#eaf7fc]'
                    : 'text-[#96b3c4] hover:text-white'
                }`}
              >
                Stacked
              </button>
            </div>
          ) : null}
        </div>

        <div className="pointer-events-auto flex items-center justify-between gap-2 sm:flex-col sm:items-end">
          <div className="rounded-2xl border border-[#17445b] bg-[#061a2b]/90 px-3 py-1.5 backdrop-blur-md sm:px-3.5 sm:py-2">
            <p className="text-[9px] font-bold tracking-wider text-[#96b3c4] uppercase">
              Facility Scope
            </p>
            <p
              className={`mt-0.5 flex items-center gap-1.5 text-[11px] font-bold sm:text-xs ${
                diversionMeta.tone === 'positive'
                  ? 'text-[#7ef2d4]'
                  : diversionMeta.tone === 'warning'
                    ? 'text-[#ffd38f]'
                    : 'text-[#eaf7fc]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{diversionMeta.scope}</span>
            </p>
            <p className="mt-0.5 font-mono text-[9px] text-[#96b3c4]">
              {lastUpdatedAt ? formatIstDateTime(lastUpdatedAt) : 'Update timestamp unavailable'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[#17445b] bg-[#061a2b]/90 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setZoomSignal((s) => ({ seq: s.seq + 1, delta: -1.6 }))}
              aria-label="Zoom in 3D hospital"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#eaf7fc] hover:bg-[#0d2f47]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoomSignal((s) => ({ seq: s.seq + 1, delta: 1.6 }))}
              aria-label="Zoom out 3D hospital"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#eaf7fc] hover:bg-[#0d2f47]"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setResetSignal((s) => s + 1)}
              aria-label="Reset 3D camera"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#7ef2f7] hover:bg-[#0d2f47]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Overlay: Contextual Floor / Department / Room Panel + Disclosure + Mode Switcher */}
      <div className="pointer-events-none relative z-10 mt-auto flex flex-col gap-2 p-3 sm:p-3.5">
        {mode !== 'overview' && (floorObj || selectedDept || selectedRoom) ? (
          <div className="pointer-events-auto max-w-xl rounded-2xl border border-[#27e8f2]/35 bg-[#061a2b]/92 px-3 py-2.5 backdrop-blur-md">
            {/* Breadcrumb navigation */}
            <div className="mb-2 flex flex-wrap items-center gap-1 font-mono text-[9px] text-[#96b3c4]">
              <button
                type="button"
                onClick={handleOverviewMode}
                className="inline-flex cursor-pointer items-center gap-1 hover:text-[#27e8f2]"
              >
                <Building2 className="h-2.5 w-2.5" aria-hidden="true" />
                Building
              </button>
              {floorObj ? (
                <>
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => handleSelectFloor(floorObj.id)}
                    className={`cursor-pointer hover:text-[#27e8f2] ${!selectedDept && !selectedRoom ? 'font-bold text-[#7ef2f7]' : ''}`}
                  >
                    {floorObj.label}
                  </button>
                </>
              ) : null}
              {selectedDept ? (
                <>
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => handleSelectDept(selectedDept.department_id)}
                    className={`cursor-pointer hover:text-[#27e8f2] ${!selectedRoom ? 'font-bold text-[#7ef2f7]' : ''}`}
                  >
                    {selectedDept.department_code}
                  </button>
                </>
              ) : null}
              {selectedRoom ? (
                <>
                  <span>/</span>
                  <span className="font-bold text-[#eaf7fc]">{selectedRoom.shortLabel}</span>
                </>
              ) : null}
            </div>

            {selectedRoom ? (
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                      <DoorOpen className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                      <span>{selectedRoom.name}</span>
                    </p>
                    <p className="mt-0.5 font-mono text-[9.5px] text-[#7ef2f7]">
                      {selectedRoom.type} · {floorObj?.label ?? 'Floor'}
                      {selectedRoom.departmentCode ? ` · ${selectedRoom.departmentCode}` : ' · Shared Facility'}
                    </p>
                  </div>
                  <span className="rounded-full border border-[#ffb547]/40 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[8.5px] font-bold text-[#ffd38f]">
                    ILLUSTRATIVE SPACE
                  </span>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#c6dce8]">
                  {selectedRoom.description}
                </p>

                {selectedDept ? (() => {
                  const total = selectedDept.total_beds;
                  const avail = selectedDept.available_beds;
                  const hasBeds = total !== null && total > 0 && avail !== null;
                  const occ = hasBeds ? Math.max(0, total! - avail!) : null;
                  const pct = hasBeds && occ !== null ? Math.round((occ / total!) * 100) : null;
                  const stale = isCapacitySnapshotStale(selectedDept.expires_at);
                  return (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#041422] px-2.5 py-1.5 font-mono text-[10px]">
                      <span className="flex items-center gap-1.5 text-[#d4e7f0]">
                        <span className={`h-2 w-2 rounded-full ${capacityStatusDot(pct)}`} aria-hidden="true" />
                        <span>
                          {selectedDept.department_code}:{' '}
                          {hasBeds ? `Occ ${occ} · Avail ${avail} · Total ${total} (${pct}%)` : 'No bed data'}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        {stale ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ffb547]/18 px-1.5 py-0.5 text-[8.5px] font-bold text-[#ffd38f]">
                            <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                            STALE
                          </span>
                        ) : null}
                        <span className="text-[#96b3c4]">
                          {selectedDept.observed_at ? `Obs ${formatIstTime(selectedDept.observed_at)}` : '—'}
                        </span>
                      </span>
                    </div>
                  );
                })() : (
                  <p className="mt-1.5 font-mono text-[9px] text-[#96b3c4]">
                    No room-level operational bed capacity is tracked for this shared/facility zone.
                  </p>
                )}

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRoomId(null)}
                    className="cursor-pointer text-[10.5px] font-semibold text-[#96b3c4] hover:text-white"
                  >
                    ← Back to {selectedDept ? selectedDept.department_code : floorObj?.label ?? 'floor'}
                  </button>
                  {selectedDept && onSelectDepartment ? (
                    <button
                      type="button"
                      onClick={() => onSelectDepartment(selectedDept.department_id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#077d73] px-2.5 py-1 text-[10.5px] font-bold text-white hover:brightness-110"
                    >
                      <span>Open in Directory</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : selectedDept ? (
              (() => {
                const total = selectedDept.total_beds;
                const avail = selectedDept.available_beds;
                const crit = selectedDept.critical_care_beds_available;
                const hasBeds = total !== null && total > 0 && avail !== null;
                const occ = hasBeds ? Math.max(0, total! - avail!) : null;
                const pct = hasBeds && occ !== null ? Math.round((occ / total!) * 100) : null;
                const stale = isCapacitySnapshotStale(selectedDept.expires_at);
                const deptRooms = (floorObj?.rooms ?? []).filter(
                  (r) => r.departmentCode?.toUpperCase() === selectedDept.department_code.toUpperCase()
                );
                return (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-[9px] uppercase text-[#7c99aa]">
                          {selectedDept.department_code} · {floorObj?.label ?? 'Floor'}
                        </p>
                        <p className="font-display text-xs font-bold text-[#eaf7fc]">
                          {formatDepartmentDisplayName(selectedDept.department_code, selectedDept.display_name)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {stale ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-[#ffd38f]">
                            <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                            STALE
                          </span>
                        ) : null}
                        <span className="rounded-full border border-[#00c99a]/40 bg-[#00c99a]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
                          {selectedDept.capacity_status ?? 'UNKNOWN'}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#c6dce8]">
                      <span>
                        {hasBeds
                          ? `Occ ${occ} · Avail ${avail} · Crit ${crit ?? '—'} · Total ${total} (${pct}%)`
                          : 'Capacity unavailable'}
                      </span>
                      <span>
                        {selectedDept.observed_at ? `Obs ${formatIstTime(selectedDept.observed_at)}` : '—'}
                      </span>
                    </div>
                    {deptRooms.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {deptRooms.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => handleSelectRoom(r.id, r.floorId, r.departmentCode)}
                            className="cursor-pointer rounded-md border border-[#1d546e] bg-[#041422] px-2 py-0.5 text-[9.5px] font-semibold text-[#c6dce8] hover:border-[#27e8f2] hover:text-white"
                          >
                            {r.shortLabel}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedDeptId(null)}
                        className="cursor-pointer text-[10.5px] font-semibold text-[#96b3c4] hover:text-white"
                      >
                        ← All floor zones
                      </button>
                      {onSelectDepartment ? (
                        <button
                          type="button"
                          onClick={() => onSelectDepartment(selectedDept.department_id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#077d73] px-2.5 py-1 text-[10.5px] font-bold text-white hover:brightness-110"
                        >
                          <span>Open in Directory</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })()
            ) : floorObj ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display text-xs font-bold text-[#27e8f2]">
                    {floorObj.label} — {floorObj.subtitle}
                  </p>
                  <span className="rounded-full bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[8.5px] font-bold text-[#ffd38f]">
                    ILLUSTRATIVE
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-[#d4e7f0]">{floorObj.summary}</p>
                {floorDepts.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {floorDepts.map((d) => {
                      const total = d.total_beds;
                      const avail = d.available_beds;
                      const hasBeds = total !== null && total > 0 && avail !== null;
                      const pct = hasBeds ? Math.round(((total! - avail!) / total!) * 100) : null;
                      const stale = isCapacitySnapshotStale(d.expires_at);
                      return (
                        <button
                          key={d.department_id}
                          type="button"
                          onClick={() => handleSelectDept(d.department_id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#1d546e] bg-[#092337] px-2.5 py-0.5 text-[10px] font-semibold text-[#eaf7fc] hover:border-[#27e8f2]"
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${capacityStatusDot(pct)}`} aria-hidden="true" />
                          <span>
                            {formatDepartmentDisplayName(d.department_code, d.display_name)}
                            {hasBeds ? ` (${avail}/${total})` : ''}
                          </span>
                          {stale ? <span className="font-mono text-[8px] text-[#ffd38f]">STALE</span> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-1">
                  {floorObj.rooms.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleSelectRoom(r.id, r.floorId, r.departmentCode)}
                      className="cursor-pointer rounded-md border border-[#17445b] bg-[#041422]/90 px-2 py-0.5 text-[9.5px] text-[#b9d2df] hover:border-[#27e8f2] hover:text-white"
                    >
                      {r.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full border border-[#ffb547]/45 bg-[#051828]/90 px-2.5 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f] backdrop-blur-sm">
            ILLUSTRATIVE 3D HOSPITAL MODEL — DEMONSTRATION VIEW
          </span>

          <div
            className="pointer-events-auto inline-flex rounded-full border border-[#17445b] bg-[#061a2b]/92 p-0.5 backdrop-blur-md"
            role="tablist"
            aria-label="3D hospital view mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'overview'}
              onClick={handleOverviewMode}
              className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-bold transition-colors ${
                mode === 'overview' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'floor'}
              onClick={() => {
                if (!selectedFloor) setSelectedFloor('ground');
                setSelectedDeptId(null);
                setSelectedRoomId(null);
                setMode('floor');
              }}
              className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-bold transition-colors ${
                mode === 'floor' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
              }`}
            >
              Floor View
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'detail'}
              onClick={() => {
                if (!selectedFloor) setSelectedFloor('ground');
                setMode('detail');
              }}
              className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-bold transition-colors ${
                mode === 'detail' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
              }`}
            >
              Detailed
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
