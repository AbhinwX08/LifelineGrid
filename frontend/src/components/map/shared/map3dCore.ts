import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';

export type SharedMapStyleKey = 'vector_dark' | 'dark_ops' | 'day_slate';

export interface SharedMapStyleOption {
  key: SharedMapStyleKey;
  label: string;
  url: string;
}

export const SHARED_MAP_STYLES: ReadonlyArray<SharedMapStyleOption> = [
  {
    key: 'vector_dark',
    label: '3D Vector',
    url: 'https://tiles.openfreemap.org/styles/dark',
  },
  {
    key: 'dark_ops',
    label: 'Dark Ops',
    url: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  },
  {
    key: 'day_slate',
    label: 'Day Slate',
    url: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  },
];

export const TRICITY_CENTER: [number, number] = [76.78, 30.725];
export const TRICITY_ZOOM = 10.9;
export const DEFAULT_PITCH_3D = 50;
export const DEFAULT_BEARING_3D = -18;
export const MAX_PITCH_3D = 70;

export const SHARED_MARKER_PALETTE = {
  hospitalPrimary: '#27e8f2',
  hospitalVerified: '#10b981',
  hospitalPending: '#f59e0b',
  ambulanceReady: '#7ef2d4',
  ambulanceActive: '#27e8f2',
  ambulanceWarn: '#ffb547',
  ambulanceOffline: '#ff4d61',
  missionCritical: '#ef4444',
  missionHigh: '#f97316',
  missionMedium: '#f59e0b',
  missionStandard: '#ff4d61',
  missionInfo: '#38bdf8',
  routeGlow: 'rgba(39, 232, 242, 0.24)',
  routeCore: '#0ea5b7',
  routeDash: '#9cf8ff',
  buildingExtrusion: '#113a54',
  buildingOpacity: 0.72,
  surfaceDark: '#041422',
  haloDark: '#041422',
} as const;

export const EMPTY_FEATURE_COLLECTION: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export function getStyleUrl(key: SharedMapStyleKey): string {
  return SHARED_MAP_STYLES.find((s) => s.key === key)?.url ?? SHARED_MAP_STYLES[0]!.url;
}

export function isValidCoord(
  lat: number | null | undefined,
  lng: number | null | undefined,
  rejectZero = true
): boolean {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return false;
  }
  if (rejectZero && lat === 0 && lng === 0) return false;
  return true;
}

export function validLngLat(
  lat: number | null | undefined,
  lng: number | null | undefined,
  rejectZero = true
): [number, number] | null {
  if (!isValidCoord(lat, lng, rejectZero)) return null;
  return [lng as number, lat as number];
}

export function isInTricityBounds(lat: number, lng: number): boolean {
  return lat >= 30.52 && lat <= 30.92 && lng >= 76.55 && lng <= 77.05;
}

export function computeGeoBounds(
  pts: ReadonlyArray<[number, number]>,
  preferTricity = true
): [[number, number], [number, number]] | null {
  if (pts.length === 0) return null;
  const tricity = preferTricity
    ? pts.filter(([lng, lat]) => isInTricityBounds(lat, lng))
    : pts;
  const active = tricity.length > 0 ? tricity : pts;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of active) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function animDuration(ms: number): number {
  return prefersReducedMotion() ? 0 : ms;
}

let workerConfigured = false;
let mapLibrePromise: Promise<typeof import('maplibre-gl')> | null = null;

/**
 * Single shared lazy loader for MapLibre GL JS across all dashboards.
 * Ensures the worker script is configured once and every dashboard shares
 * the same code-split MapLibre chunk.
 */
export function loadMapLibre(): Promise<typeof import('maplibre-gl')> {
  if (!mapLibrePromise) {
    mapLibrePromise = import('maplibre-gl').then((mod) => {
      if (!workerConfigured && typeof mod.setWorkerUrl === 'function') {
        mod.setWorkerUrl(maplibreWorkerUrl);
        workerConfigured = true;
      }
      return mod;
    });
  }
  return mapLibrePromise;
}

/**
 * Adds a restrained 3D building fill-extrusion layer if the loaded vector style
 * includes a `building` source-layer. Safely no-ops on styles without it.
 */
export function ensure3DBuildingsLayer(
  map: MapLibreMap,
  layerId = 'lg-shared-3d-buildings'
): boolean {
  try {
    if (map.getLayer(layerId)) return true;
    const style = map.getStyle();
    const sources = style?.sources ?? {};
    const vectorSourceKey = Object.keys(sources).find((k) => {
      const s = sources[k] as { type?: string } | undefined;
      return s?.type === 'vector';
    });
    if (!vectorSourceKey) return false;

    const layers = style?.layers ?? [];
    const labelLayerId = layers.find((l) => l.type === 'symbol')?.id;

    map.addLayer(
      {
        id: layerId,
        source: vectorSourceKey,
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 12.2,
        paint: {
          'fill-extrusion-color': SHARED_MARKER_PALETTE.buildingExtrusion,
          'fill-extrusion-height': [
            'coalesce',
            ['get', 'render_height'],
            ['get', 'height'],
            12,
          ],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12.2,
            0,
            13.2,
            SHARED_MARKER_PALETTE.buildingOpacity,
          ],
        },
      },
      labelLayerId
    );
    return true;
  } catch {
    return false;
  }
}

export function attachInteractiveCursorAndDismiss(
  map: MapLibreMap,
  interactiveLayers: ReadonlyArray<string>,
  onEmptyClick?: () => void
): void {
  for (const lyr of interactiveLayers) {
    map.on('mouseenter', lyr, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', lyr, () => {
      map.getCanvas().style.cursor = '';
    });
  }

  if (onEmptyClick) {
    map.on('click', (e) => {
      const activeLayers = interactiveLayers.filter((id) => Boolean(map.getLayer(id)));
      const hits = activeLayers.length
        ? map.queryRenderedFeatures(e.point, { layers: activeLayers })
        : [];
      if (hits.length === 0) onEmptyClick();
    });
  }
}

export function easeCameraTilt(
  map: MapLibreMap | null,
  enable3D: boolean,
  pitch3D = DEFAULT_PITCH_3D,
  bearing3D = DEFAULT_BEARING_3D
): void {
  map?.easeTo({
    pitch: enable3D ? pitch3D : 0,
    bearing: enable3D ? bearing3D : 0,
    duration: animDuration(480),
  });
}

export function useEscapeDismiss(active: boolean, onDismiss: () => void): void {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, onDismiss]);
}
