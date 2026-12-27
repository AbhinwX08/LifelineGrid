import type { ZodType } from 'zod';

/**
 * Explicit external/internal data source provenance states.
 * Never silently substitute synthetic data for a failed live request.
 */
export type DataSourceState =
  | 'LIVE_SOURCE'
  | 'CACHED_SOURCE'
  | 'SYNTHETIC_DEMO'
  | 'UNVERIFIED'
  | 'STALE'
  | 'UNAVAILABLE'
  | 'INVALID_RESPONSE';

export interface ExternalSourceEnvelope<T> {
  sourceState: DataSourceState;
  provider: string;
  sourceUrl: string | null;
  retrievedAt: string;
  expiresAt: string | null;
  freshnessSeconds: number | null;
  attempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  data: T | null;
}

export interface OutboundHostPolicy {
  allowedHosts: ReadonlyArray<string>;
  allowHttpLocalhost?: boolean;
}

export interface ReliableFetchOptions<T> {
  provider: string;
  url: string;
  schema: ZodType<T>;
  hostPolicy: OutboundHostPolicy;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  maxRetryAfterMs?: number;
  maxResponseBytes?: number;
  userAgent?: string;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  randomImpl?: () => number;
  circuitBreaker?: CircuitBreaker;
}

const DEFAULT_TIMEOUT_MS = 6_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_BACKOFF_MS = 200;
const DEFAULT_MAX_RETRY_AFTER_MS = 5_000;
const DEFAULT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB

const BLOCKED_QUERY_PARAM_KEYS = new Set([
  'patient',
  'patient_id',
  'patientid',
  'patient_name',
  'phone',
  'mobile',
  'email',
  'ssn',
  'aadhaar',
  'diagnosis',
  'symptoms',
  'clinical_notes',
]);

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function isPrivateOrMetadataHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

/**
 * Validates an outbound URL against SSRF, protocol, allowlist, and PII query-leak rules.
 */
export function validateOutboundUrl(
  rawUrl: string,
  policy: OutboundHostPolicy
): { ok: true; url: URL } | { ok: false; code: string; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, code: 'INVALID_URL', message: 'Outbound URL is malformed.' };
  }

  const hostLower = parsed.hostname.toLowerCase();
  const isLocalHttpAllowed =
    Boolean(policy.allowHttpLocalhost) &&
    parsed.protocol === 'http:' &&
    (hostLower === 'localhost' || hostLower === '127.0.0.1');

  if (parsed.protocol !== 'https:' && !isLocalHttpAllowed) {
    return {
      ok: false,
      code: 'DISALLOWED_PROTOCOL',
      message: `Protocol ${parsed.protocol} is not permitted for outbound API calls.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'EMBEDDED_CREDENTIALS_DISALLOWED',
      message: 'Outbound URLs must not embed credentials.',
    };
  }

  if (!isLocalHttpAllowed && parsed.port && parsed.port !== '443') {
    return {
      ok: false,
      code: 'DISALLOWED_PORT',
      message: `Port "${parsed.port}" is not permitted for outbound HTTPS calls.`,
    };
  }

  if (!isLocalHttpAllowed && isPrivateOrMetadataHost(hostLower)) {
    return {
      ok: false,
      code: 'SSRF_BLOCKED_HOST',
      message: 'Private, loopback, or metadata hosts are blocked for outbound requests.',
    };
  }

  const allowedSet = new Set(policy.allowedHosts.map((h) => h.toLowerCase()));
  if (!allowedSet.has(hostLower)) {
    return {
      ok: false,
      code: 'HOST_NOT_ALLOWLISTED',
      message: `Host "${hostLower}" is not in the configured outbound allowlist.`,
    };
  }

  for (const key of parsed.searchParams.keys()) {
    if (BLOCKED_QUERY_PARAM_KEYS.has(key.toLowerCase())) {
      return {
        ok: false,
        code: 'PII_QUERY_PARAM_BLOCKED',
        message: `Sensitive query parameter "${key}" must not be transmitted to external APIs.`,
      };
    }
  }

  return { ok: true, url: parsed };
}

/**
 * Deterministic coordinate validator for geospatial API boundaries.
 */
export function validateCoordinatePair(
  lat: unknown,
  lng: unknown,
  options?: { rejectNullIsland?: boolean }
): { ok: true; lat: number; lng: number } | { ok: false; reason: string } {
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return { ok: false, reason: 'NON_NUMERIC_COORDINATE' };
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, reason: 'NON_FINITE_COORDINATE' };
  }
  if (lat < -90 || lat > 90) {
    return { ok: false, reason: 'LATITUDE_OUT_OF_RANGE' };
  }
  if (lng < -180 || lng > 180) {
    return { ok: false, reason: 'LONGITUDE_OUT_OF_RANGE' };
  }
  if (options?.rejectNullIsland && lat === 0 && lng === 0) {
    return { ok: false, reason: 'NULL_ISLAND_COORDINATE' };
  }
  return { ok: true, lat, lng };
}

/**
 * Classifies data freshness honestly relative to a reference UTC timestamp.
 */
export function classifyFreshness(
  retrievedAtIso: string,
  maxAgeSeconds: number,
  nowMs: number = Date.now()
): { state: 'LIVE_SOURCE' | 'CACHED_SOURCE' | 'STALE' | 'INVALID_RESPONSE'; ageSeconds: number | null } {
  const ts = Date.parse(retrievedAtIso);
  if (!Number.isFinite(ts) || maxAgeSeconds < 0) {
    return { state: 'INVALID_RESPONSE', ageSeconds: null };
  }
  const ageSeconds = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (ageSeconds > maxAgeSeconds) {
    return { state: 'STALE', ageSeconds };
  }
  return { state: ageSeconds <= 60 ? 'LIVE_SOURCE' : 'CACHED_SOURCE', ageSeconds };
}

/**
 * Minimal deterministic circuit breaker per external provider.
 */
export class CircuitBreaker {
  private failures = 0;
  private openUntilMs = 0;

  constructor(
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 30_000,
    private readonly nowFn: () => number = () => Date.now()
  ) {}

  canExecute(): boolean {
    if (this.openUntilMs === 0) return true;
    return this.nowFn() >= this.openUntilMs;
  }

  getState(): 'CLOSED' | 'OPEN' | 'HALF_OPEN' {
    if (this.openUntilMs === 0) return 'CLOSED';
    return this.nowFn() >= this.openUntilMs ? 'HALF_OPEN' : 'OPEN';
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openUntilMs = 0;
  }

  recordFailure(): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.openUntilMs = this.nowFn() + this.cooldownMs;
    }
  }
}

function parseRetryAfterMs(headerValue: string | null, maxMs: number): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(maxMs, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    return Math.min(maxMs, Math.max(0, delta));
  }
  return null;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Executes a validated, allowlisted, bounded-retry HTTP GET request and returns
 * an explicit ExternalSourceEnvelope. Never silently falls back to synthetic data.
 */
export async function fetchValidatedExternalJson<T>(
  options: ReliableFetchOptions<T>
): Promise<ExternalSourceEnvelope<T>> {
  const retrievedAt = new Date().toISOString();
  const urlCheck = validateOutboundUrl(options.url, options.hostPolicy);
  if (!urlCheck.ok) {
    return {
      sourceState: 'UNAVAILABLE',
      provider: options.provider,
      sourceUrl: null,
      retrievedAt,
      expiresAt: null,
      freshnessSeconds: null,
      attempts: 0,
      errorCode: urlCheck.code,
      errorMessage: urlCheck.message,
      data: null,
    };
  }

  if (options.circuitBreaker && !options.circuitBreaker.canExecute()) {
    return {
      sourceState: 'UNAVAILABLE',
      provider: options.provider,
      sourceUrl: urlCheck.url.toString(),
      retrievedAt,
      expiresAt: null,
      freshnessSeconds: null,
      attempts: 0,
      errorCode: 'CIRCUIT_OPEN',
      errorMessage: `Circuit breaker is OPEN for provider "${options.provider}".`,
      data: null,
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  const randomImpl = options.randomImpl ?? Math.random;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
  const maxRetryAfterMs = options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;

  let attempts = 0;
  let lastErrorCode = 'NETWORK_ERROR';
  let lastErrorMessage = 'External API request failed.';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    attempts = attempt + 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let retryDelayMs: number | null = null;

    try {
      const response = await fetchImpl(urlCheck.url.toString(), {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': options.userAgent ?? 'LifelineGrid-Demo/1.0 (https://github.com/AbhinwX08/LifelineGrid)',
          ...(options.headers ?? {}),
        },
      });

      if (!response.ok) {
        lastErrorCode = `HTTP_${response.status}`;
        lastErrorMessage = `Provider returned HTTP ${response.status}.`;
        if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < maxRetries) {
          const retryAfterMs =
            response.status === 429
              ? parseRetryAfterMs(response.headers.get('retry-after'), maxRetryAfterMs)
              : null;
          const expDelay = baseBackoffMs * 2 ** attempt;
          const jitter = Math.round(randomImpl() * baseBackoffMs * 0.25);
          retryDelayMs = retryAfterMs ?? Math.min(maxRetryAfterMs, expDelay + jitter);
        } else {
          if (RETRYABLE_HTTP_STATUSES.has(response.status) || response.status >= 500) {
            options.circuitBreaker?.recordFailure();
          }
          return {
            sourceState: 'UNAVAILABLE',
            provider: options.provider,
            sourceUrl: urlCheck.url.toString(),
            retrievedAt,
            expiresAt: null,
            freshnessSeconds: null,
            attempts,
            errorCode: lastErrorCode,
            errorMessage: lastErrorMessage,
            data: null,
          };
        }
      } else {
        const contentType = response.headers.get('content-type');
        if (contentType && !contentType.toLowerCase().includes('json')) {
          options.circuitBreaker?.recordFailure();
          return {
            sourceState: 'INVALID_RESPONSE',
            provider: options.provider,
            sourceUrl: urlCheck.url.toString(),
            retrievedAt,
            expiresAt: null,
            freshnessSeconds: null,
            attempts,
            errorCode: 'UNEXPECTED_CONTENT_TYPE',
            errorMessage: `Expected JSON response, received "${contentType}".`,
            data: null,
          };
        }

        const contentLengthHeader = response.headers.get('content-length');
        if (contentLengthHeader) {
          const contentLength = Number(contentLengthHeader);
          if (Number.isFinite(contentLength) && contentLength > maxResponseBytes) {
            options.circuitBreaker?.recordFailure();
            return {
              sourceState: 'INVALID_RESPONSE',
              provider: options.provider,
              sourceUrl: urlCheck.url.toString(),
              retrievedAt,
              expiresAt: null,
              freshnessSeconds: null,
              attempts,
              errorCode: 'RESPONSE_TOO_LARGE',
              errorMessage: `Response exceeds maximum allowed size (${maxResponseBytes} bytes).`,
              data: null,
            };
          }
        }

        let rawText: string;
        try {
          rawText = await response.text();
        } catch {
          options.circuitBreaker?.recordFailure();
          return {
            sourceState: 'INVALID_RESPONSE',
            provider: options.provider,
            sourceUrl: urlCheck.url.toString(),
            retrievedAt,
            expiresAt: null,
            freshnessSeconds: null,
            attempts,
            errorCode: 'MALFORMED_JSON',
            errorMessage: 'Unable to read provider response body.',
            data: null,
          };
        }

        if (Buffer.byteLength(rawText, 'utf8') > maxResponseBytes) {
          options.circuitBreaker?.recordFailure();
          return {
            sourceState: 'INVALID_RESPONSE',
            provider: options.provider,
            sourceUrl: urlCheck.url.toString(),
            retrievedAt,
            expiresAt: null,
            freshnessSeconds: null,
            attempts,
            errorCode: 'RESPONSE_TOO_LARGE',
            errorMessage: `Response body exceeds maximum allowed size (${maxResponseBytes} bytes).`,
            data: null,
          };
        }

        let json: unknown;
        try {
          json = JSON.parse(rawText);
        } catch {
          options.circuitBreaker?.recordFailure();
          return {
            sourceState: 'INVALID_RESPONSE',
            provider: options.provider,
            sourceUrl: urlCheck.url.toString(),
            retrievedAt,
            expiresAt: null,
            freshnessSeconds: null,
            attempts,
            errorCode: 'MALFORMED_JSON',
            errorMessage: 'Provider response body was not valid JSON.',
            data: null,
          };
        }

        const parsed = options.schema.safeParse(json);
        if (!parsed.success) {
          options.circuitBreaker?.recordFailure();
          return {
            sourceState: 'INVALID_RESPONSE',
            provider: options.provider,
            sourceUrl: urlCheck.url.toString(),
            retrievedAt,
            expiresAt: null,
            freshnessSeconds: null,
            attempts,
            errorCode: 'SCHEMA_VALIDATION_FAILED',
            errorMessage: 'Provider response failed schema validation.',
            data: null,
          };
        }

        options.circuitBreaker?.recordSuccess();
        return {
          sourceState: 'LIVE_SOURCE',
          provider: options.provider,
          sourceUrl: urlCheck.url.toString(),
          retrievedAt: new Date().toISOString(),
          expiresAt: null,
          freshnessSeconds: 0,
          attempts,
          errorCode: null,
          errorMessage: null,
          data: parsed.data,
        };
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastErrorCode = isAbort ? 'TIMEOUT' : 'NETWORK_ERROR';
      lastErrorMessage = isAbort
        ? `Provider request timed out after ${timeoutMs}ms.`
        : 'Network error communicating with provider.';
      if (attempt < maxRetries) {
        const expDelay = baseBackoffMs * 2 ** attempt;
        const jitter = Math.round(randomImpl() * baseBackoffMs * 0.25);
        retryDelayMs = Math.min(maxRetryAfterMs, expDelay + jitter);
      }
    } finally {
      clearTimeout(timer);
    }

    if (retryDelayMs !== null) {
      await sleepImpl(retryDelayMs);
    }
  }

  options.circuitBreaker?.recordFailure();
  return {
    sourceState: 'UNAVAILABLE',
    provider: options.provider,
    sourceUrl: urlCheck.url.toString(),
    retrievedAt,
    expiresAt: null,
    freshnessSeconds: null,
    attempts,
    errorCode: lastErrorCode,
    errorMessage: lastErrorMessage,
    data: null,
  };
}
