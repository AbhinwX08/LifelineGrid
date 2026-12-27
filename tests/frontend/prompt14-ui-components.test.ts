import { describe, expect, it } from 'vitest';
import { normalizeTimelineEvents } from '../../frontend/src/components/missions/MissionTimeline';
import {
  STATUS_TRUTH_MAP,
  type CanonicalTruthStatus,
} from '../../frontend/src/components/ui/StatusTruthBadge';

describe('Prompt 14 — Shared Status Badges & Authoritative Mission Timeline', () => {
  it('defines distinct accessible text labels and screen-reader prefixes for all 10 canonical statuses', () => {
    const required: CanonicalTruthStatus[] = [
      'CONFIRMED',
      'PENDING',
      'UNAVAILABLE',
      'DECLINED',
      'CANCELLED',
      'EXPIRED',
      'UNKNOWN',
      'STALE',
      'AT_RISK',
      'FAILED',
    ];
    for (const status of required) {
      expect(STATUS_TRUTH_MAP[status]).toBeDefined();
      expect(STATUS_TRUTH_MAP[status].label.trim().length).toBeGreaterThan(2);
      expect(STATUS_TRUTH_MAP[status].srPrefix.trim().length).toBeGreaterThan(5);
    }
    // Warning/stale/at-risk/failed labels must remain distinct!
    expect(STATUS_TRUTH_MAP.STALE.label).not.toBe(STATUS_TRUTH_MAP.FAILED.label);
    expect(STATUS_TRUTH_MAP.AT_RISK.label).not.toBe(STATUS_TRUTH_MAP.CONFIRMED.label);
  });

  it('orders timeline events chronologically, deduplicates IDs, and drops invalid timestamps without inventing events', () => {
    const out = normalizeTimelineEvents([
      { id: 'e2', label: 'Hospital accepted', occurredAt: '2026-12-27T10:10:00Z' },
      { id: 'e1', label: 'Request submitted', occurredAt: '2026-12-27T10:00:00Z' },
      { id: 'e1', label: 'Duplicate ignored', occurredAt: '2026-12-27T10:00:00Z' },
      { id: 'e-bad', label: 'Bad timestamp', occurredAt: 'not-a-date' },
    ]);
    expect(out.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(out[0]?.label).toBe('Request submitted');
    expect(out[1]?.label).toBe('Hospital accepted');
  });
});
