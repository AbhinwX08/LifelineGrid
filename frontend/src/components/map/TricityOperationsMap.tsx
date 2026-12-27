import {
  Activity,
  Building2,
  List,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CommandCentreMapData,
  MapAmbulance,
  MapHospital,
  MapMission,
} from '../../services/command-centre.service';
import { StatusBadge } from '../ui/StatusBadge';

type SelectedEntity =
  | { kind: 'ambulance'; item: MapAmbulance }
  | { kind: 'hospital'; item: MapHospital }
  | { kind: 'mission'; item: MapMission };

interface TricityOperationsMapProps {
  data: CommandCentreMapData;
  selectedZoneCode: string;
  onZoneChange: (zoneCode: string) => void;
  onInspectMission?: (missionCode: string) => void;
}

const SVG_W = 820;
const SVG_H = 440;
const PAD = 48;

function formatEta(m: MapMission): string {
  if (m.etaMinSeconds === null || m.etaMaxSeconds === null) {
    return 'ETA unavailable';
  }
  const minM = Math.round(m.etaMinSeconds / 60);
  const maxM = Math.max(minM + 1, Math.round(m.etaMaxSeconds / 60));
  return `${minM}–${maxM} min (${m.isSimulatedEta ? 'SIMULATED ETA' : m.etaSource ?? 'REPORTED'})`;
}

function ambColor(a: MapAmbulance): string {
  if (a.operationalStatus === 'SUSPENDED' || a.operationalStatus === 'OUT_OF_SERVICE') return '#E04F3E';
  if (a.isVerifiedReady) return '#0F9D8A';
  if (a.trustnetState === 'STALE' || a.trustnetState === 'UNKNOWN') return '#D97706';
  return '#3B82F6';
}

export function TricityOperationsMap({
  data,
  selectedZoneCode,
  onZoneChange,
  onInspectMission,
}: TricityOperationsMapProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [showAmbulances, setShowAmbulances] = useState(true);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showMissions, setShowMissions] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [regionFocus, setRegionFocus] = useState<'tricity' | 'all'>('tricity');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const [mapLibreError, setMapLibreError] = useState<string | null>(null);
  const mapStyleUrl =
    (import.meta.env.VITE_MAP_STYLE_URL as string | undefined) ||
    'https://tiles.openfreemap.org/styles/liberty';

  const filteredAmbulances = useMemo(() => {
    if (!showAmbulances) return [];
    return data.ambulances.filter((a) => {
      if (selectedZoneCode && a.zoneCode !== selectedZoneCode) return false;
      if (statusFilter === 'VERIFIED_READY') return a.isVerifiedReady;
      if (statusFilter === 'STALE_OR_UNKNOWN')
        return a.trustnetState === 'STALE' || a.trustnetState === 'UNKNOWN';
      if (statusFilter === 'SUSPENDED_OOS')
        return a.operationalStatus === 'SUSPENDED' || a.operationalStatus === 'OUT_OF_SERVICE';
      return true;
    });
  }, [data.ambulances, showAmbulances, selectedZoneCode, statusFilter]);

  const filteredHospitals = useMemo(() => {
    if (!showHospitals) return [];
    return data.hospitals.filter((h) => !selectedZoneCode || h.zoneCode === `H-${selectedZoneCode}` || h.zoneCode === selectedZoneCode);
  }, [data.hospitals, showHospitals, selectedZoneCode]);

  const filteredMissions = useMemo(() => {
    if (!showMissions) return [];
    return data.missions.filter((m) => {
      if (selectedZoneCode && m.zoneCode !== selectedZoneCode) return false;
      if (statusFilter === 'ESCALATED') return m.hasActiveEscalation;
      return true;
    });
  }, [data.missions, showMissions, selectedZoneCode, statusFilter]);

  // Optional MapLibre GL JS bootstrap ONLY when an external style URL is explicitly configured
  useEffect(() => {
    if (!mapStyleUrl || viewMode !== 'map' || !mapContainerRef.current) return;
    let active = true;
    let mapInstance: { remove: () => void } | null = null;

    import('maplibre-gl')
      .then((mod) => {
        if (!active || !mapContainerRef.current) return;
        const maplibregl = mod;
        const centerLat = (data.bounds.minLat + data.bounds.maxLat) / 2;
        const centerLng = (data.bounds.minLng + data.bounds.maxLng) / 2;
        mapInstance = new maplibregl.Map({
          container: mapContainerRef.current,
          style: mapStyleUrl,
          center: [centerLng, centerLat],
          zoom: 11.2,
        });
      })
      .catch((err) => {
        if (active) {
          setMapLibreError(err instanceof Error ? err.message : 'Unable to initialize MapLibre tiles.');
        }
      });

    return () => {
      active = false;
      mapInstance?.remove();
    };
  }, [mapStyleUrl, viewMode, data.bounds.minLat, data.bounds.maxLat, data.bounds.minLng, data.bounds.maxLng]);

  const project = useMemo(() => {
    const rawPts = [
      ...filteredAmbulances.map((a) => ({ lat: a.latitude, lng: a.longitude })),
      ...filteredHospitals.map((h) => ({ lat: h.latitude, lng: h.longitude })),
      ...filteredMissions.map((m) => ({ lat: m.latitude, lng: m.longitude })),
    ].filter((p): p is { lat: number; lng: number } => typeof p.lat === 'number' && typeof p.lng === 'number');

    const tricityPts = rawPts.filter(
      (p) => p.lat >= 30.55 && p.lat <= 30.92 && p.lng >= 76.55 && p.lng <= 77.02
    );
    const activePts =
      !selectedZoneCode && regionFocus === 'tricity' && tricityPts.length > 0 ? tricityPts : rawPts;

    const minLat = activePts.length ? Math.min(...activePts.map((p) => p.lat)) : 30.65;
    const maxLat = activePts.length ? Math.max(...activePts.map((p) => p.lat)) : 30.78;
    const minLng = activePts.length ? Math.min(...activePts.map((p) => p.lng)) : 76.68;
    const maxLng = activePts.length ? Math.max(...activePts.map((p) => p.lng)) : 76.88;
    const latSpan = Math.max(0.02, maxLat - minLat);
    const lngSpan = Math.max(0.02, maxLng - minLng);

    return (lat: number, lng: number) => {
      const x = PAD + ((lng - minLng) / lngSpan) * (SVG_W - PAD * 2);
      const y = SVG_H - PAD - ((lat - minLat) / latSpan) * (SVG_H - PAD * 2);
      return { x, y };
    };
  }, [filteredAmbulances, filteredHospitals, filteredMissions, regionFocus, selectedZoneCode]);

  function resetViewport() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  return (
    <section
      aria-labelledby="tricity-map-heading"
      className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="tricity-map-heading" className="text-base font-bold text-[var(--color-navy)]">
              Tricity Interactive Operations Map
            </h2>
            <StatusBadge tone="warning" label="SIMULATED LOCATION" />
            <StatusBadge tone="neutral" label="2D Operational View" />
          </div>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            {data.mapProvider.tilesNotice} 3D WebGL city mode is intentionally deferred until verified
            building/terrain tiles are available so operational accuracy stays clear.
          </p>
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="View mode toggle">
          <button
            type="button"
            onClick={() => setViewMode('map')}
            aria-pressed={viewMode === 'map'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'map'
                ? 'border-[var(--color-navy)] bg-[var(--color-navy)] text-white'
                : 'border-[var(--color-border)] bg-white text-[var(--color-navy)] hover:bg-[var(--color-offwhite)]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'list'
                ? 'border-[var(--color-navy)] bg-[var(--color-navy)] text-white'
                : 'border-[var(--color-border)] bg-white text-[var(--color-navy)] hover:bg-[var(--color-offwhite)]'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            List View
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-navy)]">
          <span className="sr-only">Filter by district zone</span>
          <select
            aria-label="Filter by district zone"
            value={selectedZoneCode}
            onChange={(e) => onZoneChange(e.target.value)}
            className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
          >
            <option value="">All Zones ({data.zones.length})</option>
            {data.zones.map((z) => (
              <option key={z.zoneId} value={z.zoneCode}>
                {z.zoneName} ({z.guardSeverity})
              </option>
            ))}
          </select>
        </label>

        <select
          aria-label="Filter by operational state"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
        >
          <option value="ALL">All Operational States</option>
          <option value="VERIFIED_READY">Verified Ready Ambulances</option>
          <option value="STALE_OR_UNKNOWN">Stale / Unknown Evidence</option>
          <option value="SUSPENDED_OOS">Suspended / Out of Service</option>
          <option value="ESCALATED">Escalated Missions Only</option>
        </select>

        <select
          aria-label="Map region focus"
          value={regionFocus}
          onChange={(e) => setRegionFocus(e.target.value as 'tricity' | 'all')}
          className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
        >
          <option value="tricity">Focus: Tricity Cluster</option>
          <option value="all">Focus: All Regions</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-1 text-xs">
          <input
            type="checkbox"
            checked={showAmbulances}
            onChange={(e) => setShowAmbulances(e.target.checked)}
          />
          <Truck className="h-3.5 w-3.5 text-[var(--color-teal)]" aria-hidden="true" />
          Ambulances ({filteredAmbulances.length})
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-1 text-xs">
          <input
            type="checkbox"
            checked={showHospitals}
            onChange={(e) => setShowHospitals(e.target.checked)}
          />
          <Building2 className="h-3.5 w-3.5 text-[var(--color-navy)]" aria-hidden="true" />
          Hospitals ({filteredHospitals.length})
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-1 text-xs">
          <input
            type="checkbox"
            checked={showMissions}
            onChange={(e) => setShowMissions(e.target.checked)}
          />
          <Activity className="h-3.5 w-3.5 text-[var(--color-coral)]" aria-hidden="true" />
          Missions ({filteredMissions.length})
        </label>
      </div>

      {/* Main Content */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className={selected ? 'lg:col-span-2' : 'lg:col-span-3'}>
          {viewMode === 'map' ? (
            <div className="relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border-dark)] bg-[#0F1B2D]">
              {/* Viewport Controls */}
              <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Zoom in map"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="cursor-pointer rounded bg-white/90 p-1.5 text-[var(--color-navy)] shadow hover:bg-white"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Zoom out map"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  className="cursor-pointer rounded bg-white/90 p-1.5 text-[var(--color-navy)] shadow hover:bg-white"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Reset map view"
                  onClick={resetViewport}
                  className="cursor-pointer rounded bg-white/90 p-1.5 text-[var(--color-navy)] shadow hover:bg-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Optional MapLibre tile backdrop when configured */}
              {mapStyleUrl && !mapLibreError ? (
                <div ref={mapContainerRef} className="h-[420px] w-full" />
              ) : (
                <svg
                  role="group"
                  aria-label="Interactive Tricity synthetic coordinate map displaying ambulances, hospitals, and active missions"
                  viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                  className="h-[360px] w-full select-none sm:h-[420px]"
                >
                  <defs>
                    <pattern id="lg-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
                    </pattern>
                  </defs>
                  <rect width={SVG_W} height={SVG_H} fill="#0F1B2D" />
                  <rect width={SVG_W} height={SVG_H} fill="url(#lg-grid)" />

                  <g
                    transform={`translate(${SVG_W / 2 + pan.x}, ${SVG_H / 2 + pan.y}) scale(${zoom}) translate(${-SVG_W / 2}, ${-SVG_H / 2})`}
                  >
                    {/* Faint District Anchor Labels */}
                    <text x="260" y="135" fill="rgba(226,232,240,0.35)" fontSize="13" fontFamily="monospace">
                      CHANDIGARH [DEMO]
                    </text>
                    <text x="585" y="210" fill="rgba(226,232,240,0.35)" fontSize="13" fontFamily="monospace">
                      PANCHKULA [DEMO]
                    </text>
                    <text x="115" y="285" fill="rgba(226,232,240,0.35)" fontSize="13" fontFamily="monospace">
                      MOHALI [DEMO]
                    </text>

                    {/* Hospitals (Squares) */}
                    {filteredHospitals
                      .filter((h) => h.latitude !== null && h.longitude !== null)
                      .filter((h) => selectedZoneCode || regionFocus === 'all' || (h.latitude! >= 30.55 && h.latitude! <= 30.92 && h.longitude! >= 76.55 && h.longitude! <= 77.02))
                      .map((h) => {
                        const pt = project(h.latitude!, h.longitude!);
                        const active = selected?.kind === 'hospital' && selected.item.id === h.id;
                        return (
                          <g
                            key={`h-${h.id}`}
                            transform={`translate(${pt.x}, ${pt.y})`}
                            className="cursor-pointer"
                            onClick={() => setSelected({ kind: 'hospital', item: h })}
                            role="button"
                            tabIndex={0}
                            aria-label={`Hospital ${h.name}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelected({ kind: 'hospital', item: h });
                              }
                            }}
                          >
                            <rect
                              x={active ? -10 : -7}
                              y={active ? -10 : -7}
                              width={active ? 20 : 14}
                              height={active ? 20 : 14}
                              rx="3"
                              fill="#F8FAFC"
                              stroke={h.trustnetState === 'VERIFIED_CURRENT' ? '#0F9D8A' : '#D97706'}
                              strokeWidth="2.5"
                            />
                            <text y="20" textAnchor="middle" fill="#CBD5E1" fontSize="9" fontFamily="monospace">
                              {h.facilityCode}
                            </text>
                          </g>
                        );
                      })}

                    {/* Missions (Diamonds) */}
                    {filteredMissions
                      .filter((m) => m.latitude !== null && m.longitude !== null)
                      .filter((m) => selectedZoneCode || regionFocus === 'all' || (m.latitude! >= 30.55 && m.latitude! <= 30.92 && m.longitude! >= 76.55 && m.longitude! <= 77.02))
                      .map((m) => {
                        const pt = project(m.latitude!, m.longitude!);
                        const active = selected?.kind === 'mission' && selected.item.id === m.id;
                        return (
                          <g
                            key={`m-${m.id}`}
                            transform={`translate(${pt.x}, ${pt.y})`}
                            className="cursor-pointer"
                            onClick={() => setSelected({ kind: 'mission', item: m })}
                            role="button"
                            tabIndex={0}
                            aria-label={`Mission ${m.missionCode}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelected({ kind: 'mission', item: m });
                              }
                            }}
                          >
                            <polygon
                              points={active ? '0,-11 11,0 0,11 -11,0' : '0,-8 8,0 0,8 -8,0'}
                              fill={m.hasActiveEscalation ? '#E04F3E' : '#F59E0B'}
                              stroke="#FFFFFF"
                              strokeWidth="1.5"
                            />
                          </g>
                        );
                      })}

                    {/* Ambulances (Circles) */}
                    {filteredAmbulances
                      .filter((a) => a.latitude !== null && a.longitude !== null)
                      .filter((a) => selectedZoneCode || regionFocus === 'all' || (a.latitude! >= 30.55 && a.latitude! <= 30.92 && a.longitude! >= 76.55 && a.longitude! <= 77.02))
                      .map((a) => {
                        const pt = project(a.latitude!, a.longitude!);
                        const active = selected?.kind === 'ambulance' && selected.item.id === a.id;
                        return (
                          <g
                            key={`a-${a.id}`}
                            transform={`translate(${pt.x}, ${pt.y})`}
                            className="cursor-pointer"
                            onClick={() => setSelected({ kind: 'ambulance', item: a })}
                            role="button"
                            tabIndex={0}
                            aria-label={`Ambulance ${a.vehicleCode}, ${a.operationalStatus}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelected({ kind: 'ambulance', item: a });
                              }
                            }}
                          >
                            <circle
                              r={active ? 9 : 6}
                              fill={ambColor(a)}
                              stroke="#FFFFFF"
                              strokeWidth={active ? 2.5 : 1.5}
                            />
                          </g>
                        );
                      })}
                  </g>
                </svg>
              )}

              {/* Map Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0B1422] px-3 py-2 font-mono text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0F9D8A]" /> Verified Ready
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" /> Stale/Unknown
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#E04F3E]" /> Suspended/OOS
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border border-[#0F9D8A] bg-white" /> Hospital
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rotate-45 bg-[#F59E0B]" /> Mission
                  </span>
                </div>
                <span>Coordinates: SIMULATED_LOCATION · Tiles: {mapStyleUrl && !mapLibreError ? 'Configured Style' : 'Local Offline Grid'}</span>
              </div>
            </div>
          ) : (
            /* Accessible Alternative List View */
            <div className="space-y-4">
              {showAmbulances && (
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                  <table className="w-full text-left text-xs">
                    <caption className="bg-[var(--color-offwhite)] px-3 py-2 text-left font-bold text-[var(--color-navy)]">
                      Ambulances ({filteredAmbulances.length})
                    </caption>
                    <thead>
                      <tr className="border-y border-[var(--color-border)] text-[var(--color-ink-muted)]">
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Zone</th>
                        <th className="px-3 py-2">Operational</th>
                        <th className="px-3 py-2">TRUSTNET</th>
                        <th className="px-3 py-2">Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {filteredAmbulances.map((a) => (
                        <tr
                          key={a.id}
                          className="cursor-pointer hover:bg-[var(--color-offwhite)]"
                          onClick={() => setSelected({ kind: 'ambulance', item: a })}
                        >
                          <td className="px-3 py-2 font-mono font-bold text-[var(--color-navy)]">
                            {a.vehicleCode}
                          </td>
                          <td className="px-3 py-2">{a.zoneCode}</td>
                          <td className="px-3 py-2 font-mono">{a.operationalStatus}</td>
                          <td className="px-3 py-2 font-mono">{a.trustnetState}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">{a.locationProvenance}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {showHospitals && (
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                  <table className="w-full text-left text-xs">
                    <caption className="bg-[var(--color-offwhite)] px-3 py-2 text-left font-bold text-[var(--color-navy)]">
                      Hospitals ({filteredHospitals.length})
                    </caption>
                    <thead>
                      <tr className="border-y border-[var(--color-border)] text-[var(--color-ink-muted)]">
                        <th className="px-3 py-2">Facility</th>
                        <th className="px-3 py-2">Capabilities</th>
                        <th className="px-3 py-2">Capacity Confirmation</th>
                        <th className="px-3 py-2">Referrals</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {filteredHospitals.map((h) => (
                        <tr
                          key={h.id}
                          className="cursor-pointer hover:bg-[var(--color-offwhite)]"
                          onClick={() => setSelected({ kind: 'hospital', item: h })}
                        >
                          <td className="px-3 py-2 font-semibold text-[var(--color-navy)]">{h.name}</td>
                          <td className="px-3 py-2 font-mono">{h.verifiedCapabilities.join(', ') || 'None verified'}</td>
                          <td className="px-3 py-2 font-mono">{h.capacityConfirmationState}</td>
                          <td className="px-3 py-2 font-mono">
                            {h.activePendingReferrals} pending / {h.acceptedReferrals} accepted
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {showMissions && (
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                  <table className="w-full text-left text-xs">
                    <caption className="bg-[var(--color-offwhite)] px-3 py-2 text-left font-bold text-[var(--color-navy)]">
                      Active Missions ({filteredMissions.length})
                    </caption>
                    <thead>
                      <tr className="border-y border-[var(--color-border)] text-[var(--color-ink-muted)]">
                        <th className="px-3 py-2">Mission</th>
                        <th className="px-3 py-2">Stage</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">ETA Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {filteredMissions.map((m) => (
                        <tr
                          key={m.id}
                          className="cursor-pointer hover:bg-[var(--color-offwhite)]"
                          onClick={() => setSelected({ kind: 'mission', item: m })}
                        >
                          <td className="px-3 py-2 font-mono font-bold text-[var(--color-navy)]">
                            {m.missionCode}
                          </td>
                          <td className="px-3 py-2 font-mono">{m.canonicalStage}</td>
                          <td className="px-3 py-2 font-mono">{m.assignedAmbulanceCode ?? 'Unassigned'}</td>
                          <td className="px-3 py-2 font-mono">{formatEta(m)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected Entity Detail Panel */}
        {selected ? (
          <aside
            aria-label="Selected map entity details"
            className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-4 text-xs"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--color-border)] pb-2">
              <div>
                <p className="font-mono text-[10px] uppercase text-[var(--color-ink-muted)]">
                  {selected.kind}
                </p>
                <h3 className="text-sm font-bold text-[var(--color-navy)]">
                  {selected.kind === 'ambulance'
                    ? selected.item.vehicleCode
                    : selected.kind === 'hospital'
                      ? selected.item.name
                      : selected.item.missionCode}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close detail panel"
                onClick={() => setSelected(null)}
                className="cursor-pointer rounded p-1 hover:bg-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {selected.kind === 'ambulance' && (
              <dl className="mt-3 space-y-2">
                <div><dt className="text-[var(--color-ink-muted)]">Operator</dt><dd className="font-medium">{selected.item.operatorName}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Zone</dt><dd className="font-mono">{selected.item.zoneName}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Operational Status</dt><dd className="font-mono font-bold">{selected.item.operationalStatus}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">TRUSTNET Truth</dt><dd className="font-mono font-bold">{selected.item.trustnetState}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Readiness State</dt><dd className="font-mono">{selected.item.readinessState}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Assigned Mission</dt><dd className="font-mono">{selected.item.assignedMissionCode ?? 'None'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Capabilities</dt><dd>{selected.item.capabilities.join(', ') || 'Standard'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Location Provenance</dt><dd className="font-mono text-[var(--color-amber-ink)]">{selected.item.locationProvenance}</dd></div>
              </dl>
            )}

            {selected.kind === 'hospital' && (
              <dl className="mt-3 space-y-2">
                <div><dt className="text-[var(--color-ink-muted)]">Facility Code</dt><dd className="font-mono">{selected.item.facilityCode} ({selected.item.facilityType})</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Operating Status</dt><dd className="font-mono">{selected.item.operatingStatus}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">TRUSTNET Evidence</dt><dd className="font-mono font-bold">{selected.item.trustnetState}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Verified Capabilities</dt><dd>{selected.item.verifiedCapabilities.join(', ') || 'None verified'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Reported / Unverified</dt><dd>{selected.item.reportedCapabilities.join(', ') || 'None'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Capacity Confirmation (Separate)</dt><dd className="font-mono font-bold text-[var(--color-navy)]">{selected.item.capacityConfirmationState}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Referrals</dt><dd className="font-mono">{selected.item.activePendingReferrals} pending · {selected.item.acceptedReferrals} accepted</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Location Provenance</dt><dd className="font-mono text-[var(--color-amber-ink)]">{selected.item.locationProvenance}</dd></div>
              </dl>
            )}

            {selected.kind === 'mission' && (
              <dl className="mt-3 space-y-2">
                <div><dt className="text-[var(--color-ink-muted)]">Stage / State</dt><dd className="font-mono font-bold">{selected.item.canonicalStage}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Location</dt><dd>{selected.item.locationLabel} ({selected.item.locationConfidence})</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Assigned Unit</dt><dd className="font-mono">{selected.item.assignedAmbulanceCode ?? 'Unassigned'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Receiving Hospital</dt><dd>{selected.item.receivingHospitalName ?? 'Not accepted yet'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Referral Status</dt><dd className="font-mono">{selected.item.referralStatus ?? 'None'}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">ETA &amp; Source</dt><dd className="font-mono">{formatEta(selected.item)}</dd></div>
                <div><dt className="text-[var(--color-ink-muted)]">Escalation</dt><dd className="font-mono font-bold">{selected.item.hasActiveEscalation ? 'ACTIVE ESCALATION' : 'None'}</dd></div>
                {onInspectMission ? (
                  <button
                    type="button"
                    onClick={() => onInspectMission(selected.item.missionCode)}
                    className="mt-2 w-full cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                  >
                    Scroll to Mission Timeline
                  </button>
                ) : null}
              </dl>
            )}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
