import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import '../../styles/dispatcher-gis-map.css';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Filter,
  Layers,
  List,
  LocateFixed,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent,
} from 'maplibre-gl';
import type {
  CommandCentreMapData,
  MapAmbulance,
  MapHospital,
  MapMission,
} from '../../services/command-centre.service';
import { formatIstDateTime } from '../../utils/datetime';
import {
  DEFAULT_GIS_FILTERS,
  MAP_STYLE_OPTIONS,
  TRICITY_DEFAULT_CENTER,
  TRICITY_DEFAULT_ZOOM,
  buildAmbulancesGeoJson,
  buildAssignedRouteGeoJson,
  buildHospitalsGeoJson,
  buildMissionsGeoJson,
  buildZonesGeoJson,
  computeBounds,
  countActiveFilters,
  filterAmbulances,
  filterHospitals,
  filterMissions,
  validLngLat,
  type GisMapFilters,
  type IncidentFilterMode,
  type MapStyleKey,
} from './gisMapHelpers';

interface DispatcherDarkMapPanelProps {
  mapData: CommandCentreMapData;
  selectedMission: MapMission | null;
  onSelectMission: (mission: MapMission) => void;
}

type SelectedPin =
  | { kind: 'mission'; item: MapMission }
  | { kind: 'ambulance'; item: MapAmbulance }
  | { kind: 'hospital'; item: MapHospital }
  | { kind: 'cluster'; items: MapMission[]; lngLat: [number, number] };

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

const SOURCE_IDS = {
  zones: 'lg-zones',
  zoneLabels: 'lg-zone-labels',
  route: 'lg-assigned-route',
  hospitals: 'lg-hospitals',
  ambulances: 'lg-ambulances',
  missions: 'lg-missions',
} as const;

function registerGisSourcesAndLayers(map: MapLibreMap) {
  if (!map.getSource(SOURCE_IDS.zones)) {
    map.addSource(SOURCE_IDS.zones, { type: 'geojson', data: EMPTY_FC });
  }
  if (!map.getSource(SOURCE_IDS.zoneLabels)) {
    map.addSource(SOURCE_IDS.zoneLabels, { type: 'geojson', data: EMPTY_FC });
  }
  if (!map.getSource(SOURCE_IDS.route)) {
    map.addSource(SOURCE_IDS.route, { type: 'geojson', data: EMPTY_FC });
  }
  if (!map.getSource(SOURCE_IDS.hospitals)) {
    map.addSource(SOURCE_IDS.hospitals, { type: 'geojson', data: EMPTY_FC });
  }
  if (!map.getSource(SOURCE_IDS.ambulances)) {
    map.addSource(SOURCE_IDS.ambulances, {
      type: 'geojson',
      data: EMPTY_FC,
      cluster: true,
      clusterMaxZoom: 13.5,
      clusterRadius: 34,
    });
  }
  if (!map.getSource(SOURCE_IDS.missions)) {
    map.addSource(SOURCE_IDS.missions, {
      type: 'geojson',
      data: EMPTY_FC,
      cluster: true,
      clusterMaxZoom: 14,
      clusterRadius: 46,
      clusterProperties: {
        escalatedCount: ['+', ['get', 'escalated']],
        unassignedCount: ['+', ['-', 1, ['get', 'assigned']]],
      },
    });
  }

  // Layer C — Subtle District Zone Envelopes
  if (!map.getLayer('lg-zones-fill')) {
    map.addLayer({
      id: 'lg-zones-fill',
      type: 'fill',
      source: SOURCE_IDS.zones,
      paint: {
        'fill-color': [
          'match',
          ['get', 'guardSeverity'],
          'CRITICAL_GAP',
          '#ef4444',
          'WARNING',
          '#f59e0b',
          '#0ea5b7',
        ],
        'fill-opacity': 0.045,
      },
    });
  }
  if (!map.getLayer('lg-zones-line')) {
    map.addLayer({
      id: 'lg-zones-line',
      type: 'line',
      source: SOURCE_IDS.zones,
      paint: {
        'line-color': [
          'match',
          ['get', 'guardSeverity'],
          'CRITICAL_GAP',
          'rgba(239,68,68,0.45)',
          'WARNING',
          'rgba(245,158,11,0.4)',
          'rgba(39,199,217,0.32)',
        ],
        'line-width': 1.2,
        'line-dasharray': [4, 3],
      },
    });
  }
  if (!map.getLayer('lg-zone-labels-text')) {
    map.addLayer({
      id: 'lg-zone-labels-text',
      type: 'symbol',
      source: SOURCE_IDS.zoneLabels,
      minzoom: 9.5,
      layout: {
        'text-field': ['get', 'zoneName'],
        'text-size': 10,
        'text-letter-spacing': 0.14,
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': 'rgba(186, 224, 236, 0.72)',
        'text-halo-color': 'rgba(5, 16, 28, 0.85)',
        'text-halo-width': 1.4,
      },
    });
  }

  // Layer D — Straight-Line Assigned Vector Link (clearly distinct from roads)
  if (!map.getLayer('lg-route-glow')) {
    map.addLayer({
      id: 'lg-route-glow',
      type: 'line',
      source: SOURCE_IDS.route,
      paint: {
        'line-color': 'rgba(34, 211, 238, 0.28)',
        'line-width': 6,
      },
    });
  }
  if (!map.getLayer('lg-route-line')) {
    map.addLayer({
      id: 'lg-route-line',
      type: 'line',
      source: SOURCE_IDS.route,
      paint: {
        'line-color': '#22d3ee',
        'line-width': 2.2,
        'line-dasharray': [3, 2],
      },
    });
  }

  // Layer D — Hospitals (unclustered crisp medical H badge)
  if (!map.getLayer('lg-hospitals-circle')) {
    map.addLayer({
      id: 'lg-hospitals-circle',
      type: 'circle',
      source: SOURCE_IDS.hospitals,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 9.5, 14, 12],
        'circle-color': '#082633',
        'circle-stroke-width': 2,
        'circle-stroke-color': [
          'case',
          ['==', ['get', 'verified'], 1],
          '#10b981',
          '#f59e0b',
        ],
      },
    });
  }
  if (!map.getLayer('lg-hospitals-h')) {
    map.addLayer({
      id: 'lg-hospitals-h',
      type: 'symbol',
      source: SOURCE_IDS.hospitals,
      layout: {
        'text-field': 'H',
        'text-size': 10.5,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': '#e6fffb',
      },
    });
  }
  if (!map.getLayer('lg-hospitals-label')) {
    map.addLayer({
      id: 'lg-hospitals-label',
      type: 'symbol',
      source: SOURCE_IDS.hospitals,
      minzoom: 11.4,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': 10,
        'text-offset': [0, 1.65],
        'text-anchor': 'top',
        'text-max-width': 11,
        'text-optional': true,
      },
      paint: {
        'text-color': '#b7f5e2',
        'text-halo-color': 'rgba(5, 16, 28, 0.92)',
        'text-halo-width': 1.4,
      },
    });
  }

  // Layer D — Ambulances (clustered fleet circles + individual unit markers)
  if (!map.getLayer('lg-amb-clusters')) {
    map.addLayer({
      id: 'lg-amb-clusters',
      type: 'circle',
      source: SOURCE_IDS.ambulances,
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 12, 8, 14, 20, 17],
        'circle-color': 'rgba(6, 40, 56, 0.92)',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#22d3ee',
      },
    });
  }
  if (!map.getLayer('lg-amb-cluster-count')) {
    map.addLayer({
      id: 'lg-amb-cluster-count',
      type: 'symbol',
      source: SOURCE_IDS.ambulances,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['concat', ['to-string', ['get', 'point_count']], 'A'],
        'text-size': 9.5,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': '#a5f3fc',
      },
    });
  }
  if (!map.getLayer('lg-amb-point')) {
    map.addLayer({
      id: 'lg-amb-point',
      type: 'circle',
      source: SOURCE_IDS.ambulances,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 7.5],
        'circle-color': [
          'match',
          ['get', 'bucket'],
          'available',
          '#10b981',
          'assigned',
          '#22d3ee',
          'unavailable',
          '#ef4444',
          '#f59e0b',
        ],
        'circle-stroke-width': 1.8,
        'circle-stroke-color': '#051624',
      },
    });
  }
  if (!map.getLayer('lg-amb-label')) {
    map.addLayer({
      id: 'lg-amb-label',
      type: 'symbol',
      source: SOURCE_IDS.ambulances,
      filter: ['!', ['has', 'point_count']],
      minzoom: 13.4,
      layout: {
        'text-field': ['get', 'vehicleCode'],
        'text-size': 9.5,
        'text-offset': [0, 1.3],
        'text-anchor': 'top',
        'text-optional': true,
      },
      paint: {
        'text-color': '#a5f3fc',
        'text-halo-color': 'rgba(5, 16, 28, 0.9)',
        'text-halo-width': 1.2,
      },
    });
  }

  // Layer D — Incidents (clustered by density + escalated count ring)
  if (!map.getLayer('lg-mis-clusters')) {
    map.addLayer({
      id: 'lg-mis-clusters',
      type: 'circle',
      source: SOURCE_IDS.missions,
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 25, 24],
        'circle-color': [
          'case',
          ['>', ['get', 'escalatedCount'], 0],
          'rgba(127, 29, 29, 0.92)',
          'rgba(120, 53, 15, 0.9)',
        ],
        'circle-stroke-width': 2.2,
        'circle-stroke-color': [
          'case',
          ['>', ['get', 'escalatedCount'], 0],
          '#f87171',
          '#fbbf24',
        ],
      },
    });
  }
  if (!map.getLayer('lg-mis-cluster-count')) {
    map.addLayer({
      id: 'lg-mis-cluster-count',
      type: 'symbol',
      source: SOURCE_IDS.missions,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-size': 11,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': '#ffffff',
      },
    });
  }
  // Restrained focus halo for selected incident only
  if (!map.getLayer('lg-mis-selected-ring')) {
    map.addLayer({
      id: 'lg-mis-selected-ring',
      type: 'circle',
      source: SOURCE_IDS.missions,
      filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'selected'], 1]],
      paint: {
        'circle-radius': 18,
        'circle-color': 'rgba(34, 211, 238, 0.16)',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#22d3ee',
      },
    });
  }
  if (!map.getLayer('lg-mis-point')) {
    map.addLayer({
      id: 'lg-mis-point',
      type: 'circle',
      source: SOURCE_IDS.missions,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-radius': [
          'case',
          ['==', ['get', 'selected'], 1],
          8.5,
          ['==', ['get', 'escalated'], 1],
          7,
          5.8,
        ],
        'circle-color': [
          'match',
          ['get', 'severity'],
          'CRITICAL',
          '#ef4444',
          'HIGH',
          '#f97316',
          'MEDIUM',
          '#f59e0b',
          '#38bdf8',
        ],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
      },
    });
  }
  if (!map.getLayer('lg-mis-label')) {
    map.addLayer({
      id: 'lg-mis-label',
      type: 'symbol',
      source: SOURCE_IDS.missions,
      filter: [
        'all',
        ['!', ['has', 'point_count']],
        ['any', ['==', ['get', 'selected'], 1], ['>=', ['zoom'], 13.5]],
      ],
      layout: {
        'text-field': ['get', 'missionCode'],
        'text-size': 10,
        'text-offset': [0, -1.55],
        'text-anchor': 'bottom',
        'text-optional': true,
      },
      paint: {
        'text-color': '#f8fafc',
        'text-halo-color': 'rgba(5, 16, 28, 0.94)',
        'text-halo-width': 1.5,
      },
    });
  }
}

export function DispatcherDarkMapPanel({
  mapData,
  selectedMission,
  onSelectMission,
}: DispatcherDarkMapPanelProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [styleKey, setStyleKey] = useState<MapStyleKey>('dark_ops');
  const [showMissions, setShowMissions] = useState(true);
  const [showAmbulances, setShowAmbulances] = useState(true);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [showLegend, setShowLegend] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [filters, setFilters] = useState<GisMapFilters>(DEFAULT_GIS_FILTERS);
  const [pinDetail, setPinDetail] = useState<SelectedPin | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(TRICITY_DEFAULT_ZOOM);
  const [mapReady, setMapReady] = useState(false);
  const [tileError, setTileError] = useState<string | null>(null);

  const wrapperRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const dataRef = useRef({ mapData, missions: mapData.missions, ambulances: mapData.ambulances, hospitals: mapData.hospitals });

  // Unified filtered datasets derived strictly from the single DB mapData source
  const filteredMissions = useMemo(
    () => (showMissions ? filterMissions(mapData.missions, filters) : []),
    [mapData.missions, showMissions, filters]
  );
  const filteredAmbulances = useMemo(
    () => (showAmbulances ? filterAmbulances(mapData.ambulances, filters) : []),
    [mapData.ambulances, showAmbulances, filters]
  );
  const filteredHospitals = useMemo(
    () => (showHospitals ? filterHospitals(mapData.hospitals, filters) : []),
    [mapData.hospitals, showHospitals, filters]
  );

  const missionsGeoJson = useMemo(
    () => buildMissionsGeoJson(filteredMissions, selectedMission?.id ?? null),
    [filteredMissions, selectedMission?.id]
  );
  const ambulancesGeoJson = useMemo(
    () => buildAmbulancesGeoJson(filteredAmbulances),
    [filteredAmbulances]
  );
  const hospitalsGeoJson = useMemo(
    () => buildHospitalsGeoJson(filteredHospitals),
    [filteredHospitals]
  );
  const zonesGeoJson = useMemo(
    () =>
      showZones
        ? buildZonesGeoJson(mapData)
        : { polygons: EMPTY_FC as GeoJSON.FeatureCollection<GeoJSON.Polygon>, labels: EMPTY_FC as GeoJSON.FeatureCollection<GeoJSON.Point> },
    [mapData, showZones]
  );
  const routeGeoJson = useMemo(
    () => buildAssignedRouteGeoJson(selectedMission, mapData.ambulances),
    [selectedMission, mapData.ambulances]
  );

  dataRef.current = {
    mapData,
    missions: filteredMissions,
    ambulances: filteredAmbulances,
    hospitals: filteredHospitals,
  };

  const syncAllSources = useCallback(
    (map: MapLibreMap) => {
      const set = (id: string, fc: GeoJSON.FeatureCollection) => {
        const src = map.getSource(id) as GeoJSONSource | undefined;
        if (src) src.setData(fc);
      };
      set(SOURCE_IDS.zones, zonesGeoJson.polygons);
      set(SOURCE_IDS.zoneLabels, zonesGeoJson.labels);
      set(SOURCE_IDS.route, routeGeoJson);
      set(SOURCE_IDS.hospitals, hospitalsGeoJson);
      set(SOURCE_IDS.ambulances, ambulancesGeoJson);
      set(SOURCE_IDS.missions, missionsGeoJson);
    },
    [zonesGeoJson, routeGeoJson, hospitalsGeoJson, ambulancesGeoJson, missionsGeoJson]
  );

  const activeStyleUrl =
    MAP_STYLE_OPTIONS.find((s) => s.key === styleKey)?.url ?? MAP_STYLE_OPTIONS[0]!.url;

  const fitRegionalBounds = useCallback((map: MapLibreMap) => {
    const pts: Array<[number, number]> = [];
    for (const m of dataRef.current.missions) {
      const c = validLngLat(m.latitude, m.longitude);
      if (c) pts.push(c);
    }
    for (const h of dataRef.current.hospitals) {
      const c = validLngLat(h.latitude, h.longitude);
      if (c) pts.push(c);
    }
    const b = computeBounds(pts);
    if (b) {
      map.fitBounds(b, { padding: 54, maxZoom: 12.6, duration: 450 });
    } else {
      map.easeTo({ center: TRICITY_DEFAULT_CENTER, zoom: TRICITY_DEFAULT_ZOOM, duration: 450 });
    }
  }, []);

  // Initialize MapLibre GL JS instance cleanly once per viewMode === 'map'
  useEffect(() => {
    if (viewMode !== 'map' || !containerRef.current) return;
    let cancelled = false;
    let instance: MapLibreMap | null = null;

    setTileError(null);
    setMapReady(false);

    import('maplibre-gl')
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const maplibregl = mod;
        if (typeof maplibregl.setWorkerUrl === 'function') {
          maplibregl.setWorkerUrl(maplibreWorkerUrl);
        }
        instance = new maplibregl.Map({
          container: containerRef.current,
          style: activeStyleUrl,
          center: TRICITY_DEFAULT_CENTER,
          zoom: TRICITY_DEFAULT_ZOOM,
          attributionControl: { compact: true },
          dragRotate: true,
          pitchWithRotate: false,
        });
        mapRef.current = instance;

        const wireLayersAndEvents = (m: MapLibreMap) => {
          registerGisSourcesAndLayers(m);
          syncAllSources(m);
          setMapReady(true);
        };

        instance.on('load', () => {
          if (cancelled || !instance) return;
          wireLayersAndEvents(instance);
          fitRegionalBounds(instance);
        });

        instance.on('zoomend', () => {
          if (!instance) return;
          setCurrentZoom(Number(instance.getZoom().toFixed(1)));
        });

        instance.on('error', (evt) => {
          if (!cancelled && evt?.error) {
            setTileError('Vector basemap tiles temporarily unavailable. Switch to List View or retry.');
          }
        });

        // Click: Incident Cluster → zoom in or show accessible incident list popover
        instance.on('click', 'lg-mis-clusters', (e: MapLayerMouseEvent) => {
          if (!instance) return;
          const feat = e.features?.[0];
          if (!feat || feat.geometry.type !== 'Point') return;
          const clusterId = Number(feat.properties?.['cluster_id']);
          const coords = feat.geometry.coordinates.slice(0, 2) as [number, number];
          const src = instance.getSource(SOURCE_IDS.missions) as GeoJSONSource | undefined;
          if (!src || Number.isNaN(clusterId)) return;

          src
            .getClusterLeaves(clusterId, 40, 0)
            .then((leaves) => {
              const ids = new Set(leaves.map((l) => String(l.properties?.['id'] ?? '')));
              const items = dataRef.current.missions.filter((m) => ids.has(m.id));
              const zoomNow = instance?.getZoom() ?? 11;
              if (zoomNow >= 13.6) {
                setPinDetail({ kind: 'cluster', items, lngLat: coords });
                return;
              }
              src
                .getClusterExpansionZoom(clusterId)
                .then((targetZoom) => {
                  if (!instance) return;
                  if (targetZoom > 14.2 || targetZoom <= zoomNow + 0.15) {
                    setPinDetail({ kind: 'cluster', items, lngLat: coords });
                  } else {
                    instance.easeTo({ center: coords, zoom: Math.min(15, targetZoom + 0.5), duration: 420 });
                  }
                })
                .catch(() => setPinDetail({ kind: 'cluster', items, lngLat: coords }));
            })
            .catch(() => undefined);
        });

        // Click: Ambulance Cluster → expand smoothly
        instance.on('click', 'lg-amb-clusters', (e: MapLayerMouseEvent) => {
          if (!instance) return;
          const feat = e.features?.[0];
          if (!feat || feat.geometry.type !== 'Point') return;
          const clusterId = Number(feat.properties?.['cluster_id']);
          const coords = feat.geometry.coordinates.slice(0, 2) as [number, number];
          const src = instance.getSource(SOURCE_IDS.ambulances) as GeoJSONSource | undefined;
          if (!src || Number.isNaN(clusterId)) return;
          src
            .getClusterExpansionZoom(clusterId)
            .then((z) => instance?.easeTo({ center: coords, zoom: Math.min(15, z + 0.6), duration: 400 }))
            .catch(() => undefined);
        });

        // Click: Individual Mission Marker
        instance.on('click', 'lg-mis-point', (e: MapLayerMouseEvent) => {
          const id = String(e.features?.[0]?.properties?.['id'] ?? '');
          const found = dataRef.current.missions.find((m) => m.id === id);
          if (found) {
            onSelectMission(found);
            setPinDetail({ kind: 'mission', item: found });
          }
        });

        // Click: Individual Ambulance Marker
        instance.on('click', 'lg-amb-point', (e: MapLayerMouseEvent) => {
          const id = String(e.features?.[0]?.properties?.['id'] ?? '');
          const found = dataRef.current.ambulances.find((a) => a.id === id);
          if (found) setPinDetail({ kind: 'ambulance', item: found });
        });

        // Click: Individual Hospital Marker
        instance.on('click', 'lg-hospitals-circle', (e: MapLayerMouseEvent) => {
          const id = String(e.features?.[0]?.properties?.['id'] ?? '');
          const found = dataRef.current.hospitals.find((h) => h.id === id);
          if (found) setPinDetail({ kind: 'hospital', item: found });
        });

        const interactiveLayers = [
          'lg-mis-clusters',
          'lg-amb-clusters',
          'lg-mis-point',
          'lg-amb-point',
          'lg-hospitals-circle',
        ];
        for (const layer of interactiveLayers) {
          instance.on('mouseenter', layer, () => {
            if (instance) instance.getCanvas().style.cursor = 'pointer';
          });
          instance.on('mouseleave', layer, () => {
            if (instance) instance.getCanvas().style.cursor = '';
          });
        }
      })
      .catch(() => {
        if (!cancelled) setTileError('Unable to initialize MapLibre GL JS in this browser.');
      });

    return () => {
      cancelled = true;
      mapRef.current = null;
      instance?.remove();
    };
    // Intentionally re-init only when viewMode or activeStyleUrl changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, activeStyleUrl]);

  // Keep GeoJSON sources synced reactively without tearing down the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncAllSources(map);
  }, [mapReady, syncAllSources]);

  // Smoothly focus selected mission when changed externally (e.g. from Active Incidents panel)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedMission) return;
    const coords = validLngLat(selectedMission.latitude, selectedMission.longitude);
    if (!coords) return;
    const targetZoom = Math.max(map.getZoom(), 12.6);
    map.easeTo({
      center: coords,
      zoom: targetZoom,
      duration: 500,
    });
  }, [selectedMission?.id, mapReady]);

  // Sync Fullscreen toggle with DOM Fullscreen API when supported
  const toggleFullscreen = async () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      setIsFullscreen(true);
      await wrapperRef.current.requestFullscreen?.().catch(() => undefined);
    } else {
      await document.exitFullscreen?.().catch(() => undefined);
      setIsFullscreen(false);
    }
    window.setTimeout(() => mapRef.current?.resize(), 180);
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      window.setTimeout(() => mapRef.current?.resize(), 180);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const focusSelectedMission = () => {
    const map = mapRef.current;
    if (!map || !selectedMission) return;
    const coords = validLngLat(selectedMission.latitude, selectedMission.longitude);
    if (!coords) return;
    map.easeTo({
      center: coords,
      zoom: 14,
      duration: 450,
    });
    setPinDetail({ kind: 'mission', item: selectedMission });
  };

  const activeFilterCount = countActiveFilters(filters);
  const zoomTierLabel =
    currentZoom >= 13.5 ? 'Street Ops' : currentZoom >= 11.6 ? 'District View' : 'Regional View';
  const escalatedVisible = filteredMissions.filter((m) => m.hasActiveEscalation).length;

  return (
    <section
      ref={wrapperRef}
      aria-label="Live Geographic Overview Map"
      className={`lg-dispatch-panel-elevated relative flex min-w-0 flex-col overflow-hidden ${
        isFullscreen ? 'lg-gis-fullscreen bg-[#041522]' : ''
      }`}
    >
      {/* Top Operations Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#041724]/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            SIMULATED LOCATION
          </span>
          <span className="font-mono text-[10px] font-semibold text-[#cde7f2]">
            Tricity GIS · {filteredMissions.length} Incidents
            {escalatedVisible > 0 ? (
              <span className="text-[#fca5a5]"> ({escalatedVisible} escalated)</span>
            ) : null}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setShowMissions((v) => !v)}
            aria-pressed={showMissions}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              showMissions
                ? 'border-[#f87171]/60 bg-[#ef4444]/18 text-[#fecaca]'
                : 'border-[#17445b] text-[#7fa0b3]'
            }`}
          >
            Incidents ({filteredMissions.length})
          </button>
          <button
            type="button"
            onClick={() => setShowAmbulances((v) => !v)}
            aria-pressed={showAmbulances}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              showAmbulances
                ? 'border-[#22d3ee]/60 bg-[#06b6d4]/18 text-[#a5f3fc]'
                : 'border-[#17445b] text-[#7fa0b3]'
            }`}
          >
            Fleet ({filteredAmbulances.length})
          </button>
          <button
            type="button"
            onClick={() => setShowHospitals((v) => !v)}
            aria-pressed={showHospitals}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              showHospitals
                ? 'border-[#10b981]/60 bg-[#10b981]/18 text-[#a7f3d0]'
                : 'border-[#17445b] text-[#7fa0b3]'
            }`}
          >
            Hospitals ({filteredHospitals.length})
          </button>
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            aria-pressed={showZones}
            title="Toggle district zone envelopes"
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              showZones
                ? 'border-[#38bdf8]/55 bg-[#0284c7]/18 text-[#bae6fd]'
                : 'border-[#17445b] text-[#7fa0b3]'
            }`}
          >
            Zones
          </button>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              activeFilterCount > 0 || showFilters
                ? 'border-[#27c7d9] bg-[#0e4456] text-white'
                : 'border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27c7d9]/60'
            }`}
          >
            <Filter className="h-3 w-3" aria-hidden="true" />
            <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'map' ? 'list' : 'map'))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#17445b] bg-[#092337] px-2 py-0.5 text-[10px] font-semibold text-[#eaf7fc] hover:border-[#27c7d9]/60"
          >
            {viewMode === 'map' ? (
              <List className="h-3 w-3" aria-hidden="true" />
            ) : (
              <MapIcon className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{viewMode === 'map' ? 'List' : 'Map'}</span>
          </button>

          <button
            type="button"
            aria-label={isFullscreen ? 'Exit fullscreen map' : 'Open fullscreen map'}
            onClick={() => void toggleFullscreen()}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27c7d9]/60"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Operational Filter Bar */}
      {showFilters ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#17445b]/80 bg-[#061c2c] px-3 py-2 text-[10.5px]">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Incident filters">
            {(
              [
                ['all', 'All'],
                ['escalated', 'Escalated'],
                ['unassigned', 'Unassigned'],
                ['assigned', 'Assigned'],
              ] as Array<[IncidentFilterMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, incidentMode: mode }))}
                className={`cursor-pointer rounded-md border px-2 py-0.5 font-semibold ${
                  filters.incidentMode === mode
                    ? 'border-[#27c7d9] bg-[#0f485b] text-white'
                    : 'border-[#17445b] text-[#96b3c4] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#17445b] px-2 py-0.5 text-[#c2dae6]">
            <input
              type="checkbox"
              checked={filters.availableFleetOnly}
              onChange={(e) => setFilters((f) => ({ ...f, availableFleetOnly: e.target.checked }))}
            />
            Available Fleet
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#17445b] px-2 py-0.5 text-[#c2dae6]">
            <input
              type="checkbox"
              checked={filters.verifiedHospitalsOnly}
              onChange={(e) => setFilters((f) => ({ ...f, verifiedHospitalsOnly: e.target.checked }))}
            />
            Verified Hospitals
          </label>

          <select
            aria-label="Filter by zone"
            value={filters.zoneCode}
            onChange={(e) => setFilters((f) => ({ ...f, zoneCode: e.target.value }))}
            className="rounded-md border border-[#17445b] bg-[#041724] px-2 py-0.5 text-[10.5px] text-[#eaf7fc]"
          >
            <option value="">All Zones ({mapData.zones.length})</option>
            {mapData.zones.map((z) => (
              <option key={z.zoneId} value={z.zoneCode}>
                {z.zoneName}
              </option>
            ))}
          </select>

          <div className="ml-auto flex items-center gap-1.5">
            {activeFilterCount > 0 ? (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_GIS_FILTERS)}
                className="cursor-pointer rounded-md border border-[#ef4444]/40 bg-[#ef4444]/15 px-2 py-0.5 font-semibold text-[#fca5a5] hover:bg-[#ef4444]/25"
              >
                Clear All
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Main Map Area */}
      {viewMode === 'map' ? (
        <div className="lg-gis-canvas">
          <div ref={containerRef} className="h-full w-full" aria-label="Interactive Tricity GIS Operations Map" />

          {/* Top Overlay Row — Zoom Tier Pill & Style Switcher (wraps cleanly on mobile) */}
          <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 z-10 flex flex-wrap items-center justify-between gap-1.5">
            <div className="lg-gis-pill pointer-events-auto inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-[10px]">
              <span className="lg-gis-pulse-dot h-1.5 w-1.5 rounded-full bg-[#22d3ee]" aria-hidden="true" />
              <span className="font-semibold text-[#e6f4fa]">{zoomTierLabel}</span>
              <span className="text-[#87abbe]">z{currentZoom.toFixed(1)}</span>
            </div>

            <div className="lg-gis-pill pointer-events-auto inline-flex items-center gap-0.5 rounded-lg p-0.5 text-[9.5px]">
              <Layers className="mx-1 h-3 w-3 text-[#7cd4e0]" aria-hidden="true" />
              {MAP_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStyleKey(opt.key)}
                  className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors ${
                    styleKey === opt.key
                      ? 'bg-[#124a5e] text-white'
                      : 'text-[#9ec0d2] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tile Loading / Error Banner */}
          {tileError ? (
            <div
              role="status"
              className="absolute top-12 left-2.5 right-2.5 z-20 rounded-lg border border-[#f59e0b]/50 bg-[#1c1306]/92 px-3 py-2 text-[11px] text-[#fde68a]"
            >
              {tileError}
            </div>
          ) : null}

          {/* Bottom-Right GIS Navigation Controls */}
          <div className="absolute right-2.5 bottom-10 z-10 flex flex-col gap-1.5">
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
              className="lg-gis-ctrl-btn"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
              className="lg-gis-ctrl-btn"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Reset map orientation"
              title="Reset north bearing"
              onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 250 })}
              className="lg-gis-ctrl-btn"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Return to Tricity overview"
              title="Fit Tricity extent"
              onClick={() => mapRef.current && fitRegionalBounds(mapRef.current)}
              className="lg-gis-ctrl-btn"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Focus selected mission"
              title="Focus selected mission"
              disabled={!selectedMission}
              onClick={focusSelectedMission}
              className="lg-gis-ctrl-btn"
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Bottom-Left Compact Collapsible Legend */}
          <div className="absolute bottom-2.5 left-2.5 z-10 max-w-[calc(100%-64px)]">
            {pinDetail ? null : (
              <div className="lg-gis-pill overflow-hidden rounded-lg text-[10px]">
                <button
                  type="button"
                  onClick={() => setShowLegend((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-2.5 py-1 font-mono font-semibold text-[#d4ecf7]"
                >
                  <span>Legend</span>
                  {showLegend ? (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
                {showLegend ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#1c4b62]/70 px-2.5 py-1.5 text-[9.5px] text-[#b2cedc]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#ef4444]" /> Escalated
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#f97316]" /> Unassigned
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#f59e0b]" /> Assigned
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Truck className="h-2.5 w-2.5 text-[#10b981]" /> Fleet (A)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-2.5 w-2.5 text-[#10b981]" /> Hospital (H)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-0 w-3 border-t-2 border-dashed border-[#22d3ee]" /> Unit link*
                    </span>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Floating Compact Entity / Cluster Inspector Popup */}
          {pinDetail ? (
            <div className="lg-gis-popover absolute bottom-2.5 left-2.5 z-20 w-[278px] max-w-[calc(100%-58px)] rounded-xl p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-xs font-bold text-[#22d3ee]">
                  {pinDetail.kind === 'mission'
                    ? pinDetail.item.missionCode
                    : pinDetail.kind === 'ambulance'
                      ? pinDetail.item.vehicleCode
                      : pinDetail.kind === 'hospital'
                        ? pinDetail.item.facilityCode
                        : `${pinDetail.items.length} Clustered Incidents`}
                </p>
                <button
                  type="button"
                  aria-label="Close popup"
                  onClick={() => setPinDetail(null)}
                  className="cursor-pointer text-[#8fb0c2] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {pinDetail.kind === 'mission' ? (
                <div className="mt-1.5 space-y-1 text-[11px] text-[#b4cedc]">
                  <p className="font-semibold text-[#f1f9fc]">
                    {pinDetail.item.canonicalStage.replaceAll('_', ' ')}
                    {pinDetail.item.hasActiveEscalation ? (
                      <span className="ml-1.5 rounded bg-[#ef4444]/25 px-1.5 py-0.5 font-mono text-[9px] text-[#fecaca]">
                        ESCALATED
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate">{pinDetail.item.locationLabel}</p>
                  <p className="text-[10px] text-[#8db1c4]">
                    Zone: {pinDetail.item.zoneName} · Unit:{' '}
                    <span className="font-mono text-[#a5f3fc]">
                      {pinDetail.item.assignedAmbulanceCode ?? 'Unassigned'}
                    </span>
                  </p>
                  <p className="font-mono text-[9.5px] text-[#fcd34d]">
                    {pinDetail.item.etaMaxSeconds != null
                      ? `~${Math.max(1, Math.round(pinDetail.item.etaMaxSeconds / 60))}m ${pinDetail.item.isSimulatedEta ? '(SIMULATED ETA)' : '(ETA)'}`
                      : 'ETA unavailable'}
                  </p>
                  {pinDetail.item.lastEventAt ? (
                    <p className="font-mono text-[9px] text-[#7fa0b3]">
                      Updated {formatIstDateTime(pinDetail.item.lastEventAt)}
                    </p>
                  ) : null}
                  {pinDetail.item.assignedAmbulanceCode ? (
                    <p className="pt-0.5 font-mono text-[9px] text-[#7cd4e0]">
                      *Dashed cyan link is straight-line (no live routing API).
                    </p>
                  ) : null}
                </div>
              ) : pinDetail.kind === 'ambulance' ? (
                <div className="mt-1.5 space-y-1 text-[11px] text-[#b4cedc]">
                  <p className="font-semibold text-[#f1f9fc]">{pinDetail.item.operationalStatus}</p>
                  <p className="truncate">{pinDetail.item.operatorName}</p>
                  <p className="text-[10px]">
                    TRUSTNET: <span className="font-mono text-[#a7f3d0]">{pinDetail.item.trustnetState}</span>
                  </p>
                  <p className="text-[10px]">
                    Mission:{' '}
                    <span className="font-mono text-[#a5f3fc]">
                      {pinDetail.item.assignedMissionCode ?? 'None assigned'}
                    </span>
                  </p>
                  {pinDetail.item.lastUpdatedAt ? (
                    <p className="font-mono text-[9px] text-[#7fa0b3]">
                      Updated {formatIstDateTime(pinDetail.item.lastUpdatedAt)}
                    </p>
                  ) : null}
                </div>
              ) : pinDetail.kind === 'hospital' ? (
                <div className="mt-1.5 space-y-1 text-[11px] text-[#b4cedc]">
                  <p className="font-semibold text-[#f1f9fc]">
                    {pinDetail.item.name.replace(/\s*\[DEMO\]/i, '')}
                  </p>
                  <p className="text-[10px]">
                    TRUSTNET:{' '}
                    <span className="font-mono text-[#a7f3d0]">{pinDetail.item.trustnetState}</span>
                  </p>
                  <p className="text-[10px]">
                    Capacity: <span className="font-mono">{pinDetail.item.capacityConfirmationState}</span>
                  </p>
                  <p className="text-[10px] text-[#8db1c4]">
                    Capabilities:{' '}
                    {pinDetail.item.verifiedCapabilities.length > 0
                      ? pinDetail.item.verifiedCapabilities.join(', ')
                      : 'None verified'}
                  </p>
                </div>
              ) : (
                <div className="mt-1.5">
                  <p className="mb-1.5 text-[10px] text-[#96b3c4]">
                    Multiple incidents share this area. Select one to inspect:
                  </p>
                  <ul className="max-h-[155px] divide-y divide-[#17445b]/70 overflow-y-auto rounded-lg border border-[#17445b]/70 bg-[#041522]">
                    {pinDetail.items.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectMission(m);
                            setPinDetail({ kind: 'mission', item: m });
                          }}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[10.5px] hover:bg-[#0b2a3e]"
                        >
                          <span className="font-mono font-bold text-[#e6f4fa]">
                            {m.missionCode}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${
                              m.hasActiveEscalation
                                ? 'bg-[#ef4444]/25 text-[#fca5a5]'
                                : 'bg-[#f59e0b]/20 text-[#fde68a]'
                            }`}
                          >
                            {m.hasActiveEscalation ? 'ESCALATED' : m.assignedAmbulanceCode ? 'ASSIGNED' : 'OPEN'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        /* Accessible Tabular List View (synced with exact same filters) */
        <div className="h-[440px] overflow-y-auto bg-[#041724] p-3 lg:h-[495px]">
          <table className="w-full text-left text-xs text-[#eaf7fc]">
            <thead>
              <tr className="border-b border-[#17445b] font-mono text-[10px] text-[#96b3c4] uppercase">
                <th className="py-2 pr-3">Mission</th>
                <th className="py-2 pr-3">Stage</th>
                <th className="py-2 pr-3">Unit</th>
                <th className="py-2 pr-3">Zone</th>
                <th className="py-2">Location (Simulated)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17445b]/60">
              {filteredMissions.map((m) => {
                const isSelected = selectedMission?.id === m.id;
                return (
                  <tr
                    key={m.id}
                    onClick={() => {
                      onSelectMission(m);
                      setPinDetail({ kind: 'mission', item: m });
                    }}
                    className={`cursor-pointer hover:bg-[#0d2b40] ${
                      isSelected ? 'bg-[#0e324a]' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 font-mono font-bold text-[#22d3ee]">
                      {m.missionCode}
                      {m.hasActiveEscalation ? (
                        <span className="ml-1.5 rounded bg-[#ef4444]/25 px-1 py-0.5 text-[8.5px] text-[#fca5a5]">
                          ESC
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-[#a9c2d0]">
                      {m.canonicalStage.replaceAll('_', ' ')}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {m.assignedAmbulanceCode ?? '—'}
                    </td>
                    <td className="py-2 pr-3 text-[#96b3c4]">{m.zoneName}</td>
                    <td className="py-2 text-[#a9c2d0]">{m.locationLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredMissions.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-[#96b3c4]">
              <LocateFixed className="h-5 w-5 text-[#22d3ee]" aria-hidden="true" />
              <p>No incidents match the active map filters.</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
