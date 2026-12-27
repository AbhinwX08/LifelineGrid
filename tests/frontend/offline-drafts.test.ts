import { describe, expect, it } from 'vitest';
import {
  classifyOperationOfflineSafety,
  computeBackoffDelayMs,
  deriveConnectivityState,
} from '../../frontend/src/utils/connectivity';
import {
  clearDraftsForUser,
  loadDraftsForUser,
  removeDraftForUser,
  saveDraftForUser,
} from '../../frontend/src/utils/offline-drafts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe('Prompt 8 — Frontend connectivity model & safe user-scoped offline drafts', () => {
  it('derives connectivity states accurately from real request outcomes', () => {
    expect(deriveConnectivityState({ browserOnline: false, consecutiveFailures: 0, pendingCount: 0, failedCount: 0 })).toBe('OFFLINE');
    expect(deriveConnectivityState({ browserOnline: true, reconnecting: true, consecutiveFailures: 0, pendingCount: 0, failedCount: 0 })).toBe('RECONNECTING');
    expect(deriveConnectivityState({ browserOnline: true, consecutiveFailures: 0, pendingCount: 0, failedCount: 1 })).toBe('SYNC_FAILED');
    expect(deriveConnectivityState({ browserOnline: true, consecutiveFailures: 3, pendingCount: 0, failedCount: 0 })).toBe('OFFLINE');
    expect(deriveConnectivityState({ browserOnline: true, consecutiveFailures: 1, pendingCount: 0, failedCount: 0 })).toBe('DEGRADED');
    expect(deriveConnectivityState({ browserOnline: true, consecutiveFailures: 0, pendingCount: 2, failedCount: 0 })).toBe('SYNC_PENDING');
    expect(deriveConnectivityState({ browserOnline: true, consecutiveFailures: 0, pendingCount: 0, failedCount: 0 })).toBe('ONLINE');
  });

  it('bounds exponential backoff and classifies online-authoritative operations strictly', () => {
    expect(computeBackoffDelayMs(0, { random: () => 0.5 })).toBe(1000);
    expect(computeBackoffDelayMs(10, { maxMs: 15000, random: () => 0.5 })).toBe(15000);

    expect(classifyOperationOfflineSafety('ACCEPT_REFERRAL')).toBe('ONLINE_AUTHORITATIVE_ONLY');
    expect(classifyOperationOfflineSafety('RESERVE_BED')).toBe('ONLINE_AUTHORITATIVE_ONLY');
    expect(classifyOperationOfflineSafety('PHONE_ASSISTED_INTAKE_DRAFT')).toBe('QUEUEABLE_IDEMPOTENT');
    expect(classifyOperationOfflineSafety('DRAFT_EMERGENCY')).toBe('SAFE_LOCAL');
  });

  it('isolates drafts by user, strips sensitive keys, expires TTLs, and never assigns fake server mission IDs', () => {
    const store = createMemoryStorage();
    const t0 = Date.parse('2026-12-27T05:00:00.000Z');

    const res = saveDraftForUser(
      'user-a',
      {
        operationType: 'PHONE_ASSISTED_INTAKE_DRAFT',
        idempotencyKey: 'idem-a-1',
        payload: { landmark: 'Water tower', password: 'secret', accessToken: 'tok', jwt: 'abc' },
        ttlMs: 60_000,
      },
      t0,
      store
    );
    expect(res.saved).toBe(true);
    expect(res.draft?.serverMissionId).toBeNull();
    expect(res.draft?.payload).toEqual({ landmark: 'Water tower' });

    // Cross-user isolation (shared device)
    expect(loadDraftsForUser('user-b', t0, store)).toHaveLength(0);
    expect(loadDraftsForUser('user-a', t0, store)).toHaveLength(1);

    // TTL expiry removes stale drafts automatically
    expect(loadDraftsForUser('user-a', t0 + 120_000, store)).toHaveLength(0);

    // Removal & logout clearing
    const res2 = saveDraftForUser('user-a', { operationType: 'LOCAL_NOTE', idempotencyKey: 'idem-a-2', payload: { text: 'ok' } }, t0, store);
    removeDraftForUser('user-a', res2.draft!.localDraftId, store);
    expect(loadDraftsForUser('user-a', t0, store)).toHaveLength(0);

    saveDraftForUser('user-a', { operationType: 'LOCAL_NOTE', idempotencyKey: 'idem-a-3', payload: { text: 'bye' } }, t0, store);
    clearDraftsForUser('user-a', store);
    expect(loadDraftsForUser('user-a', t0, store)).toHaveLength(0);
  });

  it('handles storage quota failures gracefully without throwing', () => {
    const failingStorage = {
      ...createMemoryStorage(),
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    const res = saveDraftForUser(
      'user-q',
      { operationType: 'DRAFT_EMERGENCY', idempotencyKey: 'idem-q', payload: { note: 'x' } },
      Date.now(),
      failingStorage
    );
    expect(res.saved).toBe(false);
    expect(res.error).toMatch(/quota|blocked/i);
  });
});
