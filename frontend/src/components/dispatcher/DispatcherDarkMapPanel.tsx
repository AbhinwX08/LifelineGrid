import { useMemo, useState } from 'react';
import {
  Building2,
  List,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import type {
  CommandCentreMapData,
  MapAmbulance,
  MapHospital,
  MapMission,
} from '../../services/command-centre.service';

interface DispatcherDarkMapPanelProps {
  mapData: CommandCentreMapData;
  selectedMission: MapMission | null;
  onSelectMission: (mission: MapMission) => void;
}

const SVG_W = 780;
const SVG_H = 420;
const PAD = 48;

type SelectedPin =
  | { kind: 'mission'; item: MapMission }
  | { kind: 'ambulance'; item: MapAmbulance }
  | { kind: 'hospital'; item: MapHospital };

export function DispatcherDarkMapPanel({
  mapData,
  selectedMission,
  onSelectMission,
}: DispatcherDarkMapPanelProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [showAmb, setShowAmb] = useState(true);
  const [showHosp, setShowHosp] = useState(true);
  const [showMis, setShowMis] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pinDetail, setPinDetail] = useState<SelectedPin | null>(null);

  // Focus on Tricity cluster (30.5–30.9 lat, 76.6–77.0 lng) when coordinates exist
  const tricityBounds = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    for (const a of mapData.ambulances) {
      if (a.latitude !== null && a.longitude !== null && a.latitude > 30) {
        pts.push({ lat: a.latitude, lng: a.longitude });
      }
    }
    for (const h of mapData.hospitals) {
      if (h.latitude !== null && h.longitude !== null && h.latitude > 30) {
        pts.push({ lat: h.latitude, lng: h.longitude });
      }
    }
    for (const m of mapData.missions) {
      if (m.latitude !== null && m.longitude !== null && m.latitude > 30) {
        pts.push({ lat: m.latitude, lng: m.longitude });
      }
    }
    if (pts.length === 0) {
      return { minLat: 30.6, maxLat: 30.82, minLng: 76.65, maxLng: 76.92 };
    }
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    return {
      minLat: Math.min(...lats) - 0.02,
      maxLat: Math.max(...lats) + 0.02,
      minLng: Math.min(...lngs) - 0.025,
      maxLng: Math.max(...lngs) + 0.025,
    };
  }, [mapData]);

  const project = (lat: number | null, lng: number | null) => {
    if (lat === null || lng === null || lat < 30) return null;
    const xRatio = (lng - tricityBounds.minLng) / Math.max(0.001, tricityBounds.maxLng - tricityBounds.minLng);
    const yRatio = 1 - (lat - tricityBounds.minLat) / Math.max(0.001, tricityBounds.maxLat - tricityBounds.minLat);
    return {
      x: PAD + Math.min(1, Math.max(0, xRatio)) * (SVG_W - PAD * 2),
      y: PAD + Math.min(1, Math.max(0, yRatio)) * (SVG_H - PAD * 2),
    };
  };

  const plottedMissions = useMemo(
    () => (showMis ? mapData.missions.map((m) => ({ m, p: project(m.latitude, m.longitude) })).filter((x) => x.p !== null) : []),
    [mapData.missions, showMis, tricityBounds]
  );
  const plottedAmbulances = useMemo(
    () => (showAmb ? mapData.ambulances.map((a) => ({ a, p: project(a.latitude, a.longitude) })).filter((x) => x.p !== null) : []),
    [mapData.ambulances, showAmb, tricityBounds]
  );
  const plottedHospitals = useMemo(
    () => (showHosp ? mapData.hospitals.map((h) => ({ h, p: project(h.latitude, h.longitude) })).filter((x) => x.p !== null) : []),
    [mapData.hospitals, showHosp, tricityBounds]
  );

  return (
    <section className="lg-dispatch-panel-elevated relative flex min-w-0 flex-col overflow-hidden">
      {/* Top Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#041724]/90 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2.5 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            SIMULATED LOCATION
          </span>
          <span className="hidden font-mono text-[10px] text-[#96b3c4] sm:inline">
            Tricity Schematic Backdrop • DB Markers
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMis((v) => !v)}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              showMis ? 'border-[#ff4d61]/60 bg-[#ff4d61]/18 text-[#ff9aa6]' : 'border-[#17445b] text-[#96b3c4]'
            }`}
          >
            Incidents ({plottedMissions.length})
          </button>
          <button
            type="button"
            onClick={() => setShowAmb((v) => !v)}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              showAmb ? 'border-[#27e8f2]/60 bg-[#00d5e8]/18 text-[#27e8f2]' : 'border-[#17445b] text-[#96b3c4]'
            }`}
          >
            Fleet ({plottedAmbulances.length})
          </button>
          <button
            type="button"
            onClick={() => setShowHosp((v) => !v)}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              showHosp ? 'border-[#00c99a]/60 bg-[#00bfa6]/18 text-[#7ef2d4]' : 'border-[#17445b] text-[#96b3c4]'
            }`}
          >
            Hospitals ({plottedHospitals.length})
          </button>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'map' ? 'list' : 'map'))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#17445b] bg-[#092337] px-2.5 py-0.5 text-[10px] font-semibold text-[#eaf7fc] hover:border-[#27e8f2]/60"
          >
            {viewMode === 'map' ? <List className="h-3 w-3" aria-hidden="true" /> : <MapIcon className="h-3 w-3" aria-hidden="true" />}
            <span>{viewMode === 'map' ? 'List View' : 'Map View'}</span>
          </button>
        </div>
      </div>

      {/* Main Map Area */}
      {viewMode === 'map' ? (
        <div className="relative h-[400px] w-full overflow-hidden bg-[#03111d] lg:h-[455px]">
          <img
            src="/assets/dispatcher/dark-city-map.jpg"
            alt="Stylized dark Tricity command grid backdrop"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-85"
          />
          {/* Subtle atmospheric vignette for high pin contrast */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(0,213,232,0.06)_0%,rgba(3,17,29,0.58)_88%)]"
          />

          <svg
            role="group"
            aria-label="Interactive Tricity operations map displaying simulated database markers"
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="relative z-10 h-full w-full"
          >
            <g transform={`translate(${SVG_W / 2}, ${SVG_H / 2}) scale(${zoom}) translate(${-SVG_W / 2}, ${-SVG_H / 2})`}>
              {/* Hospital Markers */}
              {plottedHospitals.map(({ h, p }) => {
                const pt = p!;
                const verified = h.trustnetState === 'VERIFIED_CURRENT';
                return (
                  <g
                    key={h.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Hospital ${h.name}`}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    className="cursor-pointer focus:outline-none"
                    onClick={() => setPinDetail({ kind: 'hospital', item: h })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setPinDetail({ kind: 'hospital', item: h });
                    }}
                  >
                    <circle r="13" fill="rgba(0,191,166,0.22)" stroke={verified ? '#00c99a' : '#ffb547'} strokeWidth="1.5" />
                    <text textAnchor="middle" dominantBaseline="central" fill="#eaf7fc" fontSize="10" fontWeight="bold">
                      H
                    </text>
                  </g>
                );
              })}

              {/* Ambulance Markers */}
              {plottedAmbulances.map(({ a, p }) => {
                const pt = p!;
                const fill =
                  a.operationalStatus === 'SUSPENDED' || a.operationalStatus === 'OUT_OF_SERVICE'
                    ? '#ff4d61'
                    : a.isVerifiedReady
                      ? '#00c99a'
                      : '#35bceb';
                return (
                  <g
                    key={a.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Ambulance ${a.vehicleCode} ${a.operationalStatus}`}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    className="cursor-pointer focus:outline-none"
                    onClick={() => setPinDetail({ kind: 'ambulance', item: a })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setPinDetail({ kind: 'ambulance', item: a });
                    }}
                  >
                    <rect x="-8" y="-8" width="16" height="16" rx="4" fill="#061a2b" stroke={fill} strokeWidth="2" />
                    <circle r="3" fill={fill} />
                  </g>
                );
              })}

              {/* Active Mission Markers */}
              {plottedMissions.map(({ m, p }) => {
                const pt = p!;
                const isSelected = selectedMission?.id === m.id;
                const color = m.hasActiveEscalation ? '#ff4d61' : '#ffb547';
                return (
                  <g
                    key={m.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Mission ${m.missionCode}`}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    className="cursor-pointer focus:outline-none"
                    onClick={() => {
                      onSelectMission(m);
                      setPinDetail({ kind: 'mission', item: m });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        onSelectMission(m);
                        setPinDetail({ kind: 'mission', item: m });
                      }
                    }}
                  >
                    {isSelected ? (
                      <>
                        <circle r="34" fill="rgba(255,77,97,0.16)" stroke="#ff4d61" strokeWidth="1.2" />
                        <circle r="20" fill="rgba(255,77,97,0.28)" stroke="#ff4d61" strokeWidth="1.5" />
                      </>
                    ) : null}
                    <circle r={isSelected ? 9 : 6.5} fill={color} stroke="#ffffff" strokeWidth="1.8" />
                  </g>
                );
              })}

              {/* Render selected mission callout label cleanly ABOVE all markers */}
              {plottedMissions.map(({ m, p }) => {
                if (selectedMission?.id !== m.id) return null;
                const pt = p!;
                const labelX = pt.x > SVG_W - 175 ? pt.x - 160 : pt.x + 14;
                const labelY = Math.max(12, pt.y - 54);
                return (
                  <g
                    key={`label-${m.id}`}
                    transform={`translate(${labelX}, ${labelY})`}
                    className="pointer-events-none"
                  >
                    <rect width="146" height="34" rx="8" fill="rgba(6,26,43,0.96)" stroke="#27e8f2" strokeWidth="1.2" />
                    <text x="10" y="14" fill="#eaf7fc" fontSize="10" fontWeight="bold" fontFamily="IBM Plex Mono, monospace">
                      {m.missionCode}
                    </text>
                    <text x="10" y="26" fill="#a9c2d0" fontSize="8.5">
                      {m.canonicalStage.replaceAll('_', ' ').slice(0, 24)}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Zoom Controls */}
          <div className="absolute right-3 bottom-3 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              aria-label="Zoom in map"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Zoom out map"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Reset map zoom"
              onClick={() => setZoom(1)}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Floating Selected Marker Detail Card */}
          {pinDetail ? (
            <div className="absolute bottom-3 left-3 z-20 w-[260px] max-w-[calc(100%-60px)] rounded-xl border border-[#27e8f2]/55 bg-[#061a2b]/95 p-3 shadow-2xl backdrop-blur-md">
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-xs font-bold text-[#27e8f2]">
                  {pinDetail.kind === 'mission'
                    ? pinDetail.item.missionCode
                    : pinDetail.kind === 'ambulance'
                      ? pinDetail.item.vehicleCode
                      : pinDetail.item.facilityCode}
                </p>
                <button
                  type="button"
                  aria-label="Close marker details"
                  onClick={() => setPinDetail(null)}
                  className="cursor-pointer text-[#96b3c4] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {pinDetail.kind === 'mission' ? (
                <div className="mt-1 space-y-0.5 text-[11px] text-[#a9c2d0]">
                  <p className="font-semibold text-[#eaf7fc]">{pinDetail.item.canonicalStage.replaceAll('_', ' ')}</p>
                  <p className="truncate">{pinDetail.item.locationLabel}</p>
                  <p className="font-mono text-[10px] text-[#ffd38f]">
                    {pinDetail.item.etaMaxSeconds != null
                      ? `~${Math.max(1, Math.round(pinDetail.item.etaMaxSeconds / 60))}m ${pinDetail.item.isSimulatedEta ? 'SIMULATED ETA' : 'ETA'}`
                      : 'ETA unavailable'}
                  </p>
                </div>
              ) : pinDetail.kind === 'ambulance' ? (
                <div className="mt-1 space-y-0.5 text-[11px] text-[#a9c2d0]">
                  <p className="font-semibold text-[#eaf7fc]">{pinDetail.item.operationalStatus}</p>
                  <p>TRUSTNET: {pinDetail.item.trustnetState}</p>
                  <p className="truncate">{pinDetail.item.operatorName}</p>
                </div>
              ) : (
                <div className="mt-1 space-y-0.5 text-[11px] text-[#a9c2d0]">
                  <p className="font-semibold text-[#eaf7fc]">{pinDetail.item.name.replace(/\s*\[DEMO\]/i, '')}</p>
                  <p>TRUSTNET: {pinDetail.item.trustnetState}</p>
                  <p>Capacity: {pinDetail.item.capacityConfirmationState}</p>
                </div>
              )}
            </div>
          ) : null}

          {/* Map Legend */}
          <div className="absolute top-3 left-3 z-20 flex flex-wrap gap-2 rounded-lg border border-[#17445b] bg-[#041724]/85 px-2.5 py-1 text-[10px] text-[#a9c2d0]">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#ff4d61]" /> Escalated</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#ffb547]" /> Mission</span>
            <span className="inline-flex items-center gap-1"><Truck className="h-2.5 w-2.5 text-[#00c99a]" /> Fleet</span>
            <span className="inline-flex items-center gap-1"><Building2 className="h-2.5 w-2.5 text-[#00c99a]" /> Hospital</span>
          </div>
        </div>
      ) : (
        <div className="h-[400px] overflow-y-auto bg-[#041724] p-3 lg:h-[455px]">
          <table className="w-full text-left text-xs text-[#eaf7fc]">
            <thead>
              <tr className="border-b border-[#17445b] font-mono text-[10px] text-[#96b3c4] uppercase">
                <th className="py-2 pr-3">Mission</th>
                <th className="py-2 pr-3">Stage</th>
                <th className="py-2 pr-3">Unit</th>
                <th className="py-2">Location (Simulated)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17445b]/60">
              {mapData.missions.map((m) => (
                <tr
                  key={m.id}
                  onClick={() => onSelectMission(m)}
                  className="cursor-pointer hover:bg-[#0d2b40]"
                >
                  <td className="py-2 pr-3 font-mono font-bold text-[#27e8f2]">{m.missionCode}</td>
                  <td className="py-2 pr-3 text-[#a9c2d0]">{m.canonicalStage.replaceAll('_', ' ')}</td>
                  <td className="py-2 pr-3 font-mono">{m.assignedAmbulanceCode ?? '—'}</td>
                  <td className="py-2 text-[#a9c2d0]">{m.locationLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
