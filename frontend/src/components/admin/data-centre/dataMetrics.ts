export interface RadialSegmentDatum {
  id: string;
  label: string;
  value: number;
  color: string;
  description?: string;
  sourceLabel?: string;
}

export interface ComputedRadialSegment extends RadialSegmentDatum {
  fraction: number;
  percent: number;
  percentLabel: string;
  startAngle: number;
  endAngle: number;
}

export function formatExactPercent(value: number, total: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return '0%';
  }
  const pct = (value / total) * 100;
  if (pct === 0 || Math.abs(pct - Math.round(pct)) < 0.05) {
    return `${Math.round(pct)}%`;
  }
  return `${pct.toFixed(1)}%`;
}

export function computeRadialSegments(
  items: ReadonlyArray<RadialSegmentDatum>
): { total: number; segments: ComputedRadialSegment[] } {
  const safeItems = items.filter((it) => Number.isFinite(it.value) && it.value >= 0);
  const total = safeItems.reduce((sum, it) => sum + it.value, 0);
  if (total <= 0) {
    return { total: 0, segments: [] };
  }

  let cursor = -90; // 12 o'clock start
  const segments: ComputedRadialSegment[] = safeItems
    .filter((it) => it.value > 0)
    .map((it) => {
      const fraction = it.value / total;
      const sweep = fraction * 360;
      const startAngle = cursor;
      const endAngle = cursor + sweep;
      cursor = endAngle;
      return {
        ...it,
        fraction,
        percent: fraction * 100,
        percentLabel: formatExactPercent(it.value, total),
        startAngle,
        endAngle,
      };
    });

  return { total, segments };
}

export function formatOptionalMetric(
  value: number | string | null | undefined,
  suffix = ''
): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '—';
    return trimmed;
  }
  if (!Number.isFinite(value)) return '—';
  return `${value}${suffix}`;
}

/**
 * Generates an SVG donut arc path between startAngleDeg and endAngleDeg.
 */
export function describeArcPath(
  cx: number,
  cy: number,
  radius: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const sweep = endAngleDeg - startAngleDeg;
  if (sweep >= 359.999) {
    const mid = startAngleDeg + 180;
    return `${describeArcPath(cx, cy, radius, startAngleDeg, mid)} ${describeArcPath(
      cx,
      cy,
      radius,
      mid,
      endAngleDeg - 0.01
    )}`;
  }
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + radius * Math.cos(rad(startAngleDeg));
  const y1 = cy + radius * Math.sin(rad(startAngleDeg));
  const x2 = cx + radius * Math.cos(rad(endAngleDeg));
  const y2 = cy + radius * Math.sin(rad(endAngleDeg));
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${x1.toFixed(3)} ${y1.toFixed(3)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(3)} ${y2.toFixed(3)}`;
}
