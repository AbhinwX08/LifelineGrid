import { apiGet, apiPost } from './http-client';

export interface PublicStatRow {
  provider: string;
  indicatorCode: string;
  indicatorName: string;
  description: string | null;
  value: number | null;
  unit: string;
  countryCode: string;
  regionLabel: string;
  reportingYear: number;
  datasetName: string;
  sourceUrl: string;
  license: string;
  methodologyNote: string | null;
  dataClassification: 'EXTERNAL_PUBLIC';
  sourceUpdatedAt: string | null;
  retrievedAt: string;
  yoyChangePct: number | null;
}

export interface ProviderCatalogEntry {
  key: string;
  name: string;
  purpose: string;
  freeTier: string;
  apiKeyRequired: boolean;
  configured: boolean;
  license: string;
  url: string;
  notes: string;
}

export interface PublicStatsOverviewPayload {
  dataClassification: 'EXTERNAL_PUBLIC';
  disclaimer: string;
  series: Record<string, PublicStatRow[]>;
  comparison: PublicStatRow[];
  lastRetrievedAt: string | null;
  totalObservations: number;
  providers: ProviderCatalogEntry[];
}

export interface WeatherSnapshot {
  key: string;
  label: string;
  latitude: number;
  longitude: number;
  elevationMeters: number | null;
  timezone: string;
  observedAt: string;
  temperatureC: number;
  relativeHumidityPct: number | null;
  precipitationMm: number | null;
  windSpeedKph: number | null;
  weatherCode: number | null;
  dataClassification: 'EXTERNAL_WEATHER' | 'FALLBACK';
  source: string;
  sourceUrl: string;
  license: string;
  fetchedAt: string;
  isStaleFallback: boolean;
  lastError: string | null;
}

export interface WeatherPayload {
  dataClassification: string;
  disclaimer: string;
  locations: WeatherSnapshot[];
}

export async function fetchPublicStatsOverview(signal?: AbortSignal) {
  const res = await apiGet<PublicStatsOverviewPayload>('/public-stats/overview', signal);
  return res.data;
}

export async function fetchTricityWeather(refresh = false, signal?: AbortSignal) {
  const res = await apiGet<WeatherPayload>(`/public-stats/weather${refresh ? '?refresh=true' : ''}`, signal);
  return res.data;
}

export async function refreshPublicStatsApi() {
  const res = await apiPost<{
    refreshedAt: string;
    worldBank: { fetched: number; failed: string[] };
    whoGho: { fetched: number; failed: string[] };
    openMeteoLocations: number;
    openMeteoFallbacks: number;
  }>('/public-stats/refresh', {});
  return res.data;
}
