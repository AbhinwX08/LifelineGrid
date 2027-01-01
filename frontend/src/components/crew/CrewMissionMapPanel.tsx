import 'maplibre-gl/dist/maplibre-gl.css';
import '../../styles/dispatcher-gis-map.css';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  List,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Navigation2,
  Siren,
  Truck,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';
import {
  Map3DCameraRail,
  Map3DErrorBanner,
  Map3DFooterBar,
  Map3DLoadingOverlay,
  Map3DPopupCard,
  Map3DStyleSwitcher,
} from '../map/shared/Map3DControls';
import {
  DEFAULT_BEARING_3D,
  DEFAULT_PITCH_3D,
  MAX_PITCH_3D,
  SHARED_MARKER_PALETTE,
  TRICITY_CENTER,
  animDuration,
  easeCameraTilt,
  ensure3DBuildingsLayer,
  getStyleUrl,
  loadMapLibre,
  useEscapeDismiss,
  validLngLat,
  type SharedMapStyleKey,
} from '../map/shared/map3dCore';

interface CrewMissionMapPanelProps {
  mission: CrewActiveMission | null;
  vehicle: CrewWorkspacePayload['vehicle'];
  compact?: boolean;
}

const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';

interface CachedRoute {
  coordinates: Array<[number, number]>;
  distanceMeters: number | null;
  source: 'OSRM_ROAD' | 'ILLUSTRATIVE_GRID';
}

interface CrewSelectedPin {
  kind: 'AMBULANCE' | 'INCIDENT' | 'HOSPITAL';
  title: string;
  subtitle: string;
  detail: string;
  coords: string;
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
        distanceMeters:
          typeof data.routes?.[0]?.distance === 'number' ? data.routes[0].distance : null,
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

export function CrewMissionMapPanel({
  mission,
  vehicle,
  compact = true,
}: CrewMissionMapPanelProps) {
  const [viewMode, setViewMode] = useState<'3d' | 'list'>('3d');
  const [styleKey, setStyleKey] = useState<SharedMapStyleKey>('vector_dark');
  const [is3D, setIs3D] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<CrewSelectedPin | null>(null);
  const [routeMeta, setRouteMeta] = useState<{
    source: 'OSRM_ROAD' | 'ILLUSTRATIVE_GRID' | 'NONE';
    distanceMeters: number | null;
  }>({ source: 'NONE', distanceMeters: null });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;

  const pickupPt = useMemo(
    () => validLngLat(mission?.pickup.latitude, mission?.pickup.longitude),
    [mission?.pickup.latitude, mission?.pickup.longitude]
  );
  const destPt = useMemo(
    () => validLngLat(mission?.destination?.latitude, mission?.destination?.longitude),
    [mission?.destination?.latitude, mission?.destination?.longitude]
  );
  const ambPt = useMemo(
    () => validLngLat(vehicle?.latitude, vehicle?.longitude),
    [vehicle?.latitude, vehicle?.longitude]
  );

  const isSimulated =
    vehicle?.isSimulatedLocation !== false || mission?.eta.isSimulated !== false;

  const fitAllPoints = useCallback(
    (map: MapLibreMap, LngLatBoundsCtor?: typeof import('maplibre-gl').LngLatBounds) => {
      const pts = [ambPt, pickupPt, destPt].filter((p): p is [number, number] => p !== null);
      if (pts.length === 0) return;
      if (pts.length === 1 || !LngLatBoundsCtor) {
        map.easeTo({
          center: pts[0]!,
          zoom: 14,
          pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
          duration: animDuration(420),
        });
        return;
      }
      const bounds = new LngLatBoundsCtor(pts[0]!, pts[0]!);
      for (const p of pts.slice(1)) bounds.extend(p);
      map.fitBounds(bounds, {
        padding: 58,
        maxZoom: 15,
        pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
        duration: animDuration(450),
      });
    },
    [ambPt, pickupPt, destPt]
  );

  const boundsCtorRef = useRef<typeof import('maplibre-gl').LngLatBounds | null>(null);

  useEffect(() => {
    if (viewMode !== '3d' || !mapContainerRef.current) return;
    const container = mapContainerRef.current;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    const abortController = new AbortController();
    let ro: ResizeObserver | null = null;

    setMapError(null);
    setMapReady(false);

    loadMapLibre()
      .then((mod) => {
        if (cancelled) return;
        boundsCtorRef.current = mod.LngLatBounds;

        const initialCenter: [number, number] = pickupPt ?? ambPt ?? destPt ?? TRICITY_CENTER;

        map = new mod.Map({
          container,
          style: getStyleUrl(styleKey),
          center: initialCenter,
          zoom: 13.4,
          pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
          bearing: is3DRef.current ? DEFAULT_BEARING_3D : 0,
          maxPitch: MAX_PITCH_3D,
          attributionControl: { compact: true },
          dragRotate: true,
          pitchWithRotate: true,
        });
        mapRef.current = map;

        ro = new ResizeObserver(() => map?.resize());
        ro.observe(container);

        map.on('error', (evt) => {
          if (!cancelled && evt?.error && !mapRef.current?.isStyleLoaded()) {
            setMapError('3D basemap tiles unavailable. Switch to List View or try Dark Ops.');
          }
        });

        map.on('click', () => setSelectedPin(null));

        map.on('load', () => {
          if (cancelled || !map) return;
          ensure3DBuildingsLayer(map, 'lg-crew-3d-buildings');

          const waypoints: Array<[number, number]> = [];
          if (ambPt) waypoints.push(ambPt);
          if (pickupPt) waypoints.push(pickupPt);
          if (destPt) waypoints.push(destPt);

          const drawRouteLayer = (route: CachedRoute) => {
            if (cancelled || !map || route.coordinates.length < 2) return;
            const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: route.coordinates },
            };
            const existing = map.getSource('crew-route-line') as GeoJSONSource | undefined;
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
                  'line-color': SHARED_MARKER_PALETTE.routeGlow,
                  'line-width': 11,
                  'line-opacity': 0.9,
                },
              });
              map.addLayer({
                id: 'crew-route-core',
                type: 'line',
                source: 'crew-route-line',
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: {
                  'line-color': SHARED_MARKER_PALETTE.routeCore,
                  'line-width': 4,
                  'line-opacity': 0.92,
                },
              });
              map.addLayer({
                id: 'crew-route-dash',
                type: 'line',
                source: 'crew-route-line',
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: {
                  'line-color': SHARED_MARKER_PALETTE.routeDash,
                  'line-width': 1.8,
                  'line-dasharray': [2, 2.5],
                },
              });
            }
            setRouteMeta({ source: route.source, distanceMeters: route.distanceMeters });

            const bounds = new mod.LngLatBounds(route.coordinates[0]!, route.coordinates[0]!);
            for (const p of route.coordinates.slice(1)) bounds.extend(p);
            for (const p of waypoints) bounds.extend(p);
            map.fitBounds(bounds, {
              padding: 58,
              maxZoom: 15.2,
              pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
              duration: animDuration(420),
            });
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

          for (const m of markersRef.current) m.remove();
          markersRef.current = [];

          const addPin = (
            pt: [number, number],
            bg: string,
            border: string,
            label: string,
            sub: string,
            pinData: CrewSelectedPin
          ) => {
            if (!map) return;
            const el = document.createElement('button');
            el.type = 'button';
            el.setAttribute('aria-label', `${pinData.kind}: ${label}`);
            el.style.display = 'flex';
            el.style.flexDirection = 'column';
            el.style.alignItems = 'center';
            el.style.background = 'transparent';
            el.style.border = '0';
            el.style.padding = '0';
            el.style.cursor = 'pointer';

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
            tag.textContent = `${label} · ${sub}`;

            el.appendChild(dot);
            el.appendChild(tag);
            el.addEventListener('click', (ev) => {
              ev.stopPropagation();
              setSelectedPin(pinData);
              map?.easeTo({
                center: pt,
                zoom: Math.max(map.getZoom(), 14.2),
                duration: animDuration(420),
              });
            });

            const marker = new mod.Marker({ element: el, anchor: 'center' })
              .setLngLat(pt)
              .addTo(map);
            markersRef.current.push(marker);
          };

          if (ambPt) {
            addPin(ambPt, SHARED_MARKER_PALETTE.ambulanceActive, '#0ea5e9', vehicle?.vehicleCode ?? 'UNIT', 'Ambulance', {
              kind: 'AMBULANCE',
              title: vehicle?.vehicleCode ?? 'Assigned Unit',
              subtitle: vehicle?.operationalStatus ?? 'ACTIVE',
              detail: vehicle?.locationSource ?? 'Simulated position',
              coords: `${ambPt[1].toFixed(4)}, ${ambPt[0].toFixed(4)} (${isSimulated ? 'simulated' : 'reported'})`,
            });
          }
          if (pickupPt) {
            const label = mission?.missionCode ?? 'INCIDENT';
            addPin(pickupPt, SHARED_MARKER_PALETTE.missionStandard, '#fecdd3', label, 'Incident', {
              kind: 'INCIDENT',
              title: mission?.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? label,
              subtitle: label,
              detail: `Confidence: ${mission?.pickup.locationConfidence ?? 'UNVERIFIED'}`,
              coords: `${pickupPt[1].toFixed(4)}, ${pickupPt[0].toFixed(4)}`,
            });
          }
          if (destPt) {
            const hospName = (mission?.destination?.name ?? 'Hospital').replace(/\s*\[DEMO\]/gi, '');
            addPin(destPt, SHARED_MARKER_PALETTE.hospitalVerified, SHARED_MARKER_PALETTE.ambulanceReady, hospName, 'Hospital', {
              kind: 'HOSPITAL',
              title: hospName,
              subtitle: mission?.destination?.facilityCode ?? 'RECEIVING FACILITY',
              detail: mission?.destination?.addressLine ?? 'Receiving destination',
              coords: `${destPt[1].toFixed(4)}, ${destPt[0].toFixed(4)}`,
            });
          }

          fitAllPoints(map, mod.LngLatBounds);
          setMapReady(true);
        });
      })
      .catch(() => {
        if (!cancelled) {
          setMapError('WebGL 3D map engine could not initialize. Use List View instead.');
        }
      });

    return () => {
      cancelled = true;
      abortController.abort();
      ro?.disconnect();
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      map?.remove();
      mapRef.current = null;
    };
  }, [
    viewMode,
    styleKey,
    mission?.id,
    mission?.missionCode,
    mission?.pickup.locationLabel,
    mission?.pickup.locationConfidence,
    mission?.destination?.name,
    mission?.destination?.facilityCode,
    mission?.destination?.addressLine,
    vehicle?.vehicleCode,
    vehicle?.operationalStatus,
    vehicle?.locationSource,
    isSimulated,
    ambPt,
    pickupPt,
    destPt,
    fitAllPoints,
  ]);

  useEffect(() => {
    if (mapRef.current) {
      window.setTimeout(() => mapRef.current?.resize(), 80);
    }
  }, [expanded]);

  useEscapeDismiss(Boolean(selectedPin) || expanded, () => {
    if (selectedPin) setSelectedPin(null);
    else if (expanded) setExpanded(false);
  });

  const toggle3D = () => {
    const next = !is3D;
    setIs3D(next);
    easeCameraTilt(mapRef.current, next);
  };

  const etaLabel =
    mission?.eta.minSeconds != null && mission?.eta.maxSeconds != null
      ? `${Math.round(mission.eta.minSeconds / 60)}–${Math.max(Math.round(mission.eta.minSeconds / 60) + 1, Math.round(mission.eta.maxSeconds / 60))} min`
      : 'ETA unavailable';

  const routeProvenance =
    routeMeta.source === 'OSRM_ROAD'
      ? `OSRM Road${routeMeta.distanceMeters != null ? ` · ${(routeMeta.distanceMeters / 1000).toFixed(1)} km` : ''} · MapLibre 3D`
      : routeMeta.source === 'ILLUSTRATIVE_GRID'
        ? 'Illustrative Route · MapLibre 3D'
        : 'MapLibre GL 3D · No Route Geometry';

  return (
    <section
      className={`lg-crew-panel relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#17445b] bg-[#0d2232]/90 ${
        expanded ? 'lg-gis-fullscreen' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Navigation2 className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
            Mission Route &amp; 3D Live Map
          </h2>
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            {isSimulated ? 'SIMULATED' : 'LIVE GPS'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5"
            role="tablist"
            aria-label="Map view mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '3d'}
              onClick={() => setViewMode('3d')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                viewMode === '3d' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
              }`}
            >
              <MapIcon className="h-3 w-3" aria-hidden="true" />
              3D Map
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
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:border-[#27e8f2] hover:text-white"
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
              {destPt
                ? `${destPt[1].toFixed(4)}, ${destPt[0].toFixed(4)}`
                : mission?.destination?.addressLine ?? '—'}
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`lg-gis-shared-canvas ${
            expanded ? 'min-h-[calc(100vh-52px)] flex-1' : compact ? 'h-[280px]' : 'min-h-[480px] flex-1'
          }`}
        >
          <div
            ref={mapContainerRef}
            className="h-full w-full"
            style={{
              height: expanded ? 'calc(100vh - 52px)' : compact ? '280px' : '480px',
              minHeight: expanded ? 'calc(100vh - 52px)' : compact ? '280px' : '480px',
            }}
          />

          {!mapReady && !mapError ? <Map3DLoadingOverlay /> : null}
          {mapError ? (
            <Map3DErrorBanner message={mapError} onSwitchToList={() => setViewMode('list')} />
          ) : null}

          {/* Top-left style switcher + ETA pill (offset clear of right camera rail on compact maps) */}
          <div className="pointer-events-none absolute top-3 right-14 left-3 z-10 flex flex-wrap items-start justify-between gap-2">
            <Map3DStyleSwitcher value={styleKey} onChange={setStyleKey} />

            <div className="lg-gis-pill rounded-xl px-2.5 py-1">
              <p className="font-mono text-[8.5px] uppercase text-[#91a7b6]">
                {mission?.eta.isSimulated ? 'Simulated ETA' : 'Route ETA'}
              </p>
              <p className="font-mono text-[11px] font-extrabold text-[#27e8f2] tabular-nums">
                {etaLabel}
              </p>
            </div>
          </div>

          <Map3DCameraRail
            is3D={is3D}
            onToggle3D={toggle3D}
            onZoomIn={() => mapRef.current?.zoomIn({ duration: animDuration(250) })}
            onZoomOut={() => mapRef.current?.zoomOut({ duration: animDuration(250) })}
            onResetNorth={() =>
              mapRef.current?.easeTo({ bearing: 0, duration: animDuration(340) })
            }
            onResetView={() =>
              mapRef.current && fitAllPoints(mapRef.current, boundsCtorRef.current ?? undefined)
            }
            focusAction={
              ambPt
                ? {
                    label: 'Center on ambulance',
                    onClick: () =>
                      mapRef.current?.easeTo({
                        center: ambPt,
                        zoom: 14.5,
                        duration: animDuration(420),
                      }),
                  }
                : undefined
            }
            className="absolute top-3 right-3 z-10"
          />

          {selectedPin ? (
            <Map3DPopupCard
              kindLabel={selectedPin.kind}
              kindIcon={
                selectedPin.kind === 'HOSPITAL' ? (
                  <Building2 className="h-3 w-3" aria-hidden="true" />
                ) : selectedPin.kind === 'AMBULANCE' ? (
                  <Truck className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Siren className="h-3 w-3" aria-hidden="true" />
                )
              }
              title={selectedPin.title}
              subtitle={selectedPin.subtitle}
              onClose={() => setSelectedPin(null)}
              className="absolute bottom-11 left-3 z-20 w-72 max-w-[calc(100%-56px)]"
            >
              <div className="space-y-0.5 text-[11px]">
                <p className="text-[#c6dce8]">{selectedPin.detail}</p>
                <p className="font-mono text-[9.5px] text-[#ffd38f]">{selectedPin.coords}</p>
              </div>
            </Map3DPopupCard>
          ) : null}

          <Map3DFooterBar
            legend={[
              { label: 'Incident', color: SHARED_MARKER_PALETTE.missionStandard },
              { label: 'Ambulance', color: SHARED_MARKER_PALETTE.ambulanceActive },
              { label: 'Hospital', color: SHARED_MARKER_PALETTE.hospitalVerified },
              { label: 'Route', color: SHARED_MARKER_PALETTE.routeDash, shape: 'dashed-line' },
            ]}
            provenanceText={routeProvenance}
            className="absolute inset-x-3 bottom-2 z-10"
          />
        </div>
      )}
    </section>
  );
}
