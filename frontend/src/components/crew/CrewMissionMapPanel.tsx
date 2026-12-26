import { useState } from 'react';
import { Building2, List, Map, MapPin, Minus, Navigation2, Plus, RotateCcw } from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';

interface CrewMissionMapPanelProps {
  mission: CrewActiveMission | null;
  vehicle: CrewWorkspacePayload['vehicle'];
  compact?: boolean;
}

export function CrewMissionMapPanel({
  mission,
  vehicle,
  compact = true,
}: CrewMissionMapPanelProps) {
  const [viewMode, setViewMode] = useState<'2d' | 'list'>('2d');
  const [zoom, setZoom] = useState(1);

  const hasPickupCoords =
    mission?.pickup.latitude != null && mission?.pickup.longitude != null;
  const hasDestCoords =
    mission?.destination?.latitude != null && mission?.destination?.longitude != null;
  const hasAmbCoords = vehicle?.latitude != null && vehicle?.longitude != null;

  const isSimulated = vehicle?.isSimulatedLocation !== false || mission?.eta.isSimulated !== false;

  return (
    <section className="lg-crew-panel relative flex min-w-0 flex-col overflow-hidden">
      {/* Top map toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Navigation2 className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
            Mission Route &amp; Map
          </h2>
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            {isSimulated ? 'SIMULATED' : 'LIVE GPS'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Only 2D and List View exist genuinely (no fake 3D toggle) */}
          <div className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5" role="tablist" aria-label="Map view mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '2d'}
              onClick={() => setViewMode('2d')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-bold ${
                viewMode === '2d'
                  ? 'bg-[#077d73] text-white'
                  : 'text-[#a9c2d0] hover:text-[#eaf7fc]'
              }`}
            >
              <Map className="h-3 w-3" aria-hidden="true" />
              <span>2D</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-bold ${
                viewMode === 'list'
                  ? 'bg-[#077d73] text-white'
                  : 'text-[#a9c2d0] hover:text-[#eaf7fc]'
              }`}
            >
              <List className="h-3 w-3" aria-hidden="true" />
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'list' ? (
        <div className="flex-1 space-y-3 p-4 text-xs">
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
            <p className="font-mono text-[10px] uppercase text-[#27e8f2]">Ambulance Unit</p>
            <p className="mt-1 font-bold text-[#eaf7fc]">{vehicle?.vehicleCode ?? 'Unassigned'}</p>
            <p className="font-mono text-[11px] text-[#a9c2d0]">
              {hasAmbCoords
                ? `${vehicle!.latitude!.toFixed(4)}, ${vehicle!.longitude!.toFixed(4)} (${vehicle!.locationSource})`
                : 'Coordinates unavailable'}
            </p>
          </div>

          <div className="rounded-xl border border-[#ff4d61]/35 bg-[#2a161c]/70 p-3">
            <p className="font-mono text-[10px] uppercase text-[#ff9aa6]">Pickup Location</p>
            <p className="mt-1 font-bold text-[#eaf7fc]">
              {mission?.pickup.locationLabel
                ? mission.pickup.locationLabel.replace(/\s*\[DEMO\]/gi, '')
                : 'No active pickup location'}
            </p>
            <p className="font-mono text-[11px] text-[#f3cdd2]">
              {hasPickupCoords
                ? `${mission!.pickup.latitude!.toFixed(4)}, ${mission!.pickup.longitude!.toFixed(4)} · ${mission!.pickup.locationConfidence ?? 'UNVERIFIED'}`
                : 'Landmark only — no coordinates'}
            </p>
          </div>

          <div className="rounded-xl border border-[#00c99a]/35 bg-[#092826]/70 p-3">
            <p className="font-mono text-[10px] uppercase text-[#7ef2d4]">Destination Hospital</p>
            <p className="mt-1 font-bold text-[#eaf7fc]">
              {mission?.destination
                ? mission.destination.name.replace(/\s*\[DEMO\]/gi, '')
                : 'Awaiting hospital acceptance'}
            </p>
            <p className="font-mono text-[11px] text-[#a9d9ce]">
              {hasDestCoords
                ? `${mission!.destination!.latitude!.toFixed(4)}, ${mission!.destination!.longitude!.toFixed(4)}`
                : mission?.destination?.addressLine ?? '—'}
            </p>
          </div>

          <p className="rounded-lg border border-dashed border-[#ffb547]/40 bg-[#2a2114]/50 p-2.5 text-[11px] text-[#fde68a]">
            Road-network routing, live traffic, and road closures are not configured.
            ETAs shown are straight-line simulated estimates or manual crew updates.
          </p>
        </div>
      ) : (
        <div
          className={`relative flex-1 overflow-hidden ${compact ? 'min-h-[310px]' : 'min-h-[460px]'}`}
        >
          {/* Photorealistic dark-city command map backdrop */}
          <div
            className="h-full w-full transition-transform duration-200"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          >
            <img
              src="/assets/dispatcher/dark-city-map.jpg"
              alt="Simulated dark city operations map backdrop"
              className="h-full w-full object-cover object-center opacity-80"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#03111d]/80 via-[#041827]/20 to-[#03111d]/55"
            />

            {/* Schematic route connector overlay (explicitly non-road-routing) */}
            <svg
              viewBox="0 0 400 260"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <path
                d="M115 190 L165 110 L275 125"
                fill="none"
                stroke="#27e8f2"
                strokeWidth="3"
                strokeDasharray="8 6"
                strokeLinecap="round"
              />
            </svg>

            {/* Plotted pins (schematic positions anchored cleanly over dark map backdrop) */}
            <div className="pointer-events-none absolute top-[66%] left-[20%] -translate-x-1/2 -translate-y-1/2">
              <div className="flex items-center gap-1.5 rounded-lg border border-[#27e8f2]/70 bg-[#051828]/90 px-2 py-1 text-[10px] font-bold text-[#eaf7fc] shadow-lg">
                <span className="h-2 w-2 rounded-full bg-[#27e8f2]" />
                <span className="font-mono">{vehicle?.vehicleCode ?? 'UNIT'}</span>
              </div>
            </div>

            {mission ? (
              <div className="pointer-events-none absolute top-[34%] left-[42%] -translate-x-1/2 -translate-y-1/2">
                <div className="flex flex-col items-center">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#c81e36] text-white shadow-[0_0_20px_rgba(255,77,97,0.85)]">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="mt-1 max-w-[140px] truncate rounded bg-[#051828]/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#fecdd3]">
                    {mission.missionCode}
                  </span>
                </div>
              </div>
            ) : null}

            {mission?.destination ? (
              <div className="pointer-events-none absolute top-[44%] right-[4%] max-w-[165px]">
                <div className="rounded-xl border border-[#00c99a]/60 bg-[#061c2a]/92 p-2 shadow-xl backdrop-blur-sm">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
                    <span className="truncate text-[10px] font-bold text-[#eaf7fc]">
                      {mission.destination.name.replace(/\s*\[DEMO\]/gi, '')}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[9px] text-[#7ef2d4]">
                    {mission.destination.referralStatus ?? 'DESTINATION'}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          {/* Zoom Controls */}
          <div className="absolute top-3 right-3 z-10 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(1))))}
              aria-label="Zoom in map"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))}
              aria-label="Zoom out map"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label="Reset map zoom"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          {/* Honest provenance strip at bottom of map */}
          <div className="absolute inset-x-3 bottom-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b]/80 bg-[#051828]/90 px-2.5 py-1.5 text-[10px] text-[#c6dce8] backdrop-blur-sm">
            <span>
              Illustrative 2D backdrop · Turn-by-turn road routing &amp; traffic unavailable
            </span>
            <span className="font-mono text-[9px] text-[#ffd38f]">
              {hasAmbCoords && vehicle?.locationSource ? vehicle.locationSource : 'SIMULATED FALLBACK'}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
