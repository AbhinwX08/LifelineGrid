import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  CircuitBreaker,
  classifyFreshness,
  fetchValidatedExternalJson,
  validateCoordinatePair,
  validateOutboundUrl,
} from '../src/common/http/external-api-client.js';

const ALLOW_OSRM = { allowedHosts: ['router.project-osrm.org'] };
const SampleSchema = z.object({
  code: z.literal('Ok'),
  distanceMeters: z.number().finite().nonnegative(),
});

describe('External API reliability & data quality layer', () => {
  describe('validateOutboundUrl (SSRF & PII safeguards)', () => {
    it('allows allowlisted HTTPS endpoints without sensitive query parameters', () => {
      const res = validateOutboundUrl(
        'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75?overview=false',
        ALLOW_OSRM
      );
      expect(res.ok).toBe(true);
    });

    it('blocks non-allowlisted hosts, loopback, private IPs, metadata IPs, and HTTP', () => {
      expect(validateOutboundUrl('https://evil.example.com/api', ALLOW_OSRM).ok).toBe(false);
      expect(validateOutboundUrl('http://router.project-osrm.org/route', ALLOW_OSRM).ok).toBe(false);
      expect(
        validateOutboundUrl('https://169.254.169.254/latest/meta-data', {
          allowedHosts: ['169.254.169.254'],
        }).ok
      ).toBe(false);
      expect(
        validateOutboundUrl('https://127.0.0.1/secret', { allowedHosts: ['127.0.0.1'] }).ok
      ).toBe(false);
      expect(
        validateOutboundUrl('https://10.0.0.5/internal', { allowedHosts: ['10.0.0.5'] }).ok
      ).toBe(false);
      expect(
        validateOutboundUrl('https://192.168.1.1/admin', { allowedHosts: ['192.168.1.1'] }).ok
      ).toBe(false);
    });

    it('blocks embedded credentials and PII query parameters', () => {
      const creds = validateOutboundUrl('https://user:pass@router.project-osrm.org/route', ALLOW_OSRM);
      expect(creds.ok).toBe(false);
      if (!creds.ok) expect(creds.code).toBe('EMBEDDED_CREDENTIALS_DISALLOWED');

      const pii = validateOutboundUrl(
        'https://router.project-osrm.org/route?patient_name=Kiran&phone=99999',
        ALLOW_OSRM
      );
      expect(pii.ok).toBe(false);
      if (!pii.ok) expect(pii.code).toBe('PII_QUERY_PARAM_BLOCKED');
    });
  });

  describe('validateCoordinatePair', () => {
    it('accepts valid Chandigarh/Tricity coordinates and rejects out-of-range/NaN/null-island', () => {
      expect(validateCoordinatePair(30.7333, 76.7794)).toEqual({
        ok: true,
        lat: 30.7333,
        lng: 76.7794,
      });
      expect(validateCoordinatePair(91, 76.7794).ok).toBe(false);
      expect(validateCoordinatePair(30.7333, -181).ok).toBe(false);
      expect(validateCoordinatePair(Number.NaN, 76.7794).ok).toBe(false);
      expect(validateCoordinatePair('30.7', 76.7794).ok).toBe(false);
      expect(validateCoordinatePair(0, 0, { rejectNullIsland: true }).ok).toBe(false);
    });
  });

  describe('classifyFreshness', () => {
    it('distinguishes LIVE_SOURCE, CACHED_SOURCE, STALE, and INVALID_RESPONSE accurately', () => {
      const now = Date.parse('2026-12-27T12:00:00.000Z');
      expect(classifyFreshness('2026-12-27T11:59:30.000Z', 300, now).state).toBe('LIVE_SOURCE');
      expect(classifyFreshness('2026-12-27T11:56:00.000Z', 300, now).state).toBe('CACHED_SOURCE');
      expect(classifyFreshness('2026-12-27T11:40:00.000Z', 300, now).state).toBe('STALE');
      expect(classifyFreshness('not-a-date', 300, now).state).toBe('INVALID_RESPONSE');
    });
  });

  describe('CircuitBreaker', () => {
    it('opens after threshold failures, half-opens after cooldown, and resets on success', () => {
      let clock = 1_000;
      const cb = new CircuitBreaker(2, 10_000, () => clock);
      expect(cb.getState()).toBe('CLOSED');
      cb.recordFailure();
      expect(cb.getState()).toBe('CLOSED');
      cb.recordFailure();
      expect(cb.getState()).toBe('OPEN');
      expect(cb.canExecute()).toBe(false);
      clock += 10_000;
      expect(cb.getState()).toBe('HALF_OPEN');
      expect(cb.canExecute()).toBe(true);
      cb.recordSuccess();
      expect(cb.getState()).toBe('CLOSED');
    });
  });

  describe('fetchValidatedExternalJson', () => {
    it('returns LIVE_SOURCE envelope on valid response', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'Ok', distanceMeters: 4200 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
      const res = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        fetchImpl: mockFetch,
      });
      expect(res.sourceState).toBe('LIVE_SOURCE');
      expect(res.attempts).toBe(1);
      expect(res.data?.distanceMeters).toBe(4200);
    });

    it('returns INVALID_RESPONSE instead of silent fallback on schema mismatch', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'Ok', distanceMeters: -50 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
      const res = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        fetchImpl: mockFetch,
      });
      expect(res.sourceState).toBe('INVALID_RESPONSE');
      expect(res.errorCode).toBe('SCHEMA_VALIDATION_FAILED');
      expect(res.data).toBeNull();
    });

    it('does NOT retry non-retryable 4xx responses (e.g., 400/401/403)', async () => {
      const mockFetch = vi.fn().mockResolvedValue(new Response('Bad Request', { status: 400 }));
      const sleepSpy = vi.fn().mockResolvedValue(undefined);
      const res = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        maxRetries: 2,
        fetchImpl: mockFetch,
        sleepImpl: sleepSpy,
      });
      expect(res.sourceState).toBe('UNAVAILABLE');
      expect(res.errorCode).toBe('HTTP_400');
      expect(res.attempts).toBe(1);
      expect(sleepSpy).not.toHaveBeenCalled();
    });

    it('retries 429 respecting Retry-After header and succeeds', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(
          new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '1' } })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: 'Ok', distanceMeters: 1500 }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        );
      const sleepSpy = vi.fn().mockResolvedValue(undefined);
      const res = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        maxRetries: 2,
        fetchImpl: mockFetch,
        sleepImpl: sleepSpy,
      });
      expect(res.sourceState).toBe('LIVE_SOURCE');
      expect(res.attempts).toBe(2);
      expect(sleepSpy).toHaveBeenCalledWith(1000);
    });

    it('short-circuits with CIRCUIT_OPEN when circuit breaker is open', async () => {
      const cb = new CircuitBreaker(1, 60_000, () => 10_000);
      cb.recordFailure();
      const mockFetch = vi.fn();
      const res = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        fetchImpl: mockFetch,
        circuitBreaker: cb,
      });
      expect(res.sourceState).toBe('UNAVAILABLE');
      expect(res.errorCode).toBe('CIRCUIT_OPEN');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('blocks non-443 HTTPS ports and sends redirect: error to prevent redirect SSRF', async () => {
      const portRes = validateOutboundUrl('https://router.project-osrm.org:8443/route', ALLOW_OSRM);
      expect(portRes.ok).toBe(false);
      if (!portRes.ok) expect(portRes.code).toBe('DISALLOWED_PORT');

      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'Ok', distanceMeters: 500 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
      await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route/v1/driving/76.78,30.73;76.80,30.75',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        fetchImpl: mockFetch,
      });
      expect(mockFetch.mock.calls[0]?.[1]?.redirect).toBe('error');
    });

    it('rejects unexpected content-type and oversized payloads cleanly', async () => {
      const htmlFetch = vi.fn().mockResolvedValue(
        new Response('<html>oops</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      );
      const htmlRes = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        fetchImpl: htmlFetch,
      });
      expect(htmlRes.sourceState).toBe('INVALID_RESPONSE');
      expect(htmlRes.errorCode).toBe('UNEXPECTED_CONTENT_TYPE');

      const bigFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'Ok', distanceMeters: 10, pad: 'x'.repeat(200) }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
      const bigRes = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        maxResponseBytes: 64,
        fetchImpl: bigFetch,
      });
      expect(bigRes.sourceState).toBe('INVALID_RESPONSE');
      expect(bigRes.errorCode).toBe('RESPONSE_TOO_LARGE');
    });

    it('retries transient HTTP 500 and handles malformed JSON and AbortError timeouts', async () => {
      const sleepSpy = vi.fn().mockResolvedValue(undefined);
      const retry500Fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response('Server Error', { status: 500 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: 'Ok', distanceMeters: 900 }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        );
      const r500 = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        maxRetries: 1,
        fetchImpl: retry500Fetch,
        sleepImpl: sleepSpy,
        randomImpl: () => 0,
      });
      expect(r500.sourceState).toBe('LIVE_SOURCE');
      expect(r500.attempts).toBe(2);

      const badJsonFetch = vi.fn().mockResolvedValue(
        new Response('{not-json', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
      const badJson = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        fetchImpl: badJsonFetch,
      });
      expect(badJson.sourceState).toBe('INVALID_RESPONSE');
      expect(badJson.errorCode).toBe('MALFORMED_JSON');

      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      const timeoutFetch = vi.fn().mockRejectedValue(abortErr);
      const timeoutRes = await fetchValidatedExternalJson({
        provider: 'OSRM',
        url: 'https://router.project-osrm.org/route',
        schema: SampleSchema,
        hostPolicy: ALLOW_OSRM,
        maxRetries: 1,
        fetchImpl: timeoutFetch,
        sleepImpl: sleepSpy,
        randomImpl: () => 0,
      });
      expect(timeoutRes.sourceState).toBe('UNAVAILABLE');
      expect(timeoutRes.errorCode).toBe('TIMEOUT');
      expect(timeoutRes.attempts).toBe(2);
    });
  });
});
