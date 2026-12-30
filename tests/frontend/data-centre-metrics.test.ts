import { describe, expect, it } from 'vitest';
import {
  computeRadialSegments,
  describeArcPath,
  formatExactPercent,
  formatOptionalMetric,
} from '../../frontend/src/components/admin/data-centre/dataMetrics';

describe('Data Centre radial ring & metric helpers', () => {
  it('formats exact shares cleanly without fabricating values', () => {
    expect(formatExactPercent(1, 8)).toBe('12.5%');
    expect(formatExactPercent(50, 100)).toBe('50%');
    expect(formatExactPercent(0, 0)).toBe('0%');
    expect(formatExactPercent(5, Number.NaN)).toBe('0%');
  });

  it('computes contiguous non-overlapping 360-degree radial segments', () => {
    const { total, segments } = computeRadialSegments([
      { id: 'a', label: 'Accepted', value: 1, color: '#00c99a' },
      { id: 'b', label: 'Pending', value: 3, color: '#27e8f2' },
      { id: 'c', label: 'Zero', value: 0, color: '#64748b' },
      { id: 'd', label: 'Declined', value: 4, color: '#ff4d61' },
    ]);

    expect(total).toBe(8);
    expect(segments).toHaveLength(3);
    expect(segments[0]!.percentLabel).toBe('12.5%');
    expect(segments[0]!.startAngle).toBe(-90);
    expect(segments[2]!.endAngle).toBe(270);
  });

  it('handles empty/zero datasets honestly', () => {
    expect(computeRadialSegments([])).toEqual({ total: 0, segments: [] });
    expect(computeRadialSegments([{ id: 'x', label: 'None', value: 0, color: '#fff' }])).toEqual({
      total: 0,
      segments: [],
    });
  });

  it('generates valid SVG arc paths including full 360 circles', () => {
    const partial = describeArcPath(110, 110, 74, -90, 0);
    expect(partial.startsWith('M ')).toBe(true);
    expect(partial).toContain(' A 74 74 0 0 1 ');

    const full = describeArcPath(110, 110, 74, -90, 270);
    expect(full.split('M ').length - 1).toBe(2);
  });

  it('preserves honest unavailable/insufficient metric labels', () => {
    expect(formatOptionalMetric(null, ' min')).toBe('—');
    expect(formatOptionalMetric(undefined, ' min')).toBe('—');
    expect(formatOptionalMetric('INSUFFICIENT DATA', ' min')).toBe('INSUFFICIENT DATA');
    expect(formatOptionalMetric(4.2, ' min')).toBe('4.2 min');
    expect(formatOptionalMetric(0)).toBe('0');
  });
});
