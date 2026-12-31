import 'maplibre-gl/dist/maplibre-gl.css';
import '../../styles/dispatcher-gis-map.css';
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Headset,
  Layers,
  List,
  Map as MapIcon,
  Siren,
  Stethoscope,
  Truck,
} from 'lucide-react';
import type { AdminEcosystemSummary } from '../../services/admin.service';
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
  EMPTY_FEATURE_COLLECTION,
  MAX_PITCH_3D,
  SHARED_MARKER_PALETTE,
  TRICITY_CENTER,
  animDuration,
  attachInteractiveCursorAndDismiss,
  easeCameraTilt,
  ensure3DBuildingsLayer,
  getStyleUrl,
  isValidCoord,
  loadMapLibre,
  useEscapeDismiss,
  type SharedMapStyleKey,
} from '../map/shared/map3dCore';
import { EntityInfoCard, type EntityStatusTone } from '../ui/entity-info-card';

interface AdminNetworkOverviewProps {
  summary: AdminEcosystemSummary;
  onNavigate: (
    section: 'hospitals' | 'ambulances' | 'dispatchers' | 'clinicians' | 'patient-services'
  ) => void;
}

type EntityKind = 'HOSPITAL' | 'AMBULANCE' | 'MISSION';

const TRICITY_ADMIN_ZOOM = 10.6;

interface SelectedNode {
  kind: EntityKind;
  title: string;
  code: string;
  status: string;
  trustnet?: string;
  coords: string;
  hasValidCoords: boolean;
  targetSection: 'hospitals' | 'ambulances' | 'patient-services';
}

const SRC = {
  hospitals: 'lg-admin-hospitals',
  ambulances: 'lg-admin-ambulances',
  missions: 'lg-admin-missions',
} as const;

const INTERACTIVE_LAYERS = [
  'lg-adm-hosp-points',
  'lg-adm-amb-points',
  'lg-adm-mis-points',
  'lg-adm-amb-clusters',
  'lg-adm-mis-clusters',
] as const;

export function AdminNetworkOverview({ summary, onNavigate }: AdminNetworkOverviewProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [styleKey, setStyleKey] = useState<SharedMapStyleKey>('vector_dark');
  const [is3D, setIs3D] = useState(true);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showAmbulances, setShowAmbulances] = useState(true);
  const [showMissions, setShowMissions] = useState(true);
  const [selected, setSelected] = useState<SelectedNode | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;

  const { network, counts } = summary;

  // Build real GeoJSON feature collections strictly from valid coordinates
  const geo = useMemo(() => {
    const hospitalFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
    const ambulanceFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
    const missionFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
    const listItems: SelectedNode[] = [];
    let unlocated = 0;

    for (const h of network.hospitals) {
      const valid = isValidCoord(h.latitude, h.longitude);
      const cleanName = h.name.replace(/\s*\[DEMO\]/gi, '');
      const coordsText = valid
        ? `${h.latitude!.toFixed(4)}, ${h.longitude!.toFixed(4)} (stored/synthetic)`
        : 'Coordinates unavailable';
      if (!valid) unlocated += 1;

      listItems.push({
        kind: 'HOSPITAL',
        title: cleanName,
        code: h.facility_code,
        status: h.operating_status,
        trustnet: h.trustnet_status,
        coords: coordsText,
        hasValidCoords: valid,
        targetSection: 'hospitals',
      });

      if (valid) {
        hospitalFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [h.longitude!, h.latitude!] },
          properties: {
            kind: 'HOSPITAL',
            title: cleanName,
            code: h.facility_code,
            status: h.operating_status,
            trustnet: h.trustnet_status ?? '',
            coords: coordsText,
          },
        });
      }
    }

    for (const a of network.ambulances) {
      const valid = isValidCoord(a.latitude, a.longitude);
      const coordsText = valid
        ? `${a.latitude!.toFixed(4)}, ${a.longitude!.toFixed(4)} (stored/sim)`
        : 'Coordinates unavailable';
      if (!valid) unlocated += 1;

      listItems.push({
        kind: 'AMBULANCE',
        title: `${a.vehicle_code} (${a.type_code})`,
        code: a.registration_reference,
        status: a.operational_status,
        trustnet: a.trustnet_status,
        coords: coordsText,
        hasValidCoords: valid,
        targetSection: 'ambulances',
      });

      if (valid) {
        ambulanceFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [a.longitude!, a.latitude!] },
          properties: {
            kind: 'AMBULANCE',
            title: `${a.vehicle_code} (${a.type_code})`,
            code: a.registration_reference,
            status: a.operational_status,
            trustnet: a.trustnet_status ?? '',
            coords: coordsText,
          },
        });
      }
    }

    for (const m of network.activeMissions) {
      const valid = isValidCoord(m.latitude, m.longitude);
      const cleanLoc = m.location_label
        ? m.location_label.replace(/\s*\[DEMO\]/gi, '')
        : 'Active Mission';
      const coordsText = valid
        ? `${m.latitude!.toFixed(4)}, ${m.longitude!.toFixed(4)} (${m.location_source ?? 'synthetic'})`
        : 'Landmark only';
      if (!valid) unlocated += 1;

      listItems.push({
        kind: 'MISSION',
        title: m.mission_code,
        code: m.current_state,
        status: cleanLoc,
        coords: coordsText,
        hasValidCoords: valid,
        targetSection: 'patient-services',
      });

      if (valid) {
        missionFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [m.longitude!, m.latitude!] },
          properties: {
            kind: 'MISSION',
            title: m.mission_code,
            code: m.current_state,
            status: cleanLoc,
            trustnet: '',
            coords: coordsText,
          },
        });
      }
    }

    return {
      hospitals: { type: 'FeatureCollection', features: hospitalFeatures } as GeoJSON.FeatureCollection,
      ambulances: { type: 'FeatureCollection', features: ambulanceFeatures } as GeoJSON.FeatureCollection,
      missions: { type: 'FeatureCollection', features: missionFeatures } as GeoJSON.FeatureCollection,
      listItems,
      unlocated,
    };
  }, [network]);

  const filteredList = useMemo(
    () =>
      geo.listItems.filter(
        (n) =>
          (n.kind === 'HOSPITAL' && showHospitals) ||
          (n.kind === 'AMBULANCE' && showAmbulances) ||
          (n.kind === 'MISSION' && showMissions)
      ),
    [geo.listItems, showHospitals, showAmbulances, showMissions]
  );

  const syncSources = useCallback(
    (map: MapLibreMap) => {
      const hSrc = map.getSource(SRC.hospitals) as GeoJSONSource | undefined;
      const aSrc = map.getSource(SRC.ambulances) as GeoJSONSource | undefined;
      const mSrc = map.getSource(SRC.missions) as GeoJSONSource | undefined;
      hSrc?.setData(showHospitals ? geo.hospitals : EMPTY_FEATURE_COLLECTION);
      aSrc?.setData(showAmbulances ? geo.ambulances : EMPTY_FEATURE_COLLECTION);
      mSrc?.setData(showMissions ? geo.missions : EMPTY_FEATURE_COLLECTION);
    },
    [geo, showHospitals, showAmbulances, showMissions]
  );

  const syncSourcesRef = useRef(syncSources);
  syncSourcesRef.current = syncSources;

  const registerLayers = useCallback((map: MapLibreMap) => {
    ensure3DBuildingsLayer(map, 'lg-admin-3d-buildings');

    if (!map.getSource(SRC.missions)) {
      map.addSource(SRC.missions, {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
        cluster: true,
        clusterMaxZoom: 13,
        clusterRadius: 40,
      });
    }
    if (!map.getSource(SRC.ambulances)) {
      map.addSource(SRC.ambulances, {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
        cluster: true,
        clusterMaxZoom: 12,
        clusterRadius: 38,
      });
    }
    if (!map.getSource(SRC.hospitals)) {
      map.addSource(SRC.hospitals, { type: 'geojson', data: EMPTY_FEATURE_COLLECTION });
    }

    if (!map.getLayer('lg-adm-mis-clusters')) {
      map.addLayer({
        id: 'lg-adm-mis-clusters',
        type: 'circle',
        source: SRC.missions,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#c81e36',
          'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 30, 22],
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(255, 154, 166, 0.65)',
          'circle-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'lg-adm-mis-cluster-count',
        type: 'symbol',
        source: SRC.missions,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-size': 10,
        },
        paint: { 'text-color': '#ffffff' },
      });
      map.addLayer({
        id: 'lg-adm-mis-points',
        type: 'circle',
        source: SRC.missions,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': SHARED_MARKER_PALETTE.missionStandard,
          'circle-radius': 6,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!map.getLayer('lg-adm-amb-clusters')) {
      map.addLayer({
        id: 'lg-adm-amb-clusters',
        type: 'circle',
        source: SRC.ambulances,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#059669',
          'circle-radius': ['step', ['get', 'point_count'], 13, 10, 17, 25, 21],
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(126, 242, 212, 0.7)',
          'circle-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'lg-adm-amb-cluster-count',
        type: 'symbol',
        source: SRC.ambulances,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-size': 10,
        },
        paint: { 'text-color': '#ffffff' },
      });
      map.addLayer({
        id: 'lg-adm-amb-points',
        type: 'circle',
        source: SRC.ambulances,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'match',
            ['get', 'status'],
            'OUT_OF_SERVICE',
            SHARED_MARKER_PALETTE.ambulanceWarn,
            'SUSPENDED',
            SHARED_MARKER_PALETTE.ambulanceWarn,
            SHARED_MARKER_PALETTE.ambulanceReady,
          ],
          'circle-radius': 6.5,
          'circle-stroke-width': 2,
          'circle-stroke-color': SHARED_MARKER_PALETTE.haloDark,
        },
      });
    }

    if (!map.getLayer('lg-adm-hosp-halo')) {
      map.addLayer({
        id: 'lg-adm-hosp-halo',
        type: 'circle',
        source: SRC.hospitals,
        paint: {
          'circle-color': SHARED_MARKER_PALETTE.hospitalPrimary,
          'circle-radius': 14,
          'circle-opacity': 0.18,
        },
      });
      map.addLayer({
        id: 'lg-adm-hosp-points',
        type: 'circle',
        source: SRC.hospitals,
        paint: {
          'circle-color': SHARED_MARKER_PALETTE.hospitalPrimary,
          'circle-radius': 7.5,
          'circle-stroke-width': 2.2,
          'circle-stroke-color': SHARED_MARKER_PALETTE.haloDark,
        },
      });
      map.addLayer({
        id: 'lg-adm-hosp-labels',
        type: 'symbol',
        source: SRC.hospitals,
        minzoom: 11,
        layout: {
          'text-field': ['get', 'code'],
          'text-size': 9.5,
          'text-offset': [0, 1.35],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': '#d9f6fb',
          'text-halo-color': SHARED_MARKER_PALETTE.haloDark,
          'text-halo-width': 1.5,
        },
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
          zoom: TRICITY_ADMIN_ZOOM,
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

        instance.on('load', () => {
          if (cancelled || !instance) return;
          registerLayers(instance);
          syncSourcesRef.current(instance);
          setMapReady(true);
        });

        instance.on('error', (evt) => {
          if (!cancelled && evt?.error && !mapRef.current?.isStyleLoaded()) {
            setMapError('3D basemap tiles unavailable. Switch to List View or try Dark Ops.');
          }
        });

        const handlePointClick = (
          e: MapLayerMouseEvent,
          targetSection: SelectedNode['targetSection']
        ) => {
          const feat = e.features?.[0];
          if (!feat) return;
          const props = feat.properties ?? {};
          setSelected({
            kind: (props['kind'] as EntityKind) ?? 'HOSPITAL',
            title: String(props['title'] ?? ''),
            code: String(props['code'] ?? ''),
            status: String(props['status'] ?? ''),
            trustnet: props['trustnet'] ? String(props['trustnet']) : undefined,
            coords: String(props['coords'] ?? ''),
            hasValidCoords: true,
            targetSection,
          });
          if (feat.geometry.type === 'Point' && instance) {
            const coords = feat.geometry.coordinates.slice(0, 2) as [number, number];
            instance.easeTo({
              center: coords,
              zoom: Math.max(instance.getZoom(), 12.2),
              duration: animDuration(480),
            });
          }
        };

        const zoomCluster = (layerId: string, sourceId: string) => {
          instance?.on('click', layerId, (e: MapLayerMouseEvent) => {
            if (!instance) return;
            const feat = e.features?.[0];
            if (!feat || feat.geometry.type !== 'Point') return;
            const clusterId = Number(feat.properties?.['cluster_id']);
            const coords = feat.geometry.coordinates.slice(0, 2) as [number, number];
            const src = instance.getSource(sourceId) as GeoJSONSource | undefined;
            if (!src || !Number.isFinite(clusterId)) return;
            src
              .getClusterExpansionZoom(clusterId)
              .then((expansionZoom: number) => {
                instance?.easeTo({
                  center: coords,
                  zoom: expansionZoom,
                  duration: animDuration(420),
                });
              })
              .catch(() => {});
          });
        };

        instance.on('click', 'lg-adm-hosp-points', (e) => handlePointClick(e, 'hospitals'));
        instance.on('click', 'lg-adm-amb-points', (e) => handlePointClick(e, 'ambulances'));
        instance.on('click', 'lg-adm-mis-points', (e) => handlePointClick(e, 'patient-services'));
        zoomCluster('lg-adm-amb-clusters', SRC.ambulances);
        zoomCluster('lg-adm-mis-clusters', SRC.missions);

        attachInteractiveCursorAndDismiss(instance, INTERACTIVE_LAYERS, () => setSelected(null));
      })
      .catch(() => {
        if (!cancelled) {
          setMapError('WebGL 3D map engine could not initialize. Use List View instead.');
        }
      });

    return () => {
      cancelled = true;
      ro?.disconnect();
      instance?.remove();
      mapRef.current = null;
    };
  }, [viewMode, styleKey, registerLayers]);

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

  const resetCamera = () => {
    mapRef.current?.easeTo({
      center: TRICITY_CENTER,
      zoom: TRICITY_ADMIN_ZOOM,
      pitch: is3D ? DEFAULT_PITCH_3D : 0,
      bearing: is3D ? DEFAULT_BEARING_3D : 0,
      duration: animDuration(520),
    });
  };

  return (
    <section className="lg-admin-panel-glow relative flex min-w-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
            Tricity 3D Healthcare Command Map
          </h2>
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            SYNTHETIC / STORED COORDS
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5"
            role="group"
            aria-label="Toggle map layers"
          >
            <Layers className="ml-1.5 mr-0.5 h-3 w-3 text-[#8eb0c3]" aria-hidden="true" />
            <button
              type="button"
              aria-pressed={showHospitals}
              onClick={() => setShowHospitals((v) => !v)}
              className={`cursor-pointer rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                showHospitals
                  ? 'bg-[#0e3f54] text-[#27e8f2]'
                  : 'text-[#6f92a6] line-through opacity-70 hover:text-[#a9c2d0]'
              }`}
            >
              Hospitals ({geo.hospitals.features.length})
            </button>
            <button
              type="button"
              aria-pressed={showAmbulances}
              onClick={() => setShowAmbulances((v) => !v)}
              className={`cursor-pointer rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                showAmbulances
                  ? 'bg-[#073b34] text-[#7ef2d4]'
                  : 'text-[#6f92a6] line-through opacity-70 hover:text-[#a9c2d0]'
              }`}
            >
              Units ({geo.ambulances.features.length})
            </button>
            <button
              type="button"
              aria-pressed={showMissions}
              onClick={() => setShowMissions((v) => !v)}
              className={`cursor-pointer rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                showMissions
                  ? 'bg-[#3d1421] text-[#ff9aa6]'
                  : 'text-[#6f92a6] line-through opacity-70 hover:text-[#a9c2d0]'
              }`}
            >
              Missions ({geo.missions.features.length})
            </button>
          </div>

          <div
            className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5"
            role="tablist"
            aria-label="Network view mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'map'}
              onClick={() => setViewMode('map')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                viewMode === 'map' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0]'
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
                viewMode === 'list' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0]'
              }`}
            >
              <List className="h-3 w-3" aria-hidden="true" />
              List
            </button>
          </div>
        </div>
      </div>

      <div className="grid min-w-0 flex-1 xl:grid-cols-[minmax(0,1fr)_248px]">
        {viewMode === 'list' ? (
          <div className="max-h-[400px] space-y-2 overflow-y-auto p-4 text-xs">
            {filteredList.length === 0 ? (
              <p className="text-[#96b3c4]">No entities match active layers.</p>
            ) : (
              filteredList.map((n, idx) => (
                <button
                  key={`${n.kind}-${n.code}-${idx}`}
                  type="button"
                  onClick={() => setSelected(n)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2 text-left transition-colors hover:border-[#27e8f2]/55"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#eaf7fc]">{n.title}</p>
                    <p className="font-mono text-[10px] text-[#96b3c4]">{n.coords}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#27e8f2]">{n.kind}</span>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="lg-gis-shared-canvas min-h-[390px]">
            <div ref={containerRef} className="h-full min-h-[390px] w-full" />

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
              onResetView={resetCamera}
              className="absolute top-3 right-3 z-10"
            />

            {selected ? (
              <Map3DPopupCard
                kindLabel={selected.kind}
                kindIcon={
                  selected.kind === 'HOSPITAL' ? (
                    <Building2 className="h-3 w-3" aria-hidden="true" />
                  ) : selected.kind === 'AMBULANCE' ? (
                    <Truck className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Siren className="h-3 w-3" aria-hidden="true" />
                  )
                }
                title={selected.title}
                subtitle={selected.code}
                onClose={() => setSelected(null)}
                className="absolute bottom-11 left-3 z-20 w-72 max-w-[calc(100%-56px)]"
                footerAction={
                  <button
                    type="button"
                    onClick={() => onNavigate(selected.targetSection)}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#27e8f2]/40 bg-[#09283c] px-2.5 py-1.5 text-[11px] font-semibold text-[#9cf4fa] transition-colors hover:bg-[#0e3954]"
                  >
                    <span>Open in Management</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                }
              >
                <div className="space-y-0.5 text-[11px]">
                  <p className="text-[#c6dce8]">
                    <span className="text-[#8eb0c3]">Status:</span> {selected.status}
                  </p>
                  {selected.trustnet ? (
                    <p className="text-[#7ef2d4]">
                      <span className="text-[#8eb0c3]">TRUSTNET:</span> {selected.trustnet}
                    </p>
                  ) : null}
                  <p className="font-mono text-[9.5px] text-[#ffd38f]">{selected.coords}</p>
                </div>
              </Map3DPopupCard>
            ) : null}

            <Map3DFooterBar
              legend={[
                { label: 'Hospitals', color: SHARED_MARKER_PALETTE.hospitalPrimary },
                { label: 'Ambulances', color: SHARED_MARKER_PALETTE.ambulanceReady },
                { label: 'Missions', color: SHARED_MARKER_PALETTE.missionStandard },
              ]}
              unlocatedCount={geo.unlocated}
              provenanceText="Real Lat/Lng · MapLibre GL 3D · Not Live GPS"
              className="absolute inset-x-3 bottom-2 z-10"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 border-t border-[#17445b]/80 bg-[#051a2a]/85 p-3 xl:grid-cols-1 xl:border-t-0 xl:border-l">
          {[
            {
              label: 'Hospitals',
              val: counts.hospitals,
              sub: `${counts.organizations} orgs total`,
              target: 'hospitals' as const,
              icon: <Building2 className="h-4 w-4" />,
              iconBg: 'border-[#27e8f2]/40 bg-[#083044] text-[#27e8f2]',
              statusTone: 'info' as EntityStatusTone,
              verified: true,
            },
            {
              label: 'Ambulances',
              val: counts.ambulances,
              sub: `${network.zones.length} zones`,
              target: 'ambulances' as const,
              icon: <Truck className="h-4 w-4" />,
              iconBg: 'border-[#00c99a]/40 bg-[#062d28] text-[#7ef2d4]',
              statusTone: 'healthy' as EntityStatusTone,
              verified: false,
            },
            {
              label: 'Dispatch Centres',
              val: network.dispatchCentres.length,
              sub: 'Coordination orgs',
              target: 'dispatchers' as const,
              icon: <Headset className="h-4 w-4" />,
              iconBg: 'border-[#7c5cfc]/40 bg-[#1d1940] text-[#c4b5fd]',
              statusTone: 'info' as EntityStatusTone,
              verified: true,
            },
            {
              label: 'Clinicians',
              val: counts.clinicians,
              sub: 'Registered profiles',
              target: 'clinicians' as const,
              icon: <Stethoscope className="h-4 w-4" />,
              iconBg: 'border-[#ffb547]/40 bg-[#2a2112] text-[#ffd38f]',
              statusTone: 'warning' as EntityStatusTone,
              verified: false,
            },
          ].map((c) => (
            <EntityInfoCard
              key={c.label}
              label={c.label}
              value={c.val}
              subtitle={c.sub}
              icon={c.icon}
              iconContainerClassName={`h-8 w-8 rounded-lg ${c.iconBg}`}
              statusTone={c.statusTone}
              verified={c.verified}
              onClick={() => onNavigate(c.target)}
              className="p-2.5"
            />
          ))}
        </div>
      </div>
    </section>
  );
}
