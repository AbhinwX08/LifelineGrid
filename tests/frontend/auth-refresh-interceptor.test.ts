import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiGet,
  apiGetBlob,
  registerSessionExpiredHandler,
  resetAuthRefreshState,
} from '../../frontend/src/services/http-client';
import { isSafeInternalRoute } from '../../frontend/src/utils/workspace-context';

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('P1-5: Single-flight silent 401 refresh interceptor', () => {
  const originalDocument = (globalThis as { document?: unknown }).document;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetAuthRefreshState();
    registerSessionExpiredHandler(null);
    (globalThis as { document?: unknown }).document = { cookie: 'lg_csrf=csrf-test-token' };
  });

  afterEach(() => {
    registerSessionExpiredHandler(null);
    resetAuthRefreshState();
    globalThis.fetch = originalFetch;
    if (originalDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = originalDocument;
    }
    vi.restoreAllMocks();
  });

  it('does not call /auth/refresh when the access token is valid', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { success: true, data: { ok: true } }));
    globalThis.fetch = fetchMock as typeof fetch;

    const res = await apiGet<{ ok: boolean }>('/missions');
    expect(res.data.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refreshes once on expired access token (401) and retries the original request seamlessly', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, { success: true, data: { refreshed: true } });
      }
      calls += 1;
      if (calls === 1) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Access token expired.' },
        });
      }
      return jsonResponse(200, { success: true, data: { items: ['MSN-1'] } });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const res = await apiGet<{ items: string[] }>('/missions');
    expect(res.data.items).toEqual(['MSN-1']);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('deduplicates concurrent 401 responses into a single /auth/refresh call (single-flight)', async () => {
    let refreshCount = 0;
    const attempts = new Map<string, number>();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 20));
        return jsonResponse(200, { success: true, data: { refreshed: true } });
      }
      const prev = attempts.get(url) ?? 0;
      attempts.set(url, prev + 1);
      if (prev === 0) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Expired' },
        });
      }
      return jsonResponse(200, { success: true, data: { url } });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const results = await Promise.all([
      apiGet<{ url: string }>('/missions'),
      apiGet<{ url: string }>('/trustnet/resources'),
      apiGet<{ url: string }>('/coverage/districts'),
      apiGet<{ url: string }>('/hospitals/me/overview'),
      apiGet<{ url: string }>('/admin/overview'),
    ]);

    expect(refreshCount).toBe(1);
    expect(results).toHaveLength(5);
  });

  it('triggers onSessionExpired once and does not retry when refresh returns 401 (expired/revoked refresh token)', async () => {
    const expiredSpy = vi.fn();
    registerSessionExpiredHandler(expiredSpy);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Refresh revoked.' },
        });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Access expired.' },
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(apiGet('/missions')).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 401,
      code: 'SESSION_EXPIRED',
    });
    expect(expiredSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/missions'))).toHaveLength(1);
  });

  it('prevents infinite refresh loops when retried request still returns 401', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, { success: true, data: { refreshed: true } });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Still unauthorized.' },
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(apiGet('/missions')).rejects.toBeInstanceOf(ApiClientError);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/auth/refresh'))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/missions'))).toHaveLength(2);
  });

  it('never attempts refresh on auth endpoints themselves (/auth/login, /auth/refresh, /auth/me)', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(401, {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Unauthorized' },
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(apiGet('/auth/me')).rejects.toMatchObject({ statusCode: 401 });
    await expect(apiGet('/auth/refresh')).rejects.toMatchObject({ statusCode: 401 });
    await expect(apiGet('/auth/login')).rejects.toMatchObject({ statusCode: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('distinguishes refresh 503/network failure from session expiry (no false logout, no retry)', async () => {
    const expiredSpy = vi.fn();
    registerSessionExpiredHandler(expiredSpy);

    const fetchUnavailable = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/refresh')) {
        return jsonResponse(503, { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Down' } });
      }
      return jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } });
    });
    globalThis.fetch = fetchUnavailable as typeof fetch;

    await expect(apiGet('/missions')).rejects.toMatchObject({
      statusCode: 503,
      code: 'REFRESH_UNAVAILABLE',
    });
    expect(expiredSpy).not.toHaveBeenCalled();

    const fetchNetwork = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/refresh')) {
        throw new TypeError('Network offline');
      }
      return jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } });
    });
    globalThis.fetch = fetchNetwork as typeof fetch;

    await expect(apiGet('/missions')).rejects.toMatchObject({
      statusCode: 503,
      code: 'REFRESH_UNAVAILABLE',
    });
    expect(expiredSpy).not.toHaveBeenCalled();
  });

  it('supports single-flight 401 refresh on authenticated Blob downloads (apiGetBlob)', async () => {
    let csvCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, { success: true, data: { refreshed: true } });
      }
      csvCalls += 1;
      if (csvCalls === 1) {
        return jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } });
      }
      return new Response('id,action\n1,AUDIT\n', {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="audit.csv"',
        },
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const blobRes = await apiGetBlob('/admin/audit/export', { expectedContentTypes: ['text/csv'] });
    expect(blobRes.filename).toBe('audit.csv');
    expect(csvCalls).toBe(2);
  });

  it('rejects external and protocol-relative redirect targets safely', () => {
    expect(isSafeInternalRoute('/dispatcher')).toBe(true);
    expect(isSafeInternalRoute('/hospital?tab=referrals')).toBe(true);
    expect(isSafeInternalRoute('https://evil.example/steal')).toBe(false);
    expect(isSafeInternalRoute('//evil.example/steal')).toBe(false);
    expect(isSafeInternalRoute('javascript:alert(1)')).toBe(false);
    expect(isSafeInternalRoute('/\\evil.example')).toBe(false);
  });
});
