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
}

export interface RoutingProviderResponse extends TravelEstimate {
  providerName: string;
  providerReference: string | null;
  calculatedAt: string;
  lastLocationUpdatedAt: string | null;
}

export interface RoutingProvider {
  readonly name: string;
  readonly isVerifiedExternal: boolean;
  calculate(req: RoutingProviderRequest): Promise<RoutingProviderResponse>;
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
    return {
      ...base,
      providerName: 'SIMULATED_HAVERSINE_FALLBACK',
      providerReference: null,
      calculatedAt: new Date().toISOString(),
      lastLocationUpdatedAt: null,
    };
  },
};

export function getRoutingProvider(): RoutingProvider {
  // Plug in verified OSRM/Valhalla/commercial router here once credentials & contracts exist.
  return simulatedFallbackRoutingProvider;
}
