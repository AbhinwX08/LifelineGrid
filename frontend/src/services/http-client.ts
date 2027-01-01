import { clientEnv } from '../config/env';
import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '../types/api';
import {
  detectRouteWorkspace,
  readScopedCsrfToken,
  rememberCsrfToken,
} from '../utils/active-workspace-scope';
import type { WorkspaceType } from '../types/auth';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function resolveApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  // Always use relative /api/v1 unless VITE_API_BASE_URL is explicitly configured,
  // keeping HttpOnly auth & CSRF cookies strictly first-party on localhost, 127.0.0.1,
  // Vite dev/preview proxies, and single-origin SERVE_FRONTEND_DIST builds.
  const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!configuredBase) {
    return `/api/v1${normalized}`;
  }
  return `${clientEnv.apiBaseUrl}${normalized}`;
}

export interface ApiBlobResponse {
  blob: Blob;
  filename: string | null;
  contentType: string | null;
}

export interface ApiBlobOptions {
  accept?: string;
  expectedContentTypes?: ReadonlyArray<string>;
  signal?: AbortSignal;
}

function sanitizeDownloadFilename(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/[/\\]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return null;
  }
  return cleaned;
}

export function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;

  // Prefer RFC 5987 filename* when present.
  const utf8Match = header.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim());
      const sanitized = sanitizeDownloadFilename(decoded);
      if (sanitized) return sanitized;
    } catch {
      // Fall through to standard filename parameter.
    }
  }

  const standardMatch = header.match(/filename\s*=\s*(?:"([^"]*)"|([^;\s]+))/i);
  const rawName = standardMatch?.[1] ?? standardMatch?.[2];
  return rawName ? sanitizeDownloadFilename(rawName) : null;
}

function buildRequestHeaders(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  accept: string,
  hasJsonBody: boolean
): Record<string, string> {
  const headers: Record<string, string> = { Accept: accept };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  const activeWs = detectRouteWorkspace();
  if (activeWs) {
    headers['X-Lifeline-Workspace'] = activeWs;
  }
  if (method !== 'GET') {
    const csrf = readScopedCsrfToken(activeWs);
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }
  return headers;
}

function defaultErrorMessageForStatus(status: number): { code: string; message: string } {
  if (status === 401) {
    return {
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in again to continue.',
    };
  }
  if (status === 403) {
    return {
      code: 'FORBIDDEN',
      message: 'You are not authorized to download this export.',
    };
  }
  if (status >= 500) {
    return {
      code: 'SERVER_ERROR',
      message: 'The server is temporarily unavailable. Please try again.',
    };
  }
  return {
    code: 'DOWNLOAD_FAILED',
    message: `Download failed with status ${status}.`,
  };
}

const REFRESH_TIMEOUT_MS = 10_000;

const REFRESH_EXCLUDED_PREFIXES = [
  '/auth/login',
  '/auth/logout',
  '/auth/refresh',
  '/auth/password-reset',
  '/auth/invitations/accept',
  '/auth/me',
  '/public',
] as const;

type RefreshOutcome = 'refreshed' | 'unauthorized' | 'transient_error';

let inFlightRefresh: Promise<RefreshOutcome> | null = null;
let onSessionExpiredHandler: (() => void) | null = null;

export function registerSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpiredHandler = handler;
}

export function resetAuthRefreshState(): void {
  inFlightRefresh = null;
}

function shouldAttemptRefresh(path: string, status: number, retried: boolean): boolean {
  if (status !== 401 || retried) return false;
  const normalized = (path.startsWith('/') ? path : `/${path}`).split('?')[0] ?? '';
  return !REFRESH_EXCLUDED_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

async function performSingleRefresh(): Promise<RefreshOutcome> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);

  try {
    const response = await fetch(resolveApiUrl('/auth/refresh'), {
      method: 'POST',
      headers: buildRequestHeaders('POST', 'application/json', false),
      credentials: 'include',
      body: JSON.stringify({}),
      signal: controller.signal,
    });
    if (response.ok) {
      try {
        const refreshed = (await response.json()) as ApiSuccessEnvelope<{
          csrfToken?: string;
          activeWorkspace?: WorkspaceType | null;
        }>;
        if (refreshed?.data?.csrfToken) {
          rememberCsrfToken(
            refreshed.data.csrfToken,
            refreshed.data.activeWorkspace ?? detectRouteWorkspace()
          );
        }
      } catch {
        // Ignore empty/non-JSON refresh body; cookie still applies on same-origin.
      }
      return 'refreshed';
    }
    if (response.status === 401 || response.status === 403) return 'unauthorized';
    return 'transient_error';
  } catch {
    return 'transient_error';
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function attemptSingleFlightRefresh(): Promise<RefreshOutcome> {
  if (!inFlightRefresh) {
    inFlightRefresh = performSingleRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

async function requestJson<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options?: { body?: unknown; signal?: AbortSignal; _retried?: boolean }
): Promise<ApiSuccessEnvelope<T>> {
  const headers = buildRequestHeaders(method, 'application/json', options?.body !== undefined);

  let response: Response;
  try {
    response = await fetch(resolveApiUrl(path), {
      method,
      headers,
      credentials: 'include',
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the server. Check your connection and try again.'
    );
  }

  if (shouldAttemptRefresh(path, response.status, Boolean(options?._retried))) {
    const outcome = await attemptSingleFlightRefresh();
    if (outcome === 'refreshed') {
      return requestJson<T>(method, path, {
        body: options?.body,
        signal: options?.signal,
        _retried: true,
      });
    }
    if (outcome === 'unauthorized') {
      onSessionExpiredHandler?.();
      throw new ApiClientError(
        401,
        'SESSION_EXPIRED',
        'Your session has expired. Please sign in again to continue.'
      );
    }
    throw new ApiClientError(
      503,
      'REFRESH_UNAVAILABLE',
      'Unable to verify your session right now due to a temporary network or server issue. Please try again.'
    );
  }

  let payload: ApiSuccessEnvelope<T> | ApiErrorEnvelope;
  try {
    payload = (await response.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
  } catch {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      'The backend returned a non-JSON response.'
    );
  }

  if (!response.ok || !payload.success) {
    const errPayload = payload as ApiErrorEnvelope;
    throw new ApiClientError(
      response.status,
      errPayload.error?.code || 'REQUEST_FAILED',
      errPayload.error?.message || `Request failed with status ${response.status}.`
    );
  }

  return payload;
}

export async function apiGetBlob(
  path: string,
  options?: ApiBlobOptions & { _retried?: boolean }
): Promise<ApiBlobResponse> {
  const headers = buildRequestHeaders('GET', options?.accept ?? '*/*', false);

  let response: Response;
  try {
    response = await fetch(resolveApiUrl(path), {
      method: 'GET',
      headers,
      credentials: 'include',
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the server. Check your connection and try again.'
    );
  }

  if (shouldAttemptRefresh(path, response.status, Boolean(options?._retried))) {
    const outcome = await attemptSingleFlightRefresh();
    if (outcome === 'refreshed') {
      return apiGetBlob(path, { ...options, _retried: true });
    }
    if (outcome === 'unauthorized') {
      onSessionExpiredHandler?.();
      throw new ApiClientError(
        401,
        'SESSION_EXPIRED',
        'Your session has expired. Please sign in again to continue.'
      );
    }
    throw new ApiClientError(
      503,
      'REFRESH_UNAVAILABLE',
      'Unable to verify your session right now due to a temporary network or server issue. Please try again.'
    );
  }

  const contentType = response.headers.get('content-type');

  if (!response.ok) {
    let parsedCode: string | undefined;
    let parsedMessage: string | undefined;
    if (contentType?.toLowerCase().includes('application/json')) {
      try {
        const errPayload = (await response.json()) as ApiErrorEnvelope;
        parsedCode = errPayload.error?.code;
        parsedMessage = errPayload.error?.message;
      } catch {
        // Fall back to safe status-based message below.
      }
    }
    const fallback = defaultErrorMessageForStatus(response.status);
    throw new ApiClientError(
      response.status,
      parsedCode || fallback.code,
      parsedMessage || fallback.message
    );
  }

  if (options?.expectedContentTypes && options.expectedContentTypes.length > 0) {
    const normalizedType = contentType?.toLowerCase() ?? '';
    const matches = options.expectedContentTypes.some((expected) =>
      normalizedType.includes(expected.toLowerCase())
    );
    if (!matches) {
      throw new ApiClientError(
        response.status,
        'INVALID_RESPONSE',
        'The server returned an unexpected file format instead of the requested export.'
      );
    }
  }

  const blob = await response.blob();
  if (blob.size === 0) {
    throw new ApiClientError(
      response.status,
      'EMPTY_RESPONSE',
      'The export response was empty. Please try again.'
    );
  }

  return {
    blob,
    filename: parseContentDispositionFilename(response.headers.get('content-disposition')),
    contentType,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}

const inFlightGets = new Map<string, Promise<ApiSuccessEnvelope<unknown>>>();

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<ApiSuccessEnvelope<T>> {
  const key = resolveApiUrl(path);
  if (!signal) {
    const existing = inFlightGets.get(key);
    if (existing) {
      return existing as Promise<ApiSuccessEnvelope<T>>;
    }
    const promise = requestJson<T>('GET', path).finally(() => {
      inFlightGets.delete(key);
    });
    inFlightGets.set(key, promise as Promise<ApiSuccessEnvelope<unknown>>);
    return promise;
  }
  return requestJson<T>('GET', path, { signal });
}

export function apiPost<T>(path: string, body?: unknown): Promise<ApiSuccessEnvelope<T>> {
  return requestJson<T>('POST', path, { body });
}

export function apiPatch<T>(path: string, body?: unknown): Promise<ApiSuccessEnvelope<T>> {
  return requestJson<T>('PATCH', path, { body });
}

export function apiDelete<T>(path: string): Promise<ApiSuccessEnvelope<T>> {
  return requestJson<T>('DELETE', path);
}
