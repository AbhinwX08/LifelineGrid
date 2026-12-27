import crypto from 'node:crypto';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { TravelEstimate } from './allocation.types.js';
import { estimateTravelFeasibility, haversineDistanceMeters } from './travel-estimation.service.js';

export type RoutingProviderSource =
  | 'SIMULATED_HAVERSINE_FALLBACK'
  | 'MANUAL_CREW_UPDATE'
  | 'VERIFIED_ROUTING_PROVIDER'
  | 'UNAVAILABLE';

export type TrafficDataStatus =
  | 'LIVE_TRAFFIC'
  | 'HISTORICAL_TRAFFIC'
  | 'PROVIDER_ESTIMATE'
  | 'NO_TRAFFIC_DATA'
  | 'UNKNOWN';

export type EtaClassification =
  | 'PROVIDER_REPORTED'
  | 'APPLICATION_CALCULATED'
  | 'HISTORICAL_ESTIMATE'
  | 'STALE_ESTIMATE'
  | 'UNAVAILABLE';

export interface RouteOption {
  routeId: string;
  label: string;
  geometry: RouteGeometryResult | null;
  distanceMeters: number;
  durationSeconds: number;
  etaMinSeconds: number;
  etaMaxSeconds: number;
  providerName: string;
  calculatedAt: string;
  trafficStatus: TrafficDataStatus;
  isSimulated: boolean;
  distanceBasis: 'STRAIGHT_LINE_SIMULATED' | 'ROAD_NETWORK_OSRM';
  feasibility: 'FEASIBLE' | 'CONSTRAINED';
  restrictions: string[];
  warnings: string[];
  isRecommended: boolean;
  selectionReason: string;
}

export interface RoutingProviderRequest {
  originLat: number | null;
  originLng: number | null;
  destLat: number | null;
  destLng: number | null;
  alternatives?: boolean;
  transportMode?: 'driving' | 'emergency_advisory';
  missionRef?: string | null;
  avoidRestrictions?: string[];
}

export interface RouteGeometryResult {
  type: 'LineString';
  coordinates: Array<[number, number]>; // [lng, lat]
}

export interface RoutingProviderResponse extends Omit<TravelEstimate, 'etaSource' | 'isSimulated' | 'distanceBasis'> {
  distanceBasis: 'STRAIGHT_LINE_SIMULATED' | 'ROAD_NETWORK_OSRM' | 'LOCATION_UNAVAILABLE';
  etaSource: RoutingProviderSource;
  etaClassification: EtaClassification;
  trafficStatus: TrafficDataStatus;
  isSimulated: boolean;
  providerName: string;
  providerReference: string | null;
  calculatedAt: string;
  lastLocationUpdatedAt: string | null;
  dataClassification: 'EXTERNAL_GEOGRAPHICAL' | 'FALLBACK';
  geometry: RouteGeometryResult | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  alternativeCount: number;
  alternatives: RouteOption[];
  alternativesNote: string;
  routeStatus: 'CALCULATED' | 'FALLBACK' | 'UNAVAILABLE';
  warnings: string[];
  cached: boolean;
}

export interface RoutingProvider {
  readonly name: string;
  readonly isVerifiedExternal: boolean;
  calculate(req: RoutingProviderRequest): Promise<RoutingProviderResponse>;
}

const OsrmResponseSchema = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        distance: z.number().nonnegative(),
        duration: z.number().nonnegative(),
        geometry: z.object({
          type: z.literal('LineString'),
          coordinates: z.array(z.tuple([z.number(), z.number()])).min(2),
        }),
      })
    )
    .min(1),
});

const ROUTE_CACHE_TTL_MS = 60 * 60 * 1000;
const OSRM_TIMEOUT_MS = 5_000;

function buildFallbackLine(req: RoutingProviderRequest): RouteGeometryResult | null {
  if (
    req.originLat === null ||
    req.originLng === null ||
    req.destLat === null ||
    req.destLng === null
  ) {
    return null;
  }
  const steps = 12;
  const coords: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    coords.push([
      Number((req.originLng + (req.destLng - req.originLng) * t).toFixed(6)),
      Number((req.originLat + (req.destLat - req.originLat) * t).toFixed(6)),
    ]);
  }
  return { type: 'LineString', coordinates: coords };
}

function isValidCoordPair(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Multi-factor route comparator (never selects solely by shortest distance):
 * 1. Feasibility -> 2. Traffic availability -> 3. Estimated duration -> 4. Fewer restrictions -> 5. Distance.
 */
export function rankRouteOptions(options: RouteOption[]): RouteOption[] {
  const trafficScore: Record<TrafficDataStatus, number> = {
    LIVE_TRAFFIC: 4,
    HISTORICAL_TRAFFIC: 3,
    PROVIDER_ESTIMATE: 2,
    NO_TRAFFIC_DATA: 1,
    UNKNOWN: 0,
  };
  const sorted = [...options].sort((a, b) => {
    if (a.feasibility !== b.feasibility) return a.feasibility === 'FEASIBLE' ? -1 : 1;
    const tDiff = trafficScore[b.trafficStatus] - trafficScore[a.trafficStatus];
    if (a.durationSeconds !== b.durationSeconds) return a.durationSeconds - b.durationSeconds;
    if (tDiff !== 0) return tDiff;
    if (a.restrictions.length !== b.restrictions.length)
      return a.restrictions.length - b.restrictions.length;
    return a.distanceMeters - b.distanceMeters;
  });

  return sorted.map((opt, idx) => ({
    ...opt,
    isRecommended: idx === 0,
    selectionReason:
      idx === 0
        ? `Recommended based on feasibility (${opt.feasibility}), estimated travel time (${Math.max(1, Math.round(opt.durationSeconds / 60))} min), restriction count (${opt.restrictions.length}), and traffic basis (${opt.trafficStatus}).`
        : `Alternative option (+${Math.max(0, Math.round((opt.durationSeconds - sorted[0]!.durationSeconds) / 60))} min vs recommended; ${opt.distanceMeters} m).`,
  }));
}

function pointToSegmentDistanceMeters(
  lat: number,
  lng: number,
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const cosLat = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const x = (lng - lng1) * cosLat;
  const y = lat - lat1;
  const dx = (lng2 - lng1) * cosLat;
  const dy = lat2 - lat1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (x * dx + y * dy) / lenSq));
  const projLat = lat1 + t * (lat2 - lat1);
  const projLng = lng1 + t * (lng2 - lng1);
  return haversineDistanceMeters(lat, lng, projLat, projLng);
}

export function computePointToPolylineDistanceMeters(
  lat: number,
  lng: number,
  geometry: RouteGeometryResult
): number | null {
  if (!geometry?.coordinates || geometry.coordinates.length < 2) return null;
  let minMeters = Infinity;
  for (let i = 0; i < geometry.coordinates.length - 1; i++) {
    const [lng1, lat1] = geometry.coordinates[i]!;
    const [lng2, lat2] = geometry.coordinates[i + 1]!;
    const d = pointToSegmentDistanceMeters(lat, lng, lat1, lng1, lat2, lng2);
    if (d < minMeters) minMeters = d;
  }
  return Number.isFinite(minMeters) ? Math.round(minMeters) : null;
}

export interface RouteDeviationEvaluation {
  status: 'ON_ROUTE' | 'DEVIATED' | 'GPS_STALE' | 'GPS_LOW_ACCURACY' | 'NO_GEOMETRY' | 'LOCATION_UNAVAILABLE';
  distanceOffRouteMeters: number | null;
  thresholdMeters: number;
  gpsAgeSeconds: number | null;
  shouldRecalculate: boolean;
  explanation: string;
}

export function detectRouteDeviation(input: {
  latitude: number | null;
  longitude: number | null;
  recordedAt: string | null;
  accuracyMeters?: number | null;
  geometry: RouteGeometryResult | null;
  thresholdMeters?: number;
  maxGpsAgeSeconds?: number;
  maxAccuracyMeters?: number;
  nowMs?: number;
}): RouteDeviationEvaluation {
  const thresholdMeters = input.thresholdMeters ?? 500;
  const maxGpsAgeSeconds = input.maxGpsAgeSeconds ?? 300;
  const maxAccuracyMeters = input.maxAccuracyMeters ?? 100;
  const nowMs = input.nowMs ?? Date.now();

  if (!isValidCoordPair(input.latitude, input.longitude)) {
    return {
      status: 'LOCATION_UNAVAILABLE',
      distanceOffRouteMeters: null,
      thresholdMeters,
      gpsAgeSeconds: null,
      shouldRecalculate: false,
      explanation: 'Ambulance coordinates are unavailable or invalid; deviation cannot be assessed.',
    };
  }
  const latNum = input.latitude as number;
  const lngNum = input.longitude as number;
  if (!input.geometry || input.geometry.coordinates.length < 2) {
    return {
      status: 'NO_GEOMETRY',
      distanceOffRouteMeters: null,
      thresholdMeters,
      gpsAgeSeconds: null,
      shouldRecalculate: false,
      explanation: 'No active route geometry is available to check deviation against.',
    };
  }
  const ts = input.recordedAt ? new Date(input.recordedAt).getTime() : NaN;
  if (Number.isNaN(ts)) {
    return {
      status: 'GPS_STALE',
      distanceOffRouteMeters: null,
      thresholdMeters,
      gpsAgeSeconds: null,
      shouldRecalculate: false,
      explanation: 'Ambulance location timestamp is missing; stale data cannot trigger a route deviation.',
    };
  }
  const gpsAgeSeconds = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (gpsAgeSeconds > maxGpsAgeSeconds) {
    return {
      status: 'GPS_STALE',
      distanceOffRouteMeters: null,
      thresholdMeters,
      gpsAgeSeconds,
      shouldRecalculate: false,
      explanation: `Last known GPS fix is ${gpsAgeSeconds}s old (limit ${maxGpsAgeSeconds}s); suppressing deviation alert.`,
    };
  }
  if (
    typeof input.accuracyMeters === 'number' &&
    Number.isFinite(input.accuracyMeters) &&
    input.accuracyMeters > maxAccuracyMeters
  ) {
    return {
      status: 'GPS_LOW_ACCURACY',
      distanceOffRouteMeters: null,
      thresholdMeters,
      gpsAgeSeconds,
      shouldRecalculate: false,
      explanation: `GPS accuracy (±${Math.round(input.accuracyMeters)}m) exceeds quality threshold (±${maxAccuracyMeters}m); treating as noise.`,
    };
  }

  const dist = computePointToPolylineDistanceMeters(latNum, lngNum, input.geometry);
  if (dist === null) {
    return {
      status: 'NO_GEOMETRY',
      distanceOffRouteMeters: null,
      thresholdMeters,
      gpsAgeSeconds,
      shouldRecalculate: false,
      explanation: 'Route geometry could not be evaluated.',
    };
  }
  const deviated = dist > thresholdMeters;
  return {
    status: deviated ? 'DEVIATED' : 'ON_ROUTE',
    distanceOffRouteMeters: dist,
    thresholdMeters,
    gpsAgeSeconds,
    shouldRecalculate: deviated,
    explanation: deviated
      ? `Ambulance is ${dist}m off the active route (threshold ${thresholdMeters}m). Recalculation recommended.`
      : `Ambulance is within ${dist}m of the active route (threshold ${thresholdMeters}m).`,
  };
}

/**
 * Default adapter transparently delegates to the Haversine straight-line fallback.
 * Never claims road-network routing, live traffic, or verified GPS tracking!
 */
export const simulatedFallbackRoutingProvider: RoutingProvider = {
  name: 'SIMULATED_HAVERSINE_FALLBACK',
  isVerifiedExternal: false,
  async calculate(req) {
    const valid =
      isValidCoordPair(req.originLat, req.originLng) &&
      isValidCoordPair(req.destLat, req.destLng);
    const nowIso = new Date().toISOString();

    if (!valid) {
      return {
        distanceMeters: null,
        etaSeconds: null,
        etaMinSeconds: null,
        etaMaxSeconds: null,
        etaRangeLabel: 'ETA unavailable (coordinates missing or invalid)',
        distanceBasis: 'LOCATION_UNAVAILABLE',
        etaSource: 'UNAVAILABLE',
        etaClassification: 'UNAVAILABLE',
        trafficStatus: 'UNKNOWN',
        isSimulated: true,
        routeConfidence: 'UNKNOWN',
        dataLimitations:
          'Origin or destination coordinates are missing or invalid; no route or ETA can be computed.',
        providerName: 'SIMULATED_HAVERSINE_FALLBACK',
        providerReference: null,
        calculatedAt: nowIso,
        lastLocationUpdatedAt: null,
        dataClassification: 'FALLBACK',
        geometry: null,
        durationSeconds: null,
        alternativeCount: 0,
        alternatives: [],
        alternativesNote: 'Alternatives unavailable because coordinates are missing or invalid.',
        routeStatus: 'UNAVAILABLE',
        warnings: ['Coordinates unavailable or out of WGS-84 range.'],
        cached: false,
      };
    }

    const base = estimateTravelFeasibility(req.originLat, req.originLng, req.destLat, req.destLng);
    const geometry = buildFallbackLine(req);
    const distMeters = base.distanceMeters;
    const durSec =
      base.etaMinSeconds !== null && base.etaMaxSeconds !== null
        ? Math.round((base.etaMinSeconds + base.etaMaxSeconds) / 2)
        : null;
    const warnings = [
      'Straight-line simulated fallback — NOT a road-network route.',
      'No live traffic feed configured; congestion adjustments are not applied.',
    ];
    if (req.transportMode === 'emergency_advisory') {
      warnings.push(
        'Emergency-specific road restrictions cannot be enforced by the simulated fallback provider.'
      );
    }

    return {
      ...base,
      etaClassification: 'APPLICATION_CALCULATED',
      trafficStatus: 'NO_TRAFFIC_DATA',
      providerName: 'SIMULATED_HAVERSINE_FALLBACK',
      providerReference: null,
      calculatedAt: nowIso,
      lastLocationUpdatedAt: null,
      dataClassification: 'FALLBACK',
      geometry,
      distanceMeters: distMeters,
      durationSeconds: durSec,
      alternativeCount: 0,
      alternatives: [],
      alternativesNote:
        'Alternative routes are unavailable when using the simulated Haversine fallback provider (no fabricated alternatives).',
      routeStatus: 'FALLBACK',
      warnings,
      cached: false,
    };
  },
};

export function createOsrmRoutingProvider(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch
): RoutingProvider {
  const normalized = baseUrl.replace(/\/+$/, '');
  return {
    name: 'OSRM',
    isVerifiedExternal: true,
    async calculate(req) {
      if (
        !isValidCoordPair(req.originLat, req.originLng) ||
        !isValidCoordPair(req.destLat, req.destLng)
      ) {
        return simulatedFallbackRoutingProvider.calculate(req);
      }

      const oLat = req.originLat as number;
      const oLng = req.originLng as number;
      const dLat = req.destLat as number;
      const dLng = req.destLng as number;
      const key = `osrm:v2:${req.alternatives ? 'alt' : 'one'}:${oLat.toFixed(4)},${oLng.toFixed(4)}:${dLat.toFixed(4)},${dLng.toFixed(4)}`;
      const db = await getDatabaseClient();
      if (db) {
        try {
          const cached = await db.query<{ payload: RoutingProviderResponse; expires_at: string | Date }>(
            `SELECT payload, expires_at FROM external_api_cache WHERE cache_key = $1`,
            [key]
          );
          const row = cached.rows[0];
          if (row && new Date(row.expires_at).getTime() > Date.now()) {
            return { ...row.payload, cached: true };
          }
        } catch {
          // Cache table may not exist in older unit-test fixtures
        }
      }

      const url = `${normalized}/route/v1/driving/${req.originLng},${req.originLat};${req.destLng},${req.destLat}?overview=full&geometries=geojson&alternatives=${req.alternatives ? 'true' : 'false'}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
      try {
        const res = await fetchImpl(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json', 'User-Agent': 'LifelineGrid-Demo/1.0' },
        });
        if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
        const json = await res.json();
        const parsed = OsrmResponseSchema.parse(json);
        if (parsed.code !== 'Ok') throw new Error(`OSRM code=${parsed.code}`);

        const nowIso = new Date().toISOString();
        const rankedOptions = rankRouteOptions(
          parsed.routes.map((r, idx) => {
            const dSec = Math.round(r.duration);
            return {
              routeId: `osrm-${crypto.createHash('sha1').update(`${key}:${idx}:${Math.round(r.distance)}`).digest('hex').slice(0, 12)}`,
              label: idx === 0 ? 'Primary Road Route (OSRM)' : `Alternative Road Route ${idx} (OSRM)`,
              geometry: r.geometry,
              distanceMeters: Math.round(r.distance),
              durationSeconds: dSec,
              etaMinSeconds: Math.max(60, Math.round(dSec * 0.9)),
              etaMaxSeconds: Math.max(120, Math.round(dSec * 1.25)),
              providerName: 'OSRM',
              calculatedAt: nowIso,
              trafficStatus: 'NO_TRAFFIC_DATA',
              isSimulated: false,
              distanceBasis: 'ROAD_NETWORK_OSRM',
              feasibility: 'FEASIBLE',
              restrictions: [
                'Standard driving profile — ambulance-only exemptions and live closures are not applied.',
              ],
              warnings: ['Live traffic data not incorporated by OSRM driving endpoint.'],
              isRecommended: false,
              selectionReason: '',
            };
          })
        );

        const primary = rankedOptions[0]!;
        const durSec = primary.durationSeconds;
        const altList = rankedOptions.slice(1);
        const warnings = [
          'OSRM provides OpenStreetMap road geometry without live traffic data.',
        ];
        if (req.transportMode === 'emergency_advisory') {
          warnings.push(
            'Driving profile does not grant or assume exemption from traffic signals or one-way restrictions.'
          );
        }

        const result: RoutingProviderResponse = {
          distanceMeters: primary.distanceMeters,
          etaSeconds: durSec,
          etaMinSeconds: primary.etaMinSeconds,
          etaMaxSeconds: primary.etaMaxSeconds,
          etaRangeLabel: `${Math.max(1, Math.round(primary.etaMinSeconds / 60))}–${Math.max(2, Math.round(primary.etaMaxSeconds / 60))} min`,
          distanceBasis: 'ROAD_NETWORK_OSRM',
          etaSource: 'VERIFIED_ROUTING_PROVIDER',
          etaClassification: 'PROVIDER_REPORTED',
          trafficStatus: 'NO_TRAFFIC_DATA',
          isSimulated: false,
          routeConfidence: 'MEDIUM',
          dataLimitations: 'Road-network geometry from OSRM/OpenStreetMap without live traffic feed.',
          providerName: 'OSRM',
          providerReference: normalized.includes('project-osrm.org')
            ? 'OSRM Public Demo (controlled use only)'
            : 'OSRM Self-Hosted',
          calculatedAt: nowIso,
          lastLocationUpdatedAt: null,
          dataClassification: 'EXTERNAL_GEOGRAPHICAL',
          geometry: primary.geometry,
          durationSeconds: durSec,
          alternativeCount: altList.length,
          alternatives: altList,
          alternativesNote:
            altList.length > 0
              ? `${altList.length} road-network alternative route(s) returned by OSRM.`
              : 'OSRM returned only one routable path; no alternative routes were available for this pair.',
          routeStatus: 'CALCULATED',
          warnings,
          cached: false,
        };

        if (db) {
          try {
            await db.query(
              `INSERT INTO external_api_cache (cache_key, provider, data_classification, payload, source_url, fetched_at, expires_at)
               VALUES ($1,'OSRM','EXTERNAL_GEOGRAPHICAL',$2::jsonb,$3,CURRENT_TIMESTAMP,$4)
               ON CONFLICT (cache_key) DO UPDATE SET
                 payload = EXCLUDED.payload, fetched_at = CURRENT_TIMESTAMP, expires_at = EXCLUDED.expires_at, last_error = NULL`,
              [key, JSON.stringify(result), url, new Date(Date.now() + ROUTE_CACHE_TTL_MS).toISOString()]
            );
          } catch {
            // Non-fatal cache write failure
          }
        }
        return result;
      } catch (err) {
        logger.warn(
          { provider: 'OSRM', err: err instanceof Error ? err.message : 'unknown' },
          'OSRM routing unavailable; using explicit SIMULATED_HAVERSINE_FALLBACK'
        );
        const fb = await simulatedFallbackRoutingProvider.calculate(req);
        return {
          ...fb,
          warnings: [
            ...fb.warnings,
            `External routing provider failed (${err instanceof Error ? err.message : 'unknown'}); fell back explicitly.`,
          ],
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function getRoutingProvider(): RoutingProvider {
  if (env.ROUTING_PROVIDER_MODE === 'osrm' && env.ROUTING_BASE_URL) {
    return createOsrmRoutingProvider(env.ROUTING_BASE_URL);
  }
  return simulatedFallbackRoutingProvider;
}
