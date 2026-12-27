import { z } from 'zod';
import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

export type DataClassification =
  | 'EXTERNAL_PUBLIC'
  | 'EXTERNAL_WEATHER'
  | 'EXTERNAL_GEOGRAPHICAL'
  | 'FALLBACK';

export interface IndicatorSpec {
  provider: 'WORLD_BANK' | 'WHO_GHO';
  code: string;
  name: string;
  description: string;
  unit: string;
  datasetName: string;
  license: string;
  methodologyNote: string;
}

export const WORLD_BANK_INDIA_INDICATORS: ReadonlyArray<IndicatorSpec> = [
  {
    provider: 'WORLD_BANK',
    code: 'SP.POP.TOTL',
    name: 'Population, total',
    description: 'Total midyear population estimates for India.',
    unit: 'people',
    datasetName: 'World Bank Open Data — World Development Indicators',
    license: 'CC BY 4.0',
    methodologyNote: 'National totals only; no state/district disaggregation.',
  },
  {
    provider: 'WORLD_BANK',
    code: 'SP.DYN.LE00.IN',
    name: 'Life expectancy at birth, total',
    description: 'Average number of years a newborn is expected to live.',
    unit: 'years',
    datasetName: 'World Bank Open Data — World Development Indicators',
    license: 'CC BY 4.0',
    methodologyNote: 'Annual national estimate; missing years remain null (never zeroed).',
  },
  {
    provider: 'WORLD_BANK',
    code: 'SH.XPD.CHEX.GD.ZS',
    name: 'Current health expenditure (% of GDP)',
    description: 'Level of current health expenditure expressed as a percentage of GDP.',
    unit: '% of GDP',
    datasetName: 'World Bank Open Data — World Development Indicators',
    license: 'CC BY 4.0',
    methodologyNote: 'Derived from WHO Global Health Expenditure Database.',
  },
  {
    provider: 'WORLD_BANK',
    code: 'SH.MED.PHYS.ZS',
    name: 'Physicians (per 1,000 people)',
    description: 'Generalist and specialist medical practitioners per 1,000 population.',
    unit: 'per 1,000',
    datasetName: 'World Bank Open Data — World Development Indicators',
    license: 'CC BY 4.0',
    methodologyNote: 'National workforce density; not real-time staffing availability.',
  },
  {
    provider: 'WORLD_BANK',
    code: 'SH.MED.BEDS.ZS',
    name: 'Hospital beds (per 1,000 people)',
    description: 'Inpatient beds available in public, private, general, and specialized hospitals.',
    unit: 'per 1,000',
    datasetName: 'World Bank Open Data — World Development Indicators',
    license: 'CC BY 4.0',
    methodologyNote: 'Historical national capacity; NOT current bed availability.',
  },
  {
    provider: 'WORLD_BANK',
    code: 'SH.STA.TRAF.P5',
    name: 'Mortality caused by road traffic injury (per 100,000 population)',
    description: 'Estimated road traffic fatal injury rate per 100,000 population.',
    unit: 'per 100,000',
    datasetName: 'World Bank Open Data — World Development Indicators',
    license: 'CC BY 4.0',
    methodologyNote: 'WHO-derived national modelled estimate; reporting lags apply.',
  },
];

export const WHO_GHO_INDICATORS: ReadonlyArray<IndicatorSpec> = [
  {
    provider: 'WHO_GHO',
    code: 'RS_198',
    name: 'Estimated road traffic death rate (per 100,000 population)',
    description: 'WHO Global Health Observatory road safety mortality indicator for India.',
    unit: 'per 100,000',
    datasetName: 'WHO Global Health Observatory (OData API)',
    license: 'CC BY-NC-SA 3.0 IGO',
    methodologyNote: 'National WHO modelled series; distinct from MoRTH/police crash tallies.',
  },
  {
    provider: 'WHO_GHO',
    code: 'WHOSIS_000001',
    name: 'Life expectancy at birth (years, both sexes)',
    description: 'WHO Global Health Observatory life expectancy estimate for India.',
    unit: 'years',
    datasetName: 'WHO Global Health Observatory (OData API)',
    license: 'CC BY-NC-SA 3.0 IGO',
    methodologyNote: 'Filtered strictly to SpatialDim=IND and Dim1=SEX_BTSX.',
  },
  {
    provider: 'WHO_GHO',
    code: 'HWF_0001',
    name: 'Medical doctors (per 10,000 population)',
    description: 'WHO Global Health Workforce density indicator for India.',
    unit: 'per 10,000',
    datasetName: 'WHO Global Health Observatory (OData API)',
    license: 'CC BY-NC-SA 3.0 IGO',
    methodologyNote: 'Note unit difference vs World Bank (per 10,000 vs per 1,000).',
  },
];

export const COMPARATOR_COUNTRIES = ['IND', 'USA', 'GBR', 'DEU', 'JPN'] as const;

export const TRICITY_WEATHER_LOCATIONS = [
  { key: 'chandigarh', label: 'Chandigarh Central', latitude: 30.7333, longitude: 76.7794 },
  { key: 'panchkula', label: 'Panchkula Sector Belt', latitude: 30.6942, longitude: 76.8606 },
  { key: 'mohali', label: 'Mohali Phase Corridor', latitude: 30.7046, longitude: 76.7179 },
] as const;

const WORLD_BANK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const PROVIDER_TIMEOUT_MS = 8_000;

const WorldBankRowSchema = z.object({
  indicator: z.object({ id: z.string(), value: z.string() }),
  country: z.object({ id: z.string(), value: z.string() }),
  countryiso3code: z.string().optional(),
  date: z.string(),
  value: z.number().nullable(),
});

const WhoRowSchema = z.object({
  IndicatorCode: z.string(),
  SpatialDim: z.string(),
  TimeDim: z.number().int(),
  NumericValue: z.number().nullable().optional(),
  Dim1: z.string().nullable().optional(),
});

const OpenMeteoSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string().optional(),
  elevation: z.number().optional(),
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number().optional(),
    precipitation: z.number().optional(),
    wind_speed_10m: z.number().optional(),
    weather_code: z.number().optional(),
  }),
});

export interface PublicStatSeriesRow {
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

export function computeYoyChangePct(
  currentValue: number | null,
  previousValue: number | null
): number | null {
  if (currentValue === null || previousValue === null) return null;
  if (previousValue === 0) return null;
  return Number((((currentValue - previousValue) / previousValue) * 100).toFixed(2));
}

async function fetchJsonWithTimeout(url: string, timeoutMs = PROVIDER_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'LifelineGrid-Demo/1.0' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function upsertPublicStat(
  db: DatabaseClient,
  row: {
    provider: 'WORLD_BANK' | 'WHO_GHO' | 'DATA_GOV_IN';
    indicatorCode: string;
    indicatorName: string;
    description: string;
    value: number | null;
    unit: string;
    countryCode: string;
    regionLabel: string;
    reportingYear: number;
    datasetName: string;
    sourceUrl: string;
    license: string;
    methodologyNote: string;
    sourceUpdatedAt: string | null;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO public_stat_observations (
       provider, indicator_code, indicator_name, description, value, unit,
       country_code, region_label, reporting_year, dataset_name, source_url,
       license, methodology_note, data_classification, source_updated_at, retrieved_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'EXTERNAL_PUBLIC',$14,CURRENT_TIMESTAMP)
     ON CONFLICT (provider, indicator_code, country_code, reporting_year)
     DO UPDATE SET
       indicator_name = EXCLUDED.indicator_name,
       description = EXCLUDED.description,
       value = EXCLUDED.value,
       unit = EXCLUDED.unit,
       region_label = EXCLUDED.region_label,
       dataset_name = EXCLUDED.dataset_name,
       source_url = EXCLUDED.source_url,
       license = EXCLUDED.license,
       methodology_note = EXCLUDED.methodology_note,
       source_updated_at = EXCLUDED.source_updated_at,
       retrieved_at = CURRENT_TIMESTAMP`,
    [
      row.provider,
      row.indicatorCode,
      row.indicatorName,
      row.description,
      row.value,
      row.unit,
      row.countryCode,
      row.regionLabel,
      row.reportingYear,
      row.datasetName,
      row.sourceUrl,
      row.license,
      row.methodologyNote,
      row.sourceUpdatedAt,
    ]
  );
}

export async function refreshWorldBankStats(
  db: DatabaseClient,
  fetchFn: (url: string) => Promise<unknown> = fetchJsonWithTimeout
): Promise<{ fetched: number; failed: string[] }> {
  let fetched = 0;
  const failed: string[] = [];

  for (const spec of WORLD_BANK_INDIA_INDICATORS) {
    const countries = spec.code === 'SH.MED.BEDS.ZS' || spec.code === 'SH.MED.PHYS.ZS'
      ? COMPARATOR_COUNTRIES.join(';')
      : 'IND';
    const url = `https://api.worldbank.org/v2/country/${countries}/indicator/${encodeURIComponent(spec.code)}?format=json&per_page=100&mrv=12`;
    try {
      const raw = await fetchFn(url);
      if (!Array.isArray(raw) || raw.length < 2 || !Array.isArray(raw[1])) {
        throw new Error('Unexpected World Bank JSON envelope');
      }
      const meta = raw[0] as { lastupdated?: string } | null;
      const sourceUpdatedAt = typeof meta?.lastupdated === 'string' ? meta.lastupdated : null;

      for (const item of raw[1]) {
        const parsed = WorldBankRowSchema.safeParse(item);
        if (!parsed.success) continue;
        const year = Number(parsed.data.date);
        if (!Number.isInteger(year) || year < 1960 || year > 2100) continue;
        const iso3 = parsed.data.countryiso3code || parsed.data.country.id;
        await upsertPublicStat(db, {
          provider: 'WORLD_BANK',
          indicatorCode: spec.code,
          indicatorName: spec.name,
          description: spec.description,
          value: parsed.data.value,
          unit: spec.unit,
          countryCode: iso3,
          regionLabel: parsed.data.country.value,
          reportingYear: year,
          datasetName: spec.datasetName,
          sourceUrl: url,
          license: spec.license,
          methodologyNote: spec.methodologyNote,
          sourceUpdatedAt,
        });
        fetched += 1;
      }
    } catch (err) {
      const msg = `${spec.code}: ${err instanceof Error ? err.message : 'fetch failed'}`;
      failed.push(msg);
      logger.warn({ provider: 'WORLD_BANK', indicator: spec.code, err: msg }, 'World Bank refresh failed; preserving previous valid records');
    }
  }

  return { fetched, failed };
}

export async function refreshWhoGhoStats(
  db: DatabaseClient,
  fetchFn: (url: string) => Promise<unknown> = fetchJsonWithTimeout
): Promise<{ fetched: number; failed: string[] }> {
  let fetched = 0;
  const failed: string[] = [];

  for (const spec of WHO_GHO_INDICATORS) {
    const filter =
      spec.code === 'WHOSIS_000001'
        ? `SpatialDim%20eq%20%27IND%27%20and%20Dim1%20eq%20%27SEX_BTSX%27`
        : `SpatialDim%20eq%20%27IND%27`;
    const url = `https://ghoapi.azureedge.net/api/${encodeURIComponent(spec.code)}?$filter=${filter}&$top=25`;
    try {
      const raw = (await fetchFn(url)) as { value?: unknown[] };
      if (!raw || !Array.isArray(raw.value)) {
        throw new Error('Unexpected WHO GHO OData envelope');
      }
      for (const item of raw.value) {
        const parsed = WhoRowSchema.safeParse(item);
        if (!parsed.success) continue;
        // Prefer total/both-sexes aggregate rows where Dim1 exists
        if (parsed.data.Dim1 && !['SEX_BTSX', 'TOTAL', ''].includes(parsed.data.Dim1)) continue;
        await upsertPublicStat(db, {
          provider: 'WHO_GHO',
          indicatorCode: spec.code,
          indicatorName: spec.name,
          description: spec.description,
          value: parsed.data.NumericValue ?? null,
          unit: spec.unit,
          countryCode: 'IND',
          regionLabel: 'India',
          reportingYear: parsed.data.TimeDim,
          datasetName: spec.datasetName,
          sourceUrl: url,
          license: spec.license,
          methodologyNote: spec.methodologyNote,
          sourceUpdatedAt: null,
        });
        fetched += 1;
      }
    } catch (err) {
      const msg = `${spec.code}: ${err instanceof Error ? err.message : 'fetch failed'}`;
      failed.push(msg);
      logger.warn({ provider: 'WHO_GHO', indicator: spec.code, err: msg }, 'WHO GHO refresh failed; preserving previous valid records');
    }
  }

  return { fetched, failed };
}

export async function getTricityWeather(
  db: DatabaseClient,
  options: { forceRefresh?: boolean; fetchFn?: (url: string) => Promise<unknown> } = {}
): Promise<WeatherSnapshot[]> {
  if (!env.OPEN_METEO_ENABLED) {
    return [];
  }
  const fetchFn = options.fetchFn ?? fetchJsonWithTimeout;
  const results: WeatherSnapshot[] = [];

  for (const loc of TRICITY_WEATHER_LOCATIONS) {
    const cacheKey = `open-meteo:current:${loc.key}`;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&timezone=auto`;

    const cachedRes = await db.query<{
      payload: WeatherSnapshot;
      source_url: string | null;
      fetched_at: string | Date;
      expires_at: string | Date;
      last_error: string | null;
    }>(
      `SELECT payload, source_url, fetched_at, expires_at, last_error
       FROM external_api_cache WHERE cache_key = $1`,
      [cacheKey]
    );
    const cached = cachedRes.rows[0];
    const now = Date.now();
    if (
      cached &&
      !options.forceRefresh &&
      new Date(cached.expires_at).getTime() > now
    ) {
      results.push(cached.payload);
      continue;
    }

    try {
      const raw = await fetchFn(url);
      const parsed = OpenMeteoSchema.parse(raw);
      const fetchedAt = new Date().toISOString();
      const snapshot: WeatherSnapshot = {
        key: loc.key,
        label: loc.label,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        elevationMeters: parsed.elevation ?? null,
        timezone: parsed.timezone ?? 'Asia/Kolkata',
        observedAt: parsed.current.time,
        temperatureC: parsed.current.temperature_2m,
        relativeHumidityPct: parsed.current.relative_humidity_2m ?? null,
        precipitationMm: parsed.current.precipitation ?? null,
        windSpeedKph: parsed.current.wind_speed_10m ?? null,
        weatherCode: parsed.current.weather_code ?? null,
        dataClassification: 'EXTERNAL_WEATHER',
        source: 'Open-Meteo (non-commercial free API)',
        sourceUrl: url,
        license: 'CC BY 4.0',
        fetchedAt,
        isStaleFallback: false,
        lastError: null,
      };
      const expiresAt = new Date(now + WEATHER_CACHE_TTL_MS).toISOString();
      await db.query(
        `INSERT INTO external_api_cache (cache_key, provider, data_classification, payload, source_url, fetched_at, expires_at, last_error)
         VALUES ($1,'OPEN_METEO','EXTERNAL_WEATHER',$2::jsonb,$3,$4,$5,NULL)
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload,
           source_url = EXCLUDED.source_url,
           fetched_at = EXCLUDED.fetched_at,
           expires_at = EXCLUDED.expires_at,
           last_error = NULL`,
        [cacheKey, JSON.stringify(snapshot), url, fetchedAt, expiresAt]
      );
      results.push(snapshot);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Open-Meteo unavailable';
      if (cached) {
        await db.query(
          `UPDATE external_api_cache SET last_error = $2 WHERE cache_key = $1`,
          [cacheKey, msg]
        );
        results.push({
          ...cached.payload,
          dataClassification: 'FALLBACK',
          isStaleFallback: true,
          lastError: msg,
        });
      } else {
        logger.warn({ provider: 'OPEN_METEO', location: loc.key, err: msg }, 'Open-Meteo unavailable and no cached reading exists');
      }
    }
  }

  return results;
}

export async function getPublicStatsOverview(
  db: DatabaseClient,
  options: { countryCode?: string; provider?: string } = {}
): Promise<{
  series: Record<string, PublicStatSeriesRow[]>;
  comparison: PublicStatSeriesRow[];
  lastRetrievedAt: string | null;
  totalObservations: number;
  providers: ReturnType<typeof getProviderCatalog>;
}> {
  const countryCode = (options.countryCode || 'IND').toUpperCase();
  const params: unknown[] = [countryCode];
  let providerClause = '';
  if (options.provider) {
    params.push(options.provider.toUpperCase());
    providerClause = ` AND provider = $2`;
  }

  const rowsRes = await db.query<{
    provider: string;
    indicator_code: string;
    indicator_name: string;
    description: string | null;
    value: number | null;
    unit: string;
    country_code: string;
    region_label: string;
    reporting_year: number;
    dataset_name: string;
    source_url: string;
    license: string;
    methodology_note: string | null;
    source_updated_at: string | null;
    retrieved_at: string | Date;
  }>(
    `SELECT provider, indicator_code, indicator_name, description, value, unit,
            country_code, region_label, reporting_year, dataset_name, source_url,
            license, methodology_note, source_updated_at, retrieved_at
     FROM public_stat_observations
     WHERE country_code = $1${providerClause}
     ORDER BY provider ASC, indicator_code ASC, reporting_year ASC`,
    params
  );

  const series: Record<string, PublicStatSeriesRow[]> = {};
  let latestRetrieved: string | null = null;

  for (const r of rowsRes.rows) {
    const key = `${r.provider}:${r.indicator_code}`;
    const bucket = series[key] ?? [];
    const prev = bucket.length > 0 ? bucket[bucket.length - 1]!.value : null;
    const retrievedIso =
      r.retrieved_at instanceof Date ? r.retrieved_at.toISOString() : String(r.retrieved_at);
    if (!latestRetrieved || retrievedIso > latestRetrieved) {
      latestRetrieved = retrievedIso;
    }
    bucket.push({
      provider: r.provider,
      indicatorCode: r.indicator_code,
      indicatorName: r.indicator_name,
      description: r.description,
      value: r.value,
      unit: r.unit,
      countryCode: r.country_code,
      regionLabel: r.region_label,
      reportingYear: r.reporting_year,
      datasetName: r.dataset_name,
      sourceUrl: r.source_url,
      license: r.license,
      methodologyNote: r.methodology_note,
      dataClassification: 'EXTERNAL_PUBLIC',
      sourceUpdatedAt: r.source_updated_at,
      retrievedAt: retrievedIso,
      yoyChangePct: computeYoyChangePct(r.value, prev),
    });
    series[key] = bucket;
  }

  // Latest available value per comparator country for hospital beds & physicians
  const compRes = await db.query<{
    provider: string;
    indicator_code: string;
    indicator_name: string;
    description: string | null;
    value: number | null;
    unit: string;
    country_code: string;
    region_label: string;
    reporting_year: number;
    dataset_name: string;
    source_url: string;
    license: string;
    methodology_note: string | null;
    source_updated_at: string | null;
    retrieved_at: string | Date;
  }>(
    `SELECT DISTINCT ON (indicator_code, country_code)
            provider, indicator_code, indicator_name, description, value, unit,
            country_code, region_label, reporting_year, dataset_name, source_url,
            license, methodology_note, source_updated_at, retrieved_at
     FROM public_stat_observations
     WHERE provider = 'WORLD_BANK'
       AND indicator_code IN ('SH.MED.BEDS.ZS', 'SH.MED.PHYS.ZS')
       AND value IS NOT NULL
     ORDER BY indicator_code ASC, country_code ASC, reporting_year DESC`
  );

  const comparison: PublicStatSeriesRow[] = compRes.rows.map((r) => ({
    provider: r.provider,
    indicatorCode: r.indicator_code,
    indicatorName: r.indicator_name,
    description: r.description,
    value: r.value,
    unit: r.unit,
    countryCode: r.country_code,
    regionLabel: r.region_label,
    reportingYear: r.reporting_year,
    datasetName: r.dataset_name,
    sourceUrl: r.source_url,
    license: r.license,
    methodologyNote: r.methodology_note,
    dataClassification: 'EXTERNAL_PUBLIC',
    sourceUpdatedAt: r.source_updated_at,
    retrievedAt:
      r.retrieved_at instanceof Date ? r.retrieved_at.toISOString() : String(r.retrieved_at),
    yoyChangePct: null,
  }));

  return {
    series,
    comparison,
    lastRetrievedAt: latestRetrieved,
    totalObservations: rowsRes.rows.length,
    providers: getProviderCatalog(),
  };
}

export function getProviderCatalog() {
  return [
    {
      key: 'OPENFREEMAP',
      name: 'OpenFreeMap',
      purpose: 'Interactive vector map tiles (via MapLibre GL JS)',
      freeTier: 'COMPLETELY_FREE_NO_KEY',
      apiKeyRequired: false,
      configured: Boolean(env.MAP_STYLE_URL),
      license: 'ODbL (OSM data) / open-source styles',
      url: 'https://openfreemap.org/',
      notes: 'Requires visible OpenStreetMap/OpenFreeMap attribution. Offline bulk scraping prohibited.',
    },
    {
      key: 'OSRM',
      name: 'OSRM Routing Engine',
      purpose: 'Driving routes, GeoJSON geometry, distance & baseline ETA',
      freeTier: 'OPEN_SOURCE_SELF_HOSTABLE',
      apiKeyRequired: false,
      configured: env.ROUTING_PROVIDER_MODE === 'osrm' && Boolean(env.ROUTING_BASE_URL),
      license: 'BSD-2-Clause',
      url: 'https://project-osrm.org/',
      notes: 'Self-hosting recommended for guaranteed uptime; Haversine fallback active when unconfigured/unreachable.',
    },
    {
      key: 'OPEN_METEO',
      name: 'Open-Meteo',
      purpose: 'Live regional weather context (Tricity)',
      freeTier: 'FREE_NON_COMMERCIAL_NO_KEY',
      apiKeyRequired: false,
      configured: env.OPEN_METEO_ENABLED,
      license: 'CC BY 4.0 (data) / AGPLv3 (server)',
      url: 'https://open-meteo.com/',
      notes: 'Free tier limit: 600/min, 5k/hr, 10k/day. Non-commercial use only; cached 15 min server-side.',
    },
    {
      key: 'WORLD_BANK',
      name: 'World Bank Indicators API v2',
      purpose: 'India & global demographic, health-expenditure, bed, physician & road-mortality stats',
      freeTier: 'COMPLETELY_FREE_NO_KEY',
      apiKeyRequired: false,
      configured: true,
      license: 'CC BY 4.0',
      url: 'https://api.worldbank.org/v2/',
      notes: 'Annual/periodic reporting; cached 24h in database.',
    },
    {
      key: 'WHO_GHO',
      name: 'WHO Global Health Observatory (OData)',
      purpose: 'WHO road traffic mortality, life expectancy & workforce density',
      freeTier: 'COMPLETELY_FREE_NO_KEY',
      apiKeyRequired: false,
      configured: true,
      license: 'CC BY-NC-SA 3.0 IGO',
      url: 'https://www.who.int/data/gho/info/gho-odata-api',
      notes: 'Annual/periodic modelled national series; preserved with reporting years.',
    },
    {
      key: 'DATA_GOV_IN',
      name: 'Open Government Data Platform India (data.gov.in)',
      purpose: 'State-wise Indian road-accident & health-infrastructure datasets',
      freeTier: 'FREE_WITH_API_KEY',
      apiKeyRequired: true,
      configured: Boolean(env.DATA_GOV_IN_API_KEY),
      license: 'GODL-India',
      url: 'https://data.gov.in/',
      notes: env.DATA_GOV_IN_API_KEY
        ? 'API key configured. Set a verified dataset resource ID to ingest.'
        : 'UNCONFIGURED — register free at data.gov.in, copy API key from My Account -> API Key, set DATA_GOV_IN_API_KEY in backend/.env.',
    },
  ];
}

export async function shouldAutoRefreshPublicStats(db: DatabaseClient): Promise<boolean> {
  const res = await db.query<{ latest: string | Date | null; cnt: string }>(
    `SELECT MAX(retrieved_at) AS latest, COUNT(*)::text AS cnt FROM public_stat_observations`
  );
  const cnt = Number(res.rows[0]?.cnt ?? 0);
  if (cnt === 0) return true;
  const latest = res.rows[0]?.latest;
  if (!latest) return true;
  return Date.now() - new Date(latest).getTime() > WORLD_BANK_CACHE_TTL_MS;
}
