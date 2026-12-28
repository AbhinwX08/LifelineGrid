import type {
  CommandCentreMapData,
  MapAmbulance,
  MapHospital,
  MapMission,
} from '../../services/command-centre.service';

export type MapStyleKey = 'dark_ops' | 'openfreemap_dark' | 'light_slate';

export interface MapStyleOption {
  key: MapStyleKey;
  label: string;
  url: string;
}

export const MAP_STYLE_OPTIONS: ReadonlyArray<MapStyleOption> = [
  {
    key: 'dark_ops',
    label: 'Dark Ops',
    url: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  },
  {
    key: 'openfreemap_dark',
    label: 'Vector Dark',
    url: 'https://tiles.openfreemap.org/styles/dark',
  },
  {
    key: 'light_slate',
    label: 'Day Slate',
    url: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  },
];

export type IncidentFilterMode = 'all' | 'escalated' | 'unassigned' | 'assigned';

export interface GisMapFilters {
  incidentMode: IncidentFilterMode;
  availableFleetOnly: boolean;
  verifiedHospitalsOnly: boolean;
  zoneCode: string;
}

export const DEFAULT_GIS_FILTERS: GisMapFilters = {
  incidentMode: 'all',
  availableFleetOnly: false,
  verifiedHospitalsOnly: false,
  zoneCode: '',
};

export const TRICITY_DEFAULT_CENTER: [number, number] = [76.78, 30.725];
export const TRICITY_DEFAULT_ZOOM = 11.2;

export function validLngLat(
  lat: number | null | undefined,
  lng: number | null | undefined
): [number, number] | null {
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  ) {
    return [lng, lat];
  }
  return null;
}

export function isInTricityBounds(lat: number, lng: number): boolean {
  return lat >= 30.52 && lat <= 30.92 && lng >= 76.55 && lng <= 77.05;
}

export function filterMissions(
  missions: ReadonlyArray<MapMission>,
  filters: GisMapFilters
): MapMission[] {
  return missions.filter((m) => {
    if (filters.zoneCode && m.zoneCode !== filters.zoneCode) return false;
    if (filters.incidentMode === 'escalated' && !m.hasActiveEscalation) return false;
    if (filters.incidentMode === 'unassigned' && m.assignedAmbulanceCode) return false;
    if (filters.incidentMode === 'assigned' && !m.assignedAmbulanceCode) return false;
    return true;
  });
}

export function filterAmbulances(
  ambulances: ReadonlyArray<MapAmbulance>,
  filters: GisMapFilters
): MapAmbulance[] {
  return ambulances.filter((a) => {
    if (filters.zoneCode && a.zoneCode !== filters.zoneCode) return false;
    if (filters.availableFleetOnly && !a.isVerifiedReady) return false;
    return true;
  });
}

export function filterHospitals(
  hospitals: ReadonlyArray<MapHospital>,
  filters: GisMapFilters
): MapHospital[] {
  return hospitals.filter((h) => {
    if (
      filters.zoneCode &&
      h.zoneCode !== filters.zoneCode &&
      h.zoneCode !== `H-${filters.zoneCode}`
    ) {
      return false;
    }
    if (filters.verifiedHospitalsOnly && h.trustnetState !== 'VERIFIED_CURRENT') {
      return false;
    }
    return true;
  });
}

export function ambulanceStatusBucket(
  a: MapAmbulance
): 'unavailable' | 'assigned' | 'available' | 'unverified' {
  if (a.operationalStatus === 'SUSPENDED' || a.operationalStatus === 'OUT_OF_SERVICE') {
    return 'unavailable';
  }
  if (a.assignedMissionCode) return 'assigned';
  if (a.isVerifiedReady) return 'available';
  return 'unverified';
}

export function buildMissionsGeoJson(
  missions: ReadonlyArray<MapMission>,
  selectedMissionId: string | null
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = [];
  for (const m of missions) {
    const coords = validLngLat(m.latitude, m.longitude);
    if (!coords) continue;
    features.push({
      type: 'Feature',
      id: m.id,
      geometry: {
        type: 'Point',
        coordinates: coords,
      },
      properties: {
        id: m.id,
        missionCode: m.missionCode,
        canonicalStage: m.canonicalStage,
        zoneCode: m.zoneCode,
        zoneName: m.zoneName,
        locationLabel: m.locationLabel,
        assignedAmbulanceCode: m.assignedAmbulanceCode ?? '',
        receivingHospitalName: m.receivingHospitalName ?? '',
        escalated: m.hasActiveEscalation ? 1 : 0,
        assigned: m.assignedAmbulanceCode ? 1 : 0,
        selected: selectedMissionId === m.id ? 1 : 0,
        severity: m.hasActiveEscalation
          ? 'CRITICAL'
          : !m.assignedAmbulanceCode
            ? 'HIGH'
            : 'MEDIUM',
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function buildAmbulancesGeoJson(
  ambulances: ReadonlyArray<MapAmbulance>
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = [];
  for (const a of ambulances) {
    const coords = validLngLat(a.latitude, a.longitude);
    if (!coords) continue;
    const bucket = ambulanceStatusBucket(a);
    features.push({
      type: 'Feature',
      id: a.id,
      geometry: {
        type: 'Point',
        coordinates: coords,
      },
      properties: {
        id: a.id,
        vehicleCode: a.vehicleCode,
        operatorName: a.operatorName,
        operationalStatus: a.operationalStatus,
        readinessState: a.readinessState,
        trustnetState: a.trustnetState,
        assignedMissionCode: a.assignedMissionCode ?? '',
        bucket,
        available: bucket === 'available' ? 1 : 0,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function buildHospitalsGeoJson(
  hospitals: ReadonlyArray<MapHospital>
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = [];
  for (const h of hospitals) {
    const coords = validLngLat(h.latitude, h.longitude);
    if (!coords) continue;
    features.push({
      type: 'Feature',
      id: h.id,
      geometry: {
        type: 'Point',
        coordinates: coords,
      },
      properties: {
        id: h.id,
        facilityCode: h.facilityCode,
        name: h.name.replace(/\s*\[DEMO\]/i, ''),
        facilityType: h.facilityType,
        trustnetState: h.trustnetState,
        verified: h.trustnetState === 'VERIFIED_CURRENT' ? 1 : 0,
        capacityState: h.capacityConfirmationState,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

/**
 * Builds subtle zone boundary rings derived strictly from existing DB record
 * coordinates grouped by zoneCode (no invented real-world administrative shapes).
 */
export function buildZonesGeoJson(
  mapData: CommandCentreMapData
): {
  polygons: GeoJSON.FeatureCollection<GeoJSON.Polygon>;
  labels: GeoJSON.FeatureCollection<GeoJSON.Point>;
} {
  const grouped = new Map<string, { name: string; severity: string; pts: Array<[number, number]> }>();

  const pushPt = (zoneCode: string, zoneName: string, lat: number | null, lng: number | null) => {
    const coords = validLngLat(lat, lng);
    if (!coords || !isInTricityBounds(coords[1], coords[0])) return;
    const key = zoneCode.replace(/^H-/, '');
    const meta = mapData.zones.find((z) => z.zoneCode === key || z.zoneCode === zoneCode);
    const existing = grouped.get(key) ?? {
      name: meta?.zoneName ?? zoneName,
      severity: meta?.guardSeverity ?? 'NONE',
      pts: [],
    };
    existing.pts.push(coords);
    grouped.set(key, existing);
  };

  for (const a of mapData.ambulances) pushPt(a.zoneCode, a.zoneName, a.latitude, a.longitude);
  for (const m of mapData.missions) pushPt(m.zoneCode, m.zoneName, m.latitude, m.longitude);
  for (const h of mapData.hospitals) pushPt(h.zoneCode, h.zoneName, h.latitude, h.longitude);

  const polygons: Array<GeoJSON.Feature<GeoJSON.Polygon>> = [];
  const labels: Array<GeoJSON.Feature<GeoJSON.Point>> = [];

  for (const [code, g] of grouped.entries()) {
    if (g.pts.length < 2) continue;
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lng, lat] of g.pts) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    const padLng = Math.max(0.012, (maxLng - minLng) * 0.25);
    const padLat = Math.max(0.01, (maxLat - minLat) * 0.25);
    const x0 = minLng - padLng;
    const x1 = maxLng + padLng;
    const y0 = minLat - padLat;
    const y1 = maxLat + padLat;
    const r = Math.min(x1 - x0, y1 - y0) * 0.16;

    // Soft chamfered bounding envelope (visual zone indicator, NOT legal boundary)
    polygons.push({
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x0 + r, y0],
            [x1 - r, y0],
            [x1, y0 + r],
            [x1, y1 - r],
            [x1 - r, y1],
            [x0 + r, y1],
            [x0, y1 - r],
            [x0, y0 + r],
            [x0 + r, y0],
          ],
        ],
      },
      properties: {
        zoneCode: code,
        zoneName: g.name,
        guardSeverity: g.severity,
      },
    });

    labels.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [(x0 + x1) / 2, y1 - padLat * 0.2],
      },
      properties: {
        zoneCode: code,
        zoneName: g.name.replace(/\s*\[DEMO\]/i, '').toUpperCase(),
        guardSeverity: g.severity,
      },
    });
  }

  return {
    polygons: { type: 'FeatureCollection', features: polygons },
    labels: { type: 'FeatureCollection', features: labels },
  };
}

/**
 * Straight-line schematic connector between a selected mission and its assigned
 * ambulance (explicitly NOT a road-routed polyline or live ETA).
 */
export function buildAssignedRouteGeoJson(
  selectedMission: MapMission | null,
  ambulances: ReadonlyArray<MapAmbulance>
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  if (!selectedMission || !selectedMission.assignedAmbulanceCode) {
    return { type: 'FeatureCollection', features: [] };
  }
  const missionCoords = validLngLat(selectedMission.latitude, selectedMission.longitude);
  if (!missionCoords) {
    return { type: 'FeatureCollection', features: [] };
  }
  const unit = ambulances.find(
    (a) => a.vehicleCode === selectedMission.assignedAmbulanceCode
  );
  const unitCoords = unit ? validLngLat(unit.latitude, unit.longitude) : null;
  if (!unit || !unitCoords) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [unitCoords, missionCoords],
        },
        properties: {
          missionCode: selectedMission.missionCode,
          vehicleCode: unit.vehicleCode,
        },
      },
    ],
  };
}

export function computeBounds(
  pts: ReadonlyArray<[number, number]>
): [[number, number], [number, number]] | null {
  if (pts.length === 0) return null;
  const tricity = pts.filter(([lng, lat]) => isInTricityBounds(lat, lng));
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

export function countActiveFilters(filters: GisMapFilters): number {
  let n = 0;
  if (filters.incidentMode !== 'all') n += 1;
  if (filters.availableFleetOnly) n += 1;
  if (filters.verifiedHospitalsOnly) n += 1;
  if (filters.zoneCode) n += 1;
  return n;
}
