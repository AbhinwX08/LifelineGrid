import type { DatabaseClient } from '../../config/database.js';
import { haversineDistanceMeters } from './travel-estimation.service.js';

export const DEFAULT_LOCATION_STALE_SECONDS = 15 * 60; // 15 minutes

export type LocationFreshnessState = 'CURRENT' | 'STALE' | 'MISSING' | 'INVALID';

export interface LocationFreshnessResult {
  freshness: LocationFreshnessState;
  ageSeconds: number | null;
  staleThresholdSeconds: number;
  hasValidCoordinates: boolean;
  isSimulated: boolean;
}

/**
 * Validates a latitude/longitude pair strictly:
 * - Both must be finite numbers
 * - Latitude in [-90, 90], Longitude in [-180, 180]
 * - Rejects exact (0, 0) null-island placeholder coordinates
 */
export function isValidCoordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90) return false;
  if (lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function classifyLocationFreshness(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
  lastLocationAt: string | Date | null | undefined,
  options: {
    nowMs?: number;
    staleThresholdSeconds?: number;
    isSimulated?: boolean;
  } = {}
): LocationFreshnessResult {
  const staleThresholdSeconds = options.staleThresholdSeconds ?? DEFAULT_LOCATION_STALE_SECONDS;
  const isSimulated = options.isSimulated ?? true;
  const nowMs = options.nowMs ?? Date.now();

  if (latitude == null || longitude == null) {
    return {
      freshness: 'MISSING',
      ageSeconds: null,
      staleThresholdSeconds,
      hasValidCoordinates: false,
      isSimulated,
    };
  }

  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    return {
      freshness: 'INVALID',
      ageSeconds: null,
      staleThresholdSeconds,
      hasValidCoordinates: false,
      isSimulated,
    };
  }

  if (!lastLocationAt) {
    return {
      freshness: 'STALE',
      ageSeconds: null,
      staleThresholdSeconds,
      hasValidCoordinates: true,
      isSimulated,
    };
  }

  const ts = lastLocationAt instanceof Date ? lastLocationAt.getTime() : new Date(lastLocationAt).getTime();
  if (!Number.isFinite(ts)) {
    return {
      freshness: 'STALE',
      ageSeconds: null,
      staleThresholdSeconds,
      hasValidCoordinates: true,
      isSimulated,
    };
  }

  const ageSeconds = Math.max(0, Math.round((nowMs - ts) / 1000));
  return {
    freshness: ageSeconds <= staleThresholdSeconds ? 'CURRENT' : 'STALE',
    ageSeconds,
    staleThresholdSeconds,
    hasValidCoordinates: true,
    isSimulated,
  };
}

/**
 * Computes straight-line distance in meters using PostGIS geography when available
 * on PostgreSQL, falling back transparently to Haversine on PGlite or when PostGIS
 * is unavailable. Never labels straight-line distance as road-network distance.
 */
export async function computeStraightLineDistanceMeters(
  db: DatabaseClient,
  originLat: number | null | undefined,
  originLng: number | null | undefined,
  destLat: number | null | undefined,
  destLng: number | null | undefined
): Promise<{
  distanceMeters: number | null;
  method: 'POSTGIS_GEOGRAPHY' | 'HAVERSINE_FALLBACK' | 'UNAVAILABLE';
  distanceBasis: 'STRAIGHT_LINE_GEOGRAPHY' | 'STRAIGHT_LINE_SIMULATED' | 'LOCATION_UNAVAILABLE';
}> {
  if (
    typeof originLat !== 'number' ||
    typeof originLng !== 'number' ||
    typeof destLat !== 'number' ||
    typeof destLng !== 'number' ||
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng) ||
    originLat < -90 ||
    originLat > 90 ||
    originLng < -180 ||
    originLng > 180 ||
    destLat < -90 ||
    destLat > 90 ||
    destLng < -180 ||
    destLng > 180 ||
    (originLat === 0 && originLng === 0) ||
    (destLat === 0 && destLng === 0)
  ) {
    return {
      distanceMeters: null,
      method: 'UNAVAILABLE',
      distanceBasis: 'LOCATION_UNAVAILABLE',
    };
  }

  if (db.engine === 'postgres') {
    try {
      const res = await db.query<{ dist: number | string }>(
        `SELECT ROUND(ST_Distance(
           ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography,
           ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography
         ))::int AS dist`,
        [originLat, originLng, destLat, destLng]
      );
      const val = Number(res.rows[0]?.dist);
      if (Number.isFinite(val) && val >= 0) {
        return {
          distanceMeters: val,
          method: 'POSTGIS_GEOGRAPHY',
          distanceBasis: 'STRAIGHT_LINE_GEOGRAPHY',
        };
      }
    } catch {
      // Gracefully fall back to Haversine if PostGIS is unavailable on this Postgres instance.
    }
  }

  return {
    distanceMeters: haversineDistanceMeters(originLat, originLng, destLat, destLng),
    method: 'HAVERSINE_FALLBACK',
    distanceBasis: 'STRAIGHT_LINE_SIMULATED',
  };
}
