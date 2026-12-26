import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAuditCsvApi } from '../../frontend/src/services/admin.service';
import {
  apiGetBlob,
  apiPost,
  parseContentDispositionFilename,
  triggerBlobDownload,
} from '../../frontend/src/services/http-client';

function makeResponse(
  body: string | Blob,
  init: { status: number; headers?: Record<string, string> }
): Response {
  return new Response(body, {
    status: init.status,
    headers: init.headers,
  });
}

describe('LG-001: Frontend authenticated CSV download client', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', {
      cookie: 'lg_csrf=test-csrf-token-123456',
      createElement: vi.fn(),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
    });
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('downloads CSV blob with credentials, expected API base URL, and server filename', async () => {
    const csv = 'id,action\n1,AUDIT_CSV_EXPORTED\n';
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse(csv, {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="lifeline-audit-redacted.csv"',
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await exportAuditCsvApi();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    // Vitest runs with import.meta.env.DEV=true so resolveApiUrl uses the first-party proxy prefix.
    expect(url).toBe('/api/v1/admin/audit/export');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Accept']).toContain('text/csv');
    expect(result.filename).toBe('lifeline-audit-redacted.csv');
    expect(result.contentType).toContain('text/csv');
    expect(await result.blob.text()).toBe(csv);
  });

  it('uses configured VITE_API_BASE_URL when set (deployment / split-origin mode)', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.org/api/v1/');
    const { exportAuditCsvApi: exportWithCustomBase } = await import(
      '../../frontend/src/services/admin.service'
    );
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse('id,action\n', {
        status: 200,
        headers: { 'content-type': 'text/csv' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await exportWithCustomBase();
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.org/api/v1/admin/audit/export');
    vi.unstubAllEnvs();
  });

  it('passes action and entityId filters to export endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse('id,action\n', {
        status: 200,
        headers: { 'content-type': 'text/csv' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await exportAuditCsvApi({ action: ' ORG_VERIFICATION ', entityId: 'org-42' });
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/admin/audit/export?action=ORG_VERIFICATION&entityId=org-42');
  });

  it('preserves CSRF double-submit header on mutating requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse(JSON.stringify({ success: true, data: { ok: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiPost('/admin/example', { hello: 'world' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['X-CSRF-Token']).toBe(
      'test-csrf-token-123456'
    );
  });

  it('parses and sanitizes Content-Disposition filenames safely', () => {
    expect(
      parseContentDispositionFilename('attachment; filename="lifeline-audit-redacted.csv"')
    ).toBe('lifeline-audit-redacted.csv');
    expect(parseContentDispositionFilename('attachment; filename=audit.csv')).toBe('audit.csv');
    expect(
      parseContentDispositionFilename("attachment; filename*=UTF-8''audit%20report%202026.csv")
    ).toBe('audit report 2026.csv');
    expect(
      parseContentDispositionFilename('attachment; filename="../../evil.csv"')
    ).toBe('....evil.csv');
    expect(parseContentDispositionFilename(null)).toBeNull();
  });

  it.each([
    [
      401,
      'UNAUTHORIZED',
      'Authentication required.',
      'SESSION_EXPIRED',
      'Your session has expired. Please sign in again to continue.',
    ],
    [
      403,
      'FORBIDDEN',
      'Insufficient role permissions for this operation.',
      'FORBIDDEN',
      'Insufficient role permissions for this operation.',
    ],
    [500, 'INTERNAL_ERROR', 'Unexpected internal error.', 'INTERNAL_ERROR', 'Unexpected internal error.'],
  ])(
    'throws ApiClientError for HTTP %i without returning a blob',
    async (status, serverCode, serverMessage, expectedCode, expectedMessage) => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          makeResponse(
            JSON.stringify({ success: false, error: { code: serverCode, message: serverMessage } }),
            {
              status,
              headers: { 'content-type': 'application/json' },
            }
          )
        )
      );

      await expect(exportAuditCsvApi()).rejects.toMatchObject({
        name: 'ApiClientError',
        statusCode: status,
        code: expectedCode,
        message: expectedMessage,
      });
    }
  );

  it('handles non-JSON 502/503 error responses safely without exposing HTML', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        makeResponse('<html><body>Bad Gateway</body></html>', {
          status: 502,
          headers: { 'content-type': 'text/html' },
        })
      )
    );

    await expect(exportAuditCsvApi()).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 502,
      code: 'SERVER_ERROR',
    });
  });

  it('converts network failure into recoverable NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(apiGetBlob('/admin/audit/export')).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
  });

  it('rejects unexpected HTML 200 SPA fallback and empty CSV responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        makeResponse('<!doctype html><html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      )
    );
    await expect(exportAuditCsvApi()).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'INVALID_RESPONSE',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        makeResponse('', {
          status: 200,
          headers: { 'content-type': 'text/csv' },
        })
      )
    );
    await expect(exportAuditCsvApi()).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'EMPTY_RESPONSE',
    });
  });

  it('creates an object URL, triggers download, removes anchor, and revokes the URL', () => {
    const mockAnchor = {
      href: '',
      download: '',
      rel: '',
      style: { display: '' },
      click: vi.fn(),
    };
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    vi.stubGlobal('document', {
      cookie: '',
      createElement: vi.fn(() => mockAnchor),
      body: { appendChild, removeChild },
    });

    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url-123');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const blob = new Blob(['id,action\n1,TEST\n'], { type: 'text/csv' });
    triggerBlobDownload(blob, 'lifeline-audit-redacted.csv');

    expect(createSpy).toHaveBeenCalledWith(blob);
    expect(mockAnchor.href).toBe('blob:mock-url-123');
    expect(mockAnchor.download).toBe('lifeline-audit-redacted.csv');
    expect(appendChild).toHaveBeenCalledWith(mockAnchor);
    expect(mockAnchor.click).toHaveBeenCalledTimes(1);
    expect(removeChild).toHaveBeenCalledWith(mockAnchor);
    expect(revokeSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-url-123');
  });
});
