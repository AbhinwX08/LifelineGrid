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

async function requestJson<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options?: { body?: unknown; signal?: AbortSignal }
): Promise<ApiSuccessEnvelope<T>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (method !== 'GET') {
    const csrf = readCookie('lg_csrf');
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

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
