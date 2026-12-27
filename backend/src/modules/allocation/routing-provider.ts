import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { TravelEstimate } from './allocation.types.js';
import { estimateTravelFeasibility } from './travel-estimation.service.js';

export type RoutingProviderSource =
  | 'SIMULATED_HAVERSINE_FALLBACK'
  | 'MANUAL_CREW_UPDATE'
  | 'VERIFIED_ROUTING_PROVIDER'
  | 'UNAVAILABLE';

export interface RoutingProviderRequest {
  originLat: number | null;
  originLng: number | null;
  destLat: number | null;
  destLng: number | null;
  alternatives?: boolean;
}

export interface RouteGeometryResult {
  type: 'LineString';
  coordinates: Array<[number, number]>; // [lng, lat]
}

export interface RoutingProviderResponse extends Omit<TravelEstimate, 'etaSource' | 'isSimulated' | 'distanceBasis'> {
  distanceBasis: 'STRAIGHT_LINE_SIMULATED' | 'ROAD_NETWORK_OSRM' | 'LOCATION_UNAVAILABLE';
  etaSource: RoutingProviderSource;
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

/**
 * Default adapter transparently delegates to the Haversine straight-line fallback.
 * Never claims road-network routing, live traffic, or verified GPS tracking!
 */
export const simulatedFallbackRoutingProvider: RoutingProvider = {
  name: 'SIMULATED_HAVERSINE_FALLBACK',
  isVerifiedExternal: false,
  async calculate(req) {
    const base = estimateTravelFeasibility(req.originLat, req.originLng, req.destLat, req.destLng);
    const geometry = buildFallbackLine(req);
    const distMeters = base.distanceMeters;
    const durSec =
      base.etaMinSeconds !== null && base.etaMaxSeconds !== null
        ? Math.round((base.etaMinSeconds + base.etaMaxSeconds) / 2)
        : null;
    return {
      ...base,
      providerName: 'SIMULATED_HAVERSINE_FALLBACK',
      providerReference: null,
      calculatedAt: new Date().toISOString(),
      lastLocationUpdatedAt: null,
      dataClassification: 'FALLBACK',
      geometry,
      distanceMeters: distMeters,
      durationSeconds: durSec,
      alternativeCount: 0,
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
        req.originLat === null ||
        req.originLng === null ||
        req.destLat === null ||
        req.destLng === null
      ) {
        return simulatedFallbackRoutingProvider.calculate(req);
      }

      const key = `osrm:${req.originLat.toFixed(4)},${req.originLng.toFixed(4)}:${req.destLat.toFixed(4)},${req.destLng.toFixed(4)}`;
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

        const primary = parsed.routes[0]!;
        const durSec = Math.round(primary.duration);
        const result: RoutingProviderResponse = {
          distanceMeters: Math.round(primary.distance),
          etaSeconds: durSec,
          etaMinSeconds: Math.max(60, Math.round(durSec * 0.9)),
          etaMaxSeconds: Math.max(120, Math.round(durSec * 1.25)),
          etaRangeLabel: `${Math.max(1, Math.round((durSec * 0.9) / 60))}–${Math.max(2, Math.round((durSec * 1.25) / 60))} min`,
          distanceBasis: 'ROAD_NETWORK_OSRM',
          etaSource: 'VERIFIED_ROUTING_PROVIDER',
          isSimulated: false,
          routeConfidence: 'MEDIUM',
          dataLimitations: 'Road-network geometry from OSRM/OpenStreetMap without live traffic feed.',
          providerName: 'OSRM',
          providerReference: normalized.includes('project-osrm.org')
            ? 'OSRM Public Demo (controlled use only)'
            : 'OSRM Self-Hosted',
          calculatedAt: new Date().toISOString(),
          lastLocationUpdatedAt: null,
          dataClassification: 'EXTERNAL_GEOGRAPHICAL',
          geometry: primary.geometry,
          durationSeconds: durSec,
          alternativeCount: Math.max(0, parsed.routes.length - 1),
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
        return simulatedFallbackRoutingProvider.calculate(req);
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
