import { clientEnv } from '../config/env';
import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '../types/api';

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

function readCookie(name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : null;
}

function resolveApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  // In local dev via Vite proxy, prefer relative /api/v1 so HttpOnly cookies remain first-party.
  if (import.meta.env.DEV && !import.meta.env.VITE_API_BASE_URL) {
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
  if (method !== 'GET') {
    const csrf = readCookie('lg_csrf');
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

async function requestJson<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options?: { body?: unknown; signal?: AbortSignal }
): Promise<ApiSuccessEnvelope<T>> {
  const headers = buildRequestHeaders(method, 'application/json', options?.body !== undefined);

  const response = await fetch(resolveApiUrl(path), {
    method,
    headers,
    credentials: 'include',
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options?.signal,
  });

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
  options?: ApiBlobOptions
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

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<ApiSuccessEnvelope<T>> {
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
