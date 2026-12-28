import { Activity, Ambulance, Clock, MapPin } from 'lucide-react';
import type { CrewActiveMission } from '../../services/crew.service';

interface CrewMissionKpiRibbonProps {
  mission: CrewActiveMission | null;
  vehicleCode: string | null;
  operationalStatus: string | null;
  onOpenMission: () => void;
  onOpenMap: () => void;
  onOpenCrew: () => void;
}

function formatEtaLabel(eta: CrewActiveMission['eta'] | undefined): { value: string; sub: string } {
  if (!eta || eta.minSeconds === null || eta.maxSeconds === null) {
    return { value: 'Unavailable', sub: eta?.source || 'No routing feed' };
  }
  const minM = Math.round(eta.minSeconds / 60);
  const maxM = Math.max(minM + 1, Math.round(eta.maxSeconds / 60));
  return {
    value: `${minM}–${maxM} min`,
    sub: eta.isSimulated ? 'Simulated estimate' : 'Crew / route update',
  };
}

export function CrewMissionKpiRibbon({
  mission,
  vehicleCode,
  operationalStatus,
  onOpenMission,
  onOpenMap,
  onOpenCrew,
}: CrewMissionKpiRibbonProps) {
  const eta = formatEtaLabel(mission?.eta);
  const pickupLabel = mission
    ? (
        mission.pickup.locationLabel ??
        mission.pickup.landmarkDescription ??
        mission.zoneName ??
        'Location pending'
      ).replace(/\s*\[DEMO\]/gi, '')
    : 'No active incident';

  const statusTone =
    operationalStatus === 'AVAILABLE'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : operationalStatus === 'SUSPENDED' || operationalStatus === 'OUT_OF_SERVICE'
        ? 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]'
        : 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';

  return (
    <section
      aria-label="Active mission summary"
      className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* 1. Mission Status */}
      <button
        type="button"
        onClick={onOpenMission}
        className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#17445b] bg-[#0d2232]/90 px-4 py-3 text-left transition-colors hover:border-[#38bfc4]/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#00c99a]/40 bg-[#00c99a]/15 text-[#7ef2d4]">
            <Activity className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[10.5px] font-medium text-[#91a7b6]">Mission Status</p>
            <p className="truncate font-display text-sm font-extrabold text-[#e5edf3]">
              {mission ? mission.canonicalStage.replaceAll('_', ' ') : 'Standby'}
            </p>
            {mission ? (
              <p className="font-mono text-[10px] text-[#38bfc4]">{mission.missionCode}</p>
            ) : null}
          </div>
        </div>
        <svg viewBox="0 0 54 24" className="h-6 w-12 shrink-0" aria-hidden="true">
          <path
            d="M0 12h12l4-8 6 16 5-11 4 3h23"
            fill="none"
            stroke={mission?.isActive ? '#38e8b0' : '#4a6b80'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* 2. Location */}
      <button
        type="button"
        onClick={onOpenMap}
        className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#17445b] bg-[#0d2232]/90 px-4 py-3 text-left transition-colors hover:border-[#38bfc4]/60"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#38bdf8]/40 bg-[#38bdf8]/15 text-[#7dd3fc]">
          <MapPin className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium text-[#91a7b6]">Location</p>
          <p className="truncate font-display text-sm font-extrabold text-[#e5edf3]">
            {pickupLabel}
          </p>
          <p className="truncate text-[10px] text-[#91a7b6]">
            {mission?.zoneName ? mission.zoneName.replace(/\s*\[DEMO\]/gi, '') : 'Awaiting dispatch'}
          </p>
        </div>
      </button>

      {/* 3. ETA */}
      <button
        type="button"
        onClick={onOpenMap}
        className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#17445b] bg-[#0d2232]/90 px-4 py-3 text-left transition-colors hover:border-[#38bfc4]/60"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#38bfc4]/40 bg-[#38bfc4]/15 text-[#67e8f9]">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium text-[#91a7b6]">ETA</p>
          <p className="truncate font-mono text-sm font-extrabold text-[#e5edf3] tabular-nums">
            {eta.value}
          </p>
          <p className="truncate text-[10px] text-[#91a7b6]">{eta.sub}</p>
        </div>
      </button>

      {/* 4. Ambulance */}
      <button
        type="button"
        onClick={onOpenCrew}
        className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#17445b] bg-[#0d2232]/90 px-4 py-3 text-left transition-colors hover:border-[#38bfc4]/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#27e8f2]/35 bg-[#153247] text-[#38bfc4]">
            <Ambulance className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[10.5px] font-medium text-[#91a7b6]">Ambulance</p>
            <p className="truncate font-mono text-sm font-extrabold text-[#e5edf3]">
              {vehicleCode ?? 'Unassigned'}
            </p>
          </div>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${statusTone}`}>
          {operationalStatus ? operationalStatus.replaceAll('_', ' ') : 'UNKNOWN'}
        </span>
      </button>
    </section>
  );
}
