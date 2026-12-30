import 'maplibre-gl/dist/maplibre-gl.css';
import '../../styles/dispatcher-gis-map.css';
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import {
  Activity,
  Building2,
  List,
  Map as MapIcon,
  Truck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CommandCentreMapData,
  MapAmbulance,
  MapHospital,
  MapMission,
} from '../../services/command-centre.service';
import { StatusBadge } from '../ui/StatusBadge';
import {
  Map3DCameraRail,
  Map3DErrorBanner,
  Map3DFooterBar,
  Map3DLoadingOverlay,
  Map3DPopupCard,
  Map3DStyleSwitcher,
} from './shared/Map3DControls';
import {
  DEFAULT_BEARING_3D,
  DEFAULT_PITCH_3D,
  EMPTY_FEATURE_COLLECTION,
  MAX_PITCH_3D,
  SHARED_MARKER_PALETTE,
  TRICITY_CENTER,
  TRICITY_ZOOM,
  animDuration,
  attachInteractiveCursorAndDismiss,
  computeGeoBounds,
  easeCameraTilt,
  ensure3DBuildingsLayer,
  getStyleUrl,
  isValidCoord,
  loadMapLibre,
  useEscapeDismiss,
  type SharedMapStyleKey,
} from './shared/map3dCore';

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

const SRC = {
  hospitals: 'lg-ops-hospitals',
  ambulances: 'lg-ops-ambulances',
  missions: 'lg-ops-missions',
} as const;

const INTERACTIVE_LAYERS = [
  'lg-ops-hosp-points',
  'lg-ops-amb-points',
  'lg-ops-mis-points',
] as const;

function formatEta(m: MapMission): string {
  if (m.etaMinSeconds === null || m.etaMaxSeconds === null) {
    return 'ETA unavailable';
  }
  const minM = Math.round(m.etaMinSeconds / 60);
  const maxM = Math.max(minM + 1, Math.round(m.etaMaxSeconds / 60));
  return `${minM}–${maxM} min (${m.isSimulatedEta ? 'SIMULATED ETA' : m.etaSource ?? 'REPORTED'})`;
}

export function TricityOperationsMap({
  data,
  selectedZoneCode,
  onZoneChange,
  onInspectMission,
}: TricityOperationsMapProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [styleKey, setStyleKey] = useState<SharedMapStyleKey>('vector_dark');
  const [is3D, setIs3D] = useState(true);
  const [showAmbulances, setShowAmbulances] = useState(true);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showMissions, setShowMissions] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [regionFocus, setRegionFocus] = useState<'tricity' | 'all'>('tricity');
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;

  const filteredAmbulances = useMemo(() => {
    if (!showAmbulances) return [];
    return data.ambulances.filter((a) => {
      if (selectedZoneCode && a.zoneCode !== selectedZoneCode) return false;
      if (statusFilter === 'VERIFIED_READY') return a.isVerifiedReady;
      if (statusFilter === 'STALE_OR_UNKNOWN') {
        return a.trustnetState === 'STALE' || a.trustnetState === 'UNKNOWN';
      }
      if (statusFilter === 'SUSPENDED_OOS') {
        return a.operationalStatus === 'SUSPENDED' || a.operationalStatus === 'OUT_OF_SERVICE';
      }
      return true;
    });
  }, [data.ambulances, showAmbulances, selectedZoneCode, statusFilter]);

  const filteredHospitals = useMemo(() => {
    if (!showHospitals) return [];
    return data.hospitals.filter(
      (h) =>
        !selectedZoneCode ||
        h.zoneCode === `H-${selectedZoneCode}` ||
        h.zoneCode === selectedZoneCode
    );
  }, [data.hospitals, showHospitals, selectedZoneCode]);

  const filteredMissions = useMemo(() => {
    if (!showMissions) return [];
    return data.missions.filter((m) => {
      if (selectedZoneCode && m.zoneCode !== selectedZoneCode) return false;
      if (statusFilter === 'ESCALATED') return m.hasActiveEscalation;
      return true;
    });
  }, [data.missions, showMissions, selectedZoneCode, statusFilter]);

  const geo = useMemo(() => {
    let unlocated = 0;
    const hFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const h of filteredHospitals) {
      if (!isValidCoord(h.latitude, h.longitude)) {
        unlocated += 1;
        continue;
      }
      hFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [h.longitude!, h.latitude!] },
        properties: {
          id: h.id,
          code: h.facilityCode,
          verified: h.trustnetState === 'VERIFIED_CURRENT' ? 1 : 0,
        },
      });
    }

    const aFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const a of filteredAmbulances) {
      if (!isValidCoord(a.latitude, a.longitude)) {
        unlocated += 1;
        continue;
      }
      aFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [a.longitude!, a.latitude!] },
        properties: {
          id: a.id,
          code: a.vehicleCode,
          color:
            a.operationalStatus === 'SUSPENDED' || a.operationalStatus === 'OUT_OF_SERVICE'
              ? SHARED_MARKER_PALETTE.ambulanceOffline
              : a.isVerifiedReady
                ? SHARED_MARKER_PALETTE.ambulanceReady
                : SHARED_MARKER_PALETTE.ambulanceWarn,
        },
      });
    }

    const mFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const m of filteredMissions) {
      if (!isValidCoord(m.latitude, m.longitude)) {
        unlocated += 1;
        continue;
      }
      mFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [m.longitude!, m.latitude!] },
        properties: {
          id: m.id,
          code: m.missionCode,
          color: m.hasActiveEscalation
            ? SHARED_MARKER_PALETTE.missionCritical
            : SHARED_MARKER_PALETTE.missionMedium,
        },
      });
    }

    return {
      hospitals: { type: 'FeatureCollection', features: hFeatures } as GeoJSON.FeatureCollection,
      ambulances: { type: 'FeatureCollection', features: aFeatures } as GeoJSON.FeatureCollection,
      missions: { type: 'FeatureCollection', features: mFeatures } as GeoJSON.FeatureCollection,
      unlocated,
    };
  }, [filteredHospitals, filteredAmbulances, filteredMissions]);

  const dataRef = useRef({ filteredAmbulances, filteredHospitals, filteredMissions, regionFocus });
  dataRef.current = { filteredAmbulances, filteredHospitals, filteredMissions, regionFocus };

  const syncSources = useCallback(
    (map: MapLibreMap) => {
      (map.getSource(SRC.hospitals) as GeoJSONSource | undefined)?.setData(geo.hospitals);
      (map.getSource(SRC.ambulances) as GeoJSONSource | undefined)?.setData(geo.ambulances);
      (map.getSource(SRC.missions) as GeoJSONSource | undefined)?.setData(geo.missions);
    },
    [geo]
  );

  const syncSourcesRef = useRef(syncSources);
  syncSourcesRef.current = syncSources;

  const fitActiveBounds = useCallback((map: MapLibreMap) => {
    const pts: Array<[number, number]> = [];
    for (const h of dataRef.current.filteredHospitals) {
      if (isValidCoord(h.latitude, h.longitude)) pts.push([h.longitude!, h.latitude!]);
    }
    for (const a of dataRef.current.filteredAmbulances) {
      if (isValidCoord(a.latitude, a.longitude)) pts.push([a.longitude!, a.latitude!]);
    }
    for (const m of dataRef.current.filteredMissions) {
      if (isValidCoord(m.latitude, m.longitude)) pts.push([m.longitude!, m.latitude!]);
    }
    const bounds = computeGeoBounds(pts, dataRef.current.regionFocus === 'tricity');
    if (bounds) {
      map.fitBounds(bounds, {
        padding: 50,
        maxZoom: 13.5,
        pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
        duration: animDuration(460),
      });
    } else {
      map.easeTo({
        center: TRICITY_CENTER,
        zoom: TRICITY_ZOOM,
        pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
        bearing: is3DRef.current ? DEFAULT_BEARING_3D : 0,
        duration: animDuration(460),
      });
    }
  }, []);

  useEffect(() => {
    if (viewMode !== 'map' || !containerRef.current) return;
    const container = containerRef.current;
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    let ro: ResizeObserver | null = null;

    setMapError(null);
    setMapReady(false);

    loadMapLibre()
      .then((mod) => {
        if (cancelled) return;
        instance = new mod.Map({
          container,
          style: getStyleUrl(styleKey),
          center: TRICITY_CENTER,
          zoom: TRICITY_ZOOM,
          pitch: is3DRef.current ? DEFAULT_PITCH_3D : 0,
          bearing: is3DRef.current ? DEFAULT_BEARING_3D : 0,
          maxPitch: MAX_PITCH_3D,
          attributionControl: { compact: true },
          dragRotate: true,
          pitchWithRotate: true,
        });
        mapRef.current = instance;

        ro = new ResizeObserver(() => instance?.resize());
        ro.observe(container);

        instance.on('error', (evt) => {
          if (!cancelled && evt?.error && !mapRef.current?.isStyleLoaded()) {
            setMapError('3D basemap tiles unavailable. Switch to List View or try Dark Ops.');
          }
        });

        instance.on('load', () => {
          if (cancelled || !instance) return;
          ensure3DBuildingsLayer(instance, 'lg-ops-3d-buildings');

          instance.addSource(SRC.hospitals, { type: 'geojson', data: EMPTY_FEATURE_COLLECTION });
          instance.addSource(SRC.ambulances, { type: 'geojson', data: EMPTY_FEATURE_COLLECTION });
          instance.addSource(SRC.missions, { type: 'geojson', data: EMPTY_FEATURE_COLLECTION });

          instance.addLayer({
            id: 'lg-ops-hosp-points',
            type: 'circle',
            source: SRC.hospitals,
            paint: {
              'circle-color': SHARED_MARKER_PALETTE.hospitalPrimary,
              'circle-radius': 7.5,
              'circle-stroke-width': 2.2,
              'circle-stroke-color': [
                'case',
                ['==', ['get', 'verified'], 1],
                SHARED_MARKER_PALETTE.hospitalVerified,
                SHARED_MARKER_PALETTE.hospitalPending,
              ],
            },
          });
          instance.addLayer({
            id: 'lg-ops-amb-points',
            type: 'circle',
            source: SRC.ambulances,
            paint: {
              'circle-color': ['get', 'color'],
              'circle-radius': 6,
              'circle-stroke-width': 1.8,
              'circle-stroke-color': SHARED_MARKER_PALETTE.haloDark,
            },
          });
          instance.addLayer({
            id: 'lg-ops-mis-points',
            type: 'circle',
            source: SRC.missions,
            paint: {
              'circle-color': ['get', 'color'],
              'circle-radius': 6.5,
              'circle-stroke-width': 2,
              'circle-stroke-color': '#ffffff',
            },
          });

          instance.on('click', 'lg-ops-hosp-points', (e: MapLayerMouseEvent) => {
            const id = String(e.features?.[0]?.properties?.['id'] ?? '');
            const found = dataRef.current.filteredHospitals.find((h) => h.id === id);
            if (found) setSelected({ kind: 'hospital', item: found });
          });
          instance.on('click', 'lg-ops-amb-points', (e: MapLayerMouseEvent) => {
            const id = String(e.features?.[0]?.properties?.['id'] ?? '');
            const found = dataRef.current.filteredAmbulances.find((a) => a.id === id);
            if (found) setSelected({ kind: 'ambulance', item: found });
          });
          instance.on('click', 'lg-ops-mis-points', (e: MapLayerMouseEvent) => {
            const id = String(e.features?.[0]?.properties?.['id'] ?? '');
            const found = dataRef.current.filteredMissions.find((m) => m.id === id);
            if (found) setSelected({ kind: 'mission', item: found });
          });

          attachInteractiveCursorAndDismiss(instance, INTERACTIVE_LAYERS, () => setSelected(null));
          syncSourcesRef.current(instance);
          fitActiveBounds(instance);
          setMapReady(true);
        });
      })
      .catch(() => {
        if (!cancelled) setMapError('WebGL 3D map engine could not initialize. Use List View.');
      });

    return () => {
      cancelled = true;
      ro?.disconnect();
      instance?.remove();
      mapRef.current = null;
    };
  }, [viewMode, styleKey, fitActiveBounds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncSources(map);
  }, [mapReady, syncSources]);

  useEscapeDismiss(Boolean(selected), () => setSelected(null));

  const toggle3D = () => {
    const next = !is3D;
    setIs3D(next);
    easeCameraTilt(mapRef.current, next);
  };

  return (
    <section
      aria-labelledby="tricity-map-heading"
      className="overflow-hidden rounded-2xl border border-[#17445b] bg-[#061a2b] p-4 text-[#eaf7fc]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#17445b]/80 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="tricity-map-heading" className="text-base font-bold text-[#eaf7fc]">
              Tricity 3D Operations Map
            </h2>
            <StatusBadge tone="warning" label="SIMULATED LOCATION" />
          </div>
          <p className="mt-1 text-xs text-[#9ebcd0]">{data.mapProvider.tilesNotice}</p>
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="View mode toggle">
          <button
            type="button"
            onClick={() => setViewMode('map')}
            aria-pressed={viewMode === 'map'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'map'
                ? 'border-[#27e8f2] bg-[#077d73] text-white'
                : 'border-[#17445b] bg-[#051422] text-[#a9c2d0]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            3D Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'list'
                ? 'border-[#27e8f2] bg-[#077d73] text-white'
                : 'border-[#17445b] bg-[#051422] text-[#a9c2d0]'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            List View
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by district zone"
          value={selectedZoneCode}
          onChange={(e) => onZoneChange(e.target.value)}
          className="rounded-lg border border-[#17445b] bg-[#051422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
        >
          <option value="">All Zones ({data.zones.length})</option>
          {data.zones.map((z) => (
            <option key={z.zoneId} value={z.zoneCode}>
              {z.zoneName} ({z.guardSeverity})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by operational state"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[#17445b] bg-[#051422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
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
          className="rounded-lg border border-[#17445b] bg-[#051422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
        >
          <option value="tricity">Focus: Tricity Cluster</option>
          <option value="all">Focus: All Regions</option>
        </select>

        <button
          type="button"
          aria-pressed={showAmbulances}
          onClick={() => setShowAmbulances((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
            showAmbulances
              ? 'border-[#7ef2d4]/50 bg-[#073b34] text-[#7ef2d4]'
              : 'border-[#17445b] text-[#7fa0b3]'
          }`}
        >
          <Truck className="h-3.5 w-3.5" aria-hidden="true" />
          Ambulances ({filteredAmbulances.length})
        </button>
        <button
          type="button"
          aria-pressed={showHospitals}
          onClick={() => setShowHospitals((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
            showHospitals
              ? 'border-[#27e8f2]/50 bg-[#0e3f54] text-[#27e8f2]'
              : 'border-[#17445b] text-[#7fa0b3]'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          Hospitals ({filteredHospitals.length})
        </button>
        <button
          type="button"
          aria-pressed={showMissions}
          onClick={() => setShowMissions((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
            showMissions
              ? 'border-[#ff9aa6]/50 bg-[#3d1421] text-[#ff9aa6]'
              : 'border-[#17445b] text-[#7fa0b3]'
          }`}
        >
          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          Missions ({filteredMissions.length})
        </button>
      </div>

      <div className="mt-4">
        {viewMode === 'map' ? (
          <div className="lg-gis-shared-canvas h-[420px] rounded-xl border border-[#17445b]">
            <div ref={containerRef} className="h-full w-full" />
            {!mapReady && !mapError ? <Map3DLoadingOverlay /> : null}
            {mapError ? (
              <Map3DErrorBanner message={mapError} onSwitchToList={() => setViewMode('list')} />
            ) : null}

            <Map3DStyleSwitcher
              value={styleKey}
              onChange={setStyleKey}
              className="absolute top-3 left-3 z-10"
            />
            <Map3DCameraRail
              is3D={is3D}
              onToggle3D={toggle3D}
              onZoomIn={() => mapRef.current?.zoomIn({ duration: animDuration(250) })}
              onZoomOut={() => mapRef.current?.zoomOut({ duration: animDuration(250) })}
              onResetNorth={() =>
                mapRef.current?.easeTo({ bearing: 0, duration: animDuration(340) })
              }
              onResetView={() => mapRef.current && fitActiveBounds(mapRef.current)}
              className="absolute top-3 right-3 z-10"
            />

            {selected ? (
              <Map3DPopupCard
                kindLabel={selected.kind}
                title={
                  selected.kind === 'ambulance'
                    ? selected.item.vehicleCode
                    : selected.kind === 'hospital'
                      ? selected.item.name.replace(/\s*\[DEMO\]/i, '')
                      : selected.item.missionCode
                }
                onClose={() => setSelected(null)}
                className="absolute bottom-11 left-3 z-20 w-72 max-w-[calc(100%-56px)]"
                footerAction={
                  selected.kind === 'mission' && onInspectMission ? (
                    <button
                      type="button"
                      onClick={() => onInspectMission(selected.item.missionCode)}
                      className="w-full cursor-pointer rounded-lg border border-[#27e8f2]/40 bg-[#09283c] px-2.5 py-1.5 text-[11px] font-bold text-[#9cf4fa] hover:bg-[#0e3954]"
                    >
                      Scroll to Mission Timeline
                    </button>
                  ) : null
                }
              >
                {selected.kind === 'ambulance' ? (
                  <p className="text-[11px] text-[#c6dce8]">
                    {selected.item.operationalStatus} · {selected.item.trustnetState} ·{' '}
                    {selected.item.locationProvenance}
                  </p>
                ) : selected.kind === 'hospital' ? (
                  <p className="text-[11px] text-[#c6dce8]">
                    {selected.item.facilityCode} · {selected.item.capacityConfirmationState} ·{' '}
                    {selected.item.trustnetState}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#c6dce8]">
                    {selected.item.canonicalStage} · {formatEta(selected.item)}
                  </p>
                )}
              </Map3DPopupCard>
            ) : null}

            <Map3DFooterBar
              legend={[
                { label: 'Ambulances', color: SHARED_MARKER_PALETTE.ambulanceReady },
                { label: 'Hospitals', color: SHARED_MARKER_PALETTE.hospitalPrimary },
                { label: 'Missions', color: SHARED_MARKER_PALETTE.missionMedium },
              ]}
              unlocatedCount={geo.unlocated}
              provenanceText="SIMULATED_LOCATION · MapLibre GL 3D"
              className="absolute inset-x-3 bottom-2 z-10"
            />
          </div>
        ) : (
          <div className="max-h-[420px] space-y-2 overflow-y-auto rounded-xl border border-[#17445b] bg-[#051422] p-3 text-xs">
            {filteredMissions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelected({ kind: 'mission', item: m })}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#17445b] px-3 py-2 text-left hover:border-[#27e8f2]/50"
              >
                <span className="font-mono font-bold text-[#27e8f2]">{m.missionCode}</span>
                <span className="text-[#c6dce8]">{m.canonicalStage}</span>
                <span className="font-mono text-[10px] text-[#96b3c4]">{formatEta(m)}</span>
              </button>
            ))}
            {filteredAmbulances.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelected({ kind: 'ambulance', item: a })}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#17445b] px-3 py-2 text-left hover:border-[#7ef2d4]/50"
              >
                <span className="font-mono font-bold text-[#7ef2d4]">{a.vehicleCode}</span>
                <span className="text-[#c6dce8]">{a.operationalStatus}</span>
                <span className="font-mono text-[10px] text-[#96b3c4]">{a.trustnetState}</span>
              </button>
            ))}
            {filteredHospitals.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setSelected({ kind: 'hospital', item: h })}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#17445b] px-3 py-2 text-left hover:border-[#27e8f2]/50"
              >
                <span className="font-bold text-[#eaf7fc]">{h.name.replace(/\s*\[DEMO\]/i, '')}</span>
                <span className="font-mono text-[10px] text-[#96b3c4]">{h.capacityConfirmationState}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
