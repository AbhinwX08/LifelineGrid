import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Crosshair,
  List,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  Navigation2,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';

if (typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(maplibreWorkerUrl);
}

interface CrewMissionMapPanelProps {
  mission: CrewActiveMission | null;
  vehicle: CrewWorkspacePayload['vehicle'];
  compact?: boolean;
}

const DARK_VECTOR_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';

interface CachedRoute {
  coordinates: Array<[number, number]>;
  distanceMeters: number | null;
  source: 'OSRM_ROAD' | 'ILLUSTRATIVE_GRID';
}

const routeCache = new Map<string, CachedRoute>();

function buildIllustrativeGrid(pts: Array<[number, number]>): CachedRoute {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const midLng = a[0] + (b[0] - a[0]) * 0.45;
    const midLat = b[1];
    const corner: [number, number] = [midLng, a[1]];
    const turn: [number, number] = [midLng, midLat];
    if (i === 0) out.push(a);
    out.push(corner, turn, b);
  }
  return { coordinates: out, distanceMeters: null, source: 'ILLUSTRATIVE_GRID' };
}

async function fetchRoadRoute(
  pts: Array<[number, number]>,
  signal: AbortSignal
): Promise<CachedRoute> {
  const key = pts.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';');
  const cached = routeCache.get(key);
  if (cached) return cached;

  try {
    const url = `${OSRM_BASE_URL}/${key}?overview=full&geometries=geojson&steps=false`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (data.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
      const result: CachedRoute = {
        coordinates: coords,
        distanceMeters: typeof data.routes?.[0]?.distance === 'number' ? data.routes[0].distance : null,
        source: 'OSRM_ROAD',
      };
      routeCache.set(key, result);
      return result;
    }
  } catch (err) {
    if (signal.aborted) throw err;
  }

  return buildIllustrativeGrid(pts);
}

function validLngLat(lat: number | null | undefined, lng: number | null | undefined): [number, number] | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lng, lat];
}

export function CrewMissionMapPanel({
  mission,
  vehicle,
  compact = true,
}: CrewMissionMapPanelProps) {
  const [viewMode, setViewMode] = useState<'2d' | 'list'>('2d');
  const [expanded, setExpanded] = useState(false);
  const [routeMeta, setRouteMeta] = useState<{
    source: 'OSRM_ROAD' | 'ILLUSTRATIVE_GRID' | 'NONE';
    distanceMeters: number | null;
  }>({ source: 'NONE', distanceMeters: null });
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const pickupPt = validLngLat(mission?.pickup.latitude, mission?.pickup.longitude);
  const destPt = validLngLat(mission?.destination?.latitude, mission?.destination?.longitude);
  const ambPt = validLngLat(vehicle?.latitude, vehicle?.longitude);

  const isSimulated = vehicle?.isSimulatedLocation !== false || mission?.eta.isSimulated !== false;

  const fitAllPoints = (map: maplibregl.Map) => {
    const pts = [ambPt, pickupPt, destPt].filter((p): p is [number, number] => p !== null);
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.flyTo({ center: pts[0]!, zoom: 14, duration: 400 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds(pts[0]!, pts[0]!);
    for (const p of pts.slice(1)) bounds.extend(p);
    map.fitBounds(bounds, { padding: 58, maxZoom: 15, duration: 450 });
  };

  useEffect(() => {
    if (viewMode !== '2d') return;
    const container = mapContainerRef.current;
    if (!container) return;

    const initialCenter: [number, number] = pickupPt ?? ambPt ?? destPt ?? [76.7794, 30.7333];

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: DARK_VECTOR_STYLE_URL,
        center: initialCenter,
        zoom: 13.5,
        attributionControl: { compact: true },
      });
    } catch {
      return;
    }
    mapRef.current = map;

    const abortController = new AbortController();
    let mapActive = true;

    map.on('load', () => {
      const waypoints: Array<[number, number]> = [];
      if (ambPt) waypoints.push(ambPt);
      if (pickupPt) waypoints.push(pickupPt);
      if (destPt) waypoints.push(destPt);

      const drawRouteLayer = (route: CachedRoute) => {
        if (!mapActive || route.coordinates.length < 2) return;
        const geojson = {
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'LineString' as const, coordinates: route.coordinates },
        };
        const existing = map.getSource('crew-route-line') as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(geojson);
        } else {
          map.addSource('crew-route-line', { type: 'geojson', data: geojson });
          map.addLayer({
            id: 'crew-route-glow',
            type: 'line',
            source: 'crew-route-line',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': '#27e8f2',
              'line-width': 10,
              'line-opacity': 0.22,
            },
          });
          map.addLayer({
            id: 'crew-route-core',
            type: 'line',
            source: 'crew-route-line',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': '#0ea5b7',
              'line-width': 4,
              'line-opacity': 0.9,
            },
          });
          map.addLayer({
            id: 'crew-route-dash',
            type: 'line',
            source: 'crew-route-line',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': '#9cf8ff',
              'line-width': 1.8,
              'line-dasharray': [2, 2.5],
            },
          });
        }
        setRouteMeta({ source: route.source, distanceMeters: route.distanceMeters });

        // Fit bounds to actual road geometry so every turn is cleanly visible
        const bounds = new maplibregl.LngLatBounds(route.coordinates[0]!, route.coordinates[0]!);
        for (const p of route.coordinates.slice(1)) bounds.extend(p);
        for (const p of waypoints) bounds.extend(p);
        map.fitBounds(bounds, { padding: 56, maxZoom: 15.5, duration: 400 });
      };

      if (waypoints.length >= 2) {
        fetchRoadRoute(waypoints, abortController.signal)
          .then(drawRouteLayer)
          .catch(() => {
            if (!abortController.signal.aborted) {
              drawRouteLayer(buildIllustrativeGrid(waypoints));
            }
          });
      } else {
        setRouteMeta({ source: 'NONE', distanceMeters: null });
      }

      // Remove old markers
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];

      const addPin = (pt: [number, number], bg: string, border: string, label: string, sub?: string) => {
        const el = document.createElement('div');
        el.style.display = 'flex';
        el.style.flexDirection = 'column';
        el.style.alignItems = 'center';
        el.style.pointerEvents = 'auto';

        const dot = document.createElement('div');
        dot.style.width = '14px';
        dot.style.height = '14px';
        dot.style.borderRadius = '9999px';
        dot.style.background = bg;
        dot.style.border = `2.5px solid ${border}`;
        dot.style.boxShadow = `0 0 14px ${bg}`;

        const tag = document.createElement('div');
        tag.style.marginTop = '4px';
        tag.style.padding = '2px 7px';
        tag.style.borderRadius = '6px';
        tag.style.background = 'rgba(5, 24, 40, 0.92)';
        tag.style.border = `1px solid ${border}`;
        tag.style.color = '#eaf7fc';
        tag.style.fontFamily = 'ui-monospace, SFMono-Regular, monospace';
        tag.style.fontSize = '10px';
        tag.style.fontWeight = '700';
        tag.style.whiteSpace = 'nowrap';
        tag.textContent = sub ? `${label} · ${sub}` : label;

        el.appendChild(dot);
        el.appendChild(tag);
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(pt)
          .addTo(map);
        markersRef.current.push(marker);
      };

      if (ambPt) {
        addPin(ambPt, '#27e8f2', '#0ea5e9', vehicle?.vehicleCode ?? 'UNIT', 'Ambulance');
      }
      if (pickupPt) {
        addPin(pickupPt, '#ff4d61', '#fecdd3', mission?.missionCode ?? 'INCIDENT', 'Incident');
      }
      if (destPt) {
        addPin(
          destPt,
          '#00c99a',
          '#7ef2d4',
          (mission?.destination?.name ?? 'Hospital').replace(/\s*\[DEMO\]/gi, ''),
          'Hospital'
        );
      }

      fitAllPoints(map);
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(container);

    return () => {
      mapActive = false;
      abortController.abort();
      ro.disconnect();
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    mission?.id,
    mission?.pickup.latitude,
    mission?.pickup.longitude,
    mission?.destination?.latitude,
    mission?.destination?.longitude,
    vehicle?.latitude,
    vehicle?.longitude,
  ]);

  useEffect(() => {
    if (mapRef.current) {
      window.setTimeout(() => mapRef.current?.resize(), 60);
    }
  }, [expanded]);

  const etaLabel =
    mission?.eta.minSeconds != null && mission?.eta.maxSeconds != null
      ? `${Math.round(mission.eta.minSeconds / 60)}–${Math.max(Math.round(mission.eta.minSeconds / 60) + 1, Math.round(mission.eta.maxSeconds / 60))} min`
      : 'ETA unavailable';

  return (
    <section
      className={`lg-crew-panel relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#17445b] bg-[#0d2232]/90 ${
        expanded ? 'fixed inset-4 z-50' : ''
      }`}
    >
      {/* Top Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Navigation2 className="h-4 w-4 text-[#38bfc4]" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
            Mission Route &amp; Live Map
          </h2>
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            {isSimulated ? 'SIMULATED' : 'LIVE GPS'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2.5 text-[10px] text-[#a9c2d0] sm:flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#ff4d61]" /> Incident
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#27e8f2]" /> Ambulance
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#00c99a]" /> Hospital
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5" role="tablist" aria-label="Map view mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '2d'}
              onClick={() => setViewMode('2d')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                viewMode === '2d' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
              }`}
            >
              <MapIcon className="h-3 w-3" aria-hidden="true" />
              Map
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                viewMode === 'list' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
              }`}
            >
              <List className="h-3 w-3" aria-hidden="true" />
              List
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            aria-label={expanded ? 'Exit fullscreen map' : 'Fullscreen map'}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:border-[#38bfc4] hover:text-white"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {viewMode === 'list' ? (
        <div className="flex-1 space-y-3 p-4 text-xs">
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
            <p className="font-mono text-[10px] uppercase text-[#27e8f2]">Ambulance Unit</p>
            <p className="mt-1 font-bold text-[#eaf7fc]">{vehicle?.vehicleCode ?? 'Unassigned'}</p>
            <p className="font-mono text-[11px] text-[#a9c2d0]">
              {ambPt
                ? `${ambPt[1].toFixed(4)}, ${ambPt[0].toFixed(4)} (${vehicle?.locationSource})`
                : 'Coordinates unavailable'}
            </p>
          </div>
          <div className="rounded-xl border border-[#ff4d61]/35 bg-[#2a161c]/70 p-3">
            <p className="font-mono text-[10px] uppercase text-[#ff9aa6]">Incident / Pickup</p>
            <p className="mt-1 font-bold text-[#eaf7fc]">
              {mission?.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? 'No active pickup location'}
            </p>
            <p className="font-mono text-[11px] text-[#f3cdd2]">
              {pickupPt
                ? `${pickupPt[1].toFixed(4)}, ${pickupPt[0].toFixed(4)} · ${mission?.pickup.locationConfidence ?? 'UNVERIFIED'}`
                : 'No coordinates recorded'}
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
              {destPt ? `${destPt[1].toFixed(4)}, ${destPt[0].toFixed(4)}` : mission?.destination?.addressLine ?? '—'}
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`relative flex-1 overflow-hidden ${
            expanded ? 'min-h-[calc(100vh-110px)]' : compact ? 'min-h-[340px]' : 'min-h-[480px]'
          }`}
        >
          <div ref={mapContainerRef} className="h-full w-full" style={{ minHeight: compact ? '340px' : '480px' }} />

          {/* Floating Controls */}
          <div className="absolute top-3 left-3 z-10 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              aria-label="Zoom in map"
              className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/92 text-[#eaf7fc] hover:border-[#38bfc4]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              aria-label="Zoom out map"
              className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/92 text-[#eaf7fc] hover:border-[#38bfc4]"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current && fitAllPoints(mapRef.current)}
              aria-label="Fit full route"
              title="Fit full route"
              className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/92 text-[#eaf7fc] hover:border-[#38bfc4]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
            {ambPt ? (
              <button
                type="button"
                onClick={() => mapRef.current?.flyTo({ center: ambPt, zoom: 14.5, duration: 400 })}
                aria-label="Center on ambulance"
                title="Center on ambulance"
                className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/92 text-[#27e8f2] hover:border-[#38bfc4]"
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Floating ETA Pill (top-right, zero overlap with footer) */}
          <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-xl border border-[#17445b] bg-[#051828]/92 px-3 py-1.5 backdrop-blur-sm">
            <p className="font-mono text-[9px] uppercase text-[#91a7b6]">
              {mission?.eta.isSimulated ? 'Simulated ETA' : 'Route ETA'}
            </p>
            <p className="font-mono text-xs font-extrabold text-[#38bfc4] tabular-nums">{etaLabel}</p>
          </div>

          {/* Provenance footer */}
          <div className="pointer-events-none absolute inset-x-3 bottom-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b]/80 bg-[#051828]/90 px-2.5 py-1 text-[9.5px] text-[#c6dce8] backdrop-blur-sm">
            <span>
              MapLibre GL · OpenFreeMap Dark ·{' '}
              {routeMeta.source === 'OSRM_ROAD'
                ? `Road route (OSRM)${routeMeta.distanceMeters != null ? ` · ${(routeMeta.distanceMeters / 1000).toFixed(1)} km` : ''}`
                : routeMeta.source === 'ILLUSTRATIVE_GRID'
                  ? 'Illustrative street route'
                  : 'No route geometry'}
            </span>
            <span className="font-mono text-[#ffd38f]">
              {routeMeta.source === 'OSRM_ROAD' ? 'SIMULATED POS' : 'ILLUSTRATIVE'}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
