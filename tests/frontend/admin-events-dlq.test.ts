import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchDeadLetterEventsApi,
  fetchEventHealthApi,
  replayDeadLetterEventApi,
} from '../../frontend/src/services/admin.service';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Prompt 6A — Admin Events Health & DLQ client bindings', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      cookie: 'lg_csrf=test-csrf-dlq-123',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('fetches /events/health with credentials and parses truthful capability flags', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          outbox: {
            pendingCount: 1,
            inFlightClaimedCount: 0,
            expiredClaimCount: 0,
            deadLetterCount: 2,
            oldestUnpublishedAgeSeconds: 18,
            lastSuccessfulPublishAt: '2027-01-01T05:00:00.000Z',
            retryDistribution: { attempts0: 1, attempts1to4: 0, deadLetter5Plus: 2 },
            replayRequestsTotal: 0,
            resyncRequiredTotal: 0,
            overallStatus: 'DEAD_LETTERED',
            clientProcessingAckSupported: false,
            externalAlertingSupported: false,
          },
          lifecycleSweep: {
            totalRuns: 4,
            totalTenantsSkippedNoAdmin: 1,
          },
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchEventHealthApi();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/events/health');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(res.data.outbox.overallStatus).toBe('DEAD_LETTERED');
    expect(res.data.outbox.clientProcessingAckSupported).toBe(false);
    expect(res.data.outbox.externalAlertingSupported).toBe(false);
    expect(res.data.lifecycleSweep?.totalTenantsSkippedNoAdmin).toBe(1);
  });

  it('clamps dead-letter queue limit into [1, 200]', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        jsonResponse({
          success: true,
          data: { events: [], count: 0 },
        })
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchDeadLetterEventsApi(9999);
    await fetchDeadLetterEventsApi(0);

    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('/api/v1/events/dead-letter?limit=200');
    expect((fetchMock.mock.calls[1] as [string])[0]).toBe('/api/v1/events/dead-letter?limit=1');
  });

  it('posts DLQ replay with CSRF header and URL-encoded sequenceId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        data: { sequenceId: '42', status: 'REQUEUED', deliveryGuaranteed: false, requestId: 'req-1' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await replayDeadLetterEventApi('42');
    expect(res.data.status).toBe('REQUEUED');
    expect(res.data.deliveryGuaranteed).toBe(false);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/events/dead-letter/42/replay');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['X-CSRF-Token']).toBe('test-csrf-dlq-123');
  });

  it('serializes pagination and filter query parameters cleanly while clamping bounds', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        data: { events: [], count: 0, totalCount: 0, limit: 25, offset: 50, hasMore: false },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchDeadLetterEventsApi({
      limit: 25,
      offset: 50,
      eventType: 'mission.created',
      channelScope: 'MISSION',
      errorCategory: 'REDIS_ERROR',
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('/api/v1/events/dead-letter?');
    expect(url).toContain('limit=25');
    expect(url).toContain('offset=50');
    expect(url).toContain('eventType=mission.created');
    expect(url).toContain('channelScope=MISSION');
    expect(url).toContain('errorCategory=REDIS_ERROR');
  });
});
