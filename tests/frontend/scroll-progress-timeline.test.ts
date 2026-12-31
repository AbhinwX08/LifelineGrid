import { describe, expect, it } from 'vitest';
import {
  computeScrollProgress,
  computeStepThresholds,
} from '../../frontend/src/components/ui/scroll-timeline';

describe('ScrollProgressTimeline — Content-Independent Scroll Transition Engine', () => {
  it('computes continuous bidirectional scroll progress clamped cleanly to [0, 1]', () => {
    const vh = 900;
    const top = 1000;
    const height = 2000;

    // Above rail start -> 0
    expect(computeScrollProgress(200, vh, top, height)).toBe(0);

    // Mid-scroll forward progression
    const mid1 = computeScrollProgress(900, vh, top, height);
    const mid2 = computeScrollProgress(1600, vh, top, height);
    expect(mid1).toBeGreaterThan(0);
    expect(mid2).toBeGreaterThan(mid1);
    expect(mid2).toBeLessThan(1);

    // Scrolling back upward reverses identically
    expect(computeScrollProgress(900, vh, top, height)).toBe(mid1);

    // Past rail end -> clamped at 1
    expect(computeScrollProgress(3200, vh, top, height)).toBe(1);
  });

  it('produces valid thresholds regardless of content count (1, 2, 4, or empty)', () => {
    expect(computeStepThresholds(0)).toEqual([]);
    expect(computeStepThresholds(1)).toEqual([-1]);

    const four = computeStepThresholds(4);
    expect(four[0]).toBe(-1);
    expect(four[1]).toBeCloseTo(1 / 3 - 0.08, 4);
    expect(four[2]).toBeCloseTo(2 / 3 - 0.08, 4);
    expect(four[3]).toBeCloseTo(1 - 0.08, 4);

    // Simplified 2-step content works with zero Future Scope assumptions
    const two = computeStepThresholds(2);
    expect(two).toEqual([-1, 0.92]);
  });
});
