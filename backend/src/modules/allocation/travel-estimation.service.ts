import type { TravelEstimate } from './allocation.types.js';

const EARTH_RADIUS_METERS = 6_371_000;
const SIMULATED_URBAN_SPEED_MPS = 8.33; // ~30 km/h urban average (illustrative simulation only)
const SIMULATED_ROAD_DETOUR_FACTOR = 1.32;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const aRaw =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  // Clamp to [0, 1] to prevent NaN from floating-point overshoot on antipodal points.
  const a = Math.min(1, Math.max(0, aRaw));
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

function isUsableCoord(lat: number | null, lng: number | null): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Produces honest, clearly labelled simulated ETA RANGES using straight-line fallback.
 * Never claims straight-line distance is real road distance or live traffic.
 */
export function estimateTravelFeasibility(
  originLat: number | null,
  originLng: number | null,
  destLat: number | null,
  destLng: number | null
): TravelEstimate {
  if (!isUsableCoord(originLat, originLng) || !isUsableCoord(destLat, destLng)) {
    return {
      distanceMeters: null,
      etaSeconds: null,
      etaMinSeconds: null,
      etaMaxSeconds: null,
      etaRangeLabel: 'ETA unavailable (GPS missing)',
      distanceBasis: 'LOCATION_UNAVAILABLE',
      etaSource: 'UNAVAILABLE',
      isSimulated: true,
      routeConfidence: 'UNKNOWN',
      dataLimitations:
        'Coordinates unavailable or invalid for origin or destination; dispatcher must confirm travel feasibility manually.',
    };
  }

  const straightLineMeters = haversineDistanceMeters(originLat!, originLng!, destLat!, destLng!);
  const approxRoadMeters = Math.round(straightLineMeters * SIMULATED_ROAD_DETOUR_FACTOR);
  const baseSeconds = Math.max(120, Math.round(approxRoadMeters / SIMULATED_URBAN_SPEED_MPS));
  const etaMinSeconds = Math.max(60, Math.round(baseSeconds * 0.85));
  const etaMaxSeconds = Math.round(baseSeconds * 1.25);

  const minMin = Math.round(etaMinSeconds / 60);
  const maxMin = Math.max(minMin + 1, Math.round(etaMaxSeconds / 60));

  return {
    distanceMeters: straightLineMeters,
    etaSeconds: baseSeconds,
    etaMinSeconds,
    etaMaxSeconds,
    etaRangeLabel: `${minMin}–${maxMin} min (simulated)`,
    distanceBasis: 'STRAIGHT_LINE_SIMULATED',
    etaSource: 'SIMULATED_HAVERSINE_FALLBACK',
    isSimulated: true,
    routeConfidence: 'LOW',
    dataLimitations:
      'Simulated straight-line estimate with detour factor. Live road routing and traffic are not connected (planned Prompt 07).',
  };
}
