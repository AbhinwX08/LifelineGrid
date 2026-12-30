'use client';

import { useEffect, useMemo, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { BarChart3, PieChart } from 'lucide-react';

export interface AnalyticsDatum {
  label: string;
  value: number;
  color: string;
}

interface MorphingAnalyticsChartProps {
  data: AnalyticsDatum[];
  ariaLabel: string;
}

type ChartMode = 'bar' | 'ring';

const VIEW_W = 280;
const VIEW_H = 152;
const SAMPLES = 24;

// Ring geometry (centered horizontally in SVG stage)
const RING_CX = 140;
const RING_CY = 76;
const RING_R = 54;
const RING_STROKE = 18;

// Bar geometry (aligned vertical columns in the exact same SVG stage)
const BAR_BASELINE = 124;
const BAR_MAX_H = 92;
const BAR_GAP = 14;
const BAR_STROKE = 26;

interface Point {
  x: number;
  y: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function buildInterpolatedPath(barPts: Point[], ringPts: Point[], t: number): string {
  let d = '';
  for (let i = 0; i < barPts.length; i++) {
    const bp = barPts[i]!;
    const rp = ringPts[i]!;
    const x = lerp(bp.x, rp.x, t);
    const y = lerp(bp.y, rp.y, t);
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
  }
  return d;
}

function MorphingDatumPath({
  barPts,
  ringPts,
  color,
  progress,
  isHovered,
  dimmed,
  onEnter,
  onLeave,
  label,
  value,
  sharePct,
}: {
  barPts: Point[];
  ringPts: Point[];
  color: string;
  progress: ReturnType<typeof useMotionValue<number>>;
  isHovered: boolean;
  dimmed: boolean;
  onEnter: () => void;
  onLeave: () => void;
  label: string;
  value: number;
  sharePct: number;
}) {
  const pathD = useTransform(progress, (t) => buildInterpolatedPath(barPts, ringPts, t));
  const strokeW = useTransform(progress, [0, 1], [BAR_STROKE, RING_STROKE]);
  const boostedW = useTransform(strokeW, (w) => (isHovered ? w + 3 : w));

  return (
    <motion.path
      d={pathD}
      fill="none"
      stroke={color}
      strokeWidth={boostedW}
      strokeLinecap="butt"
      role="graphics-symbol"
      aria-label={`${label}: ${value} (${sharePct}%)`}
      tabIndex={0}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      style={{
        opacity: dimmed ? 0.38 : 1,
        transition: 'opacity 160ms ease',
      }}
      className="cursor-default outline-none focus-visible:opacity-100"
    />
  );
}

/**
 * True geometric SVG morphing chart inspired by the ClickUp Artifacts launch video:
 * every datum lives as a single `<motion.path>` that smoothly bends and wraps
 * from an aligned vertical bar (progress = 0) into a proportional donut-ring arc
 * (progress = 1) while the surrounding card stays completely stationary.
 */
export function MorphingAnalyticsChart({ data, ariaLabel }: MorphingAnalyticsChartProps) {
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<ChartMode>('bar');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const progress = useMotionValue(0);

  useEffect(() => {
    const target = mode === 'ring' ? 1 : 0;
    if (reduce) {
      progress.set(target);
      return;
    }
    const ctrl = animate(progress, target, {
      duration: 0.62,
      ease: [0.22, 1, 0.36, 1],
    });
    return () => ctrl.stop();
  }, [mode, progress, reduce]);

  const total = useMemo(() => data.reduce((sum, d) => sum + d.value, 0), [data]);
  const maxVal = useMemo(() => Math.max(1, ...data.map((d) => d.value)), [data]);

  const geometry = useMemo(() => {
    const n = Math.max(1, data.length);
    const totalBarSpan = n * BAR_STROKE + (n - 1) * BAR_GAP;
    const startX = (VIEW_W - totalBarSpan) / 2 + BAR_STROKE / 2;

    const gapAngle = 0.045;
    const totalGap = gapAngle * n;
    const usableArc = Math.max(0.2, Math.PI * 2 - totalGap);
    let cursorAngle = -Math.PI / 2;

    return data.map((d, idx) => {
      const fraction = total > 0 ? d.value / total : 1 / n;
      const barHeight = Math.max(10, (d.value / maxVal) * BAR_MAX_H);
      const bx = startX + idx * (BAR_STROKE + BAR_GAP);
      const yBottom = BAR_BASELINE;
      const yTop = BAR_BASELINE - barHeight;

      const startAngle = cursorAngle;
      const sweep = Math.max(0.05, fraction * usableArc);
      const endAngle = startAngle + sweep;
      cursorAngle = endAngle + gapAngle;

      const barPts: Point[] = [];
      const ringPts: Point[] = [];
      for (let s = 0; s <= SAMPLES; s++) {
        const u = s / SAMPLES;
        barPts.push({ x: bx, y: lerp(yBottom, yTop, u) });
        const angle = lerp(startAngle, endAngle, u);
        ringPts.push({
          x: RING_CX + Math.cos(angle) * RING_R,
          y: RING_CY + Math.sin(angle) * RING_R,
        });
      }

      return {
        ...d,
        barX: bx,
        yTop,
        fraction,
        sharePct: total > 0 ? Math.round((d.value / total) * 100) : 0,
        barPts,
        ringPts,
      };
    });
  }, [data, maxVal, total]);

  const activeDatum = hoveredIndex !== null ? geometry[hoveredIndex] : null;
  const barLabelOpacity = useTransform(progress, [0, 0.35], [1, 0]);
  const ringCenterOpacity = useTransform(progress, [0.6, 1], [0, 1]);

  return (
    <div className="space-y-2.5">
      {/* Mode Toggle + Exact Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Chart visualization type"
          className="inline-flex rounded-lg border border-[#17445b] bg-[#051828] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'bar'}
            onClick={() => setMode('bar')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold transition-colors ${
              mode === 'bar'
                ? 'bg-[#0e354f] text-[#27e8f2]'
                : 'text-[#8eb0c3] hover:text-[#eaf7fc]'
            }`}
          >
            <BarChart3 className="h-3 w-3" aria-hidden="true" />
            <span>Bars</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ring'}
            onClick={() => setMode('ring')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold transition-colors ${
              mode === 'ring'
                ? 'bg-[#0e354f] text-[#27e8f2]'
                : 'text-[#8eb0c3] hover:text-[#eaf7fc]'
            }`}
          >
            <PieChart className="h-3 w-3" aria-hidden="true" />
            <span>Ring</span>
          </button>
        </div>

        <span className="font-mono text-[10px] text-[#96b3c4] tabular-nums">
          {activeDatum
            ? `${activeDatum.label}: ${activeDatum.value} (${activeDatum.sharePct}%)`
            : `Total: ${total}`}
        </span>
      </div>

      {/* Stationary SVG Morph Stage */}
      <div
        className="relative flex h-[168px] items-center justify-center rounded-xl border border-[#17445b]/60 bg-[#051828]/80 px-2"
        role="img"
        aria-label={ariaLabel}
      >
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-full w-full max-w-[320px]"
          aria-hidden="false"
        >
          {/* Subtle ring track revealed as bars bend into ring */}
          <motion.circle
            cx={RING_CX}
            cy={RING_CY}
            r={RING_R}
            fill="none"
            stroke="#0d2b40"
            strokeWidth={RING_STROKE}
            style={{ opacity: ringCenterOpacity }}
          />

          {/* Single set of paths morphing smoothly from Bars -> Ring */}
          {geometry.map((g, idx) => (
            <MorphingDatumPath
              key={g.label}
              barPts={g.barPts}
              ringPts={g.ringPts}
              color={g.color}
              progress={progress}
              isHovered={hoveredIndex === idx}
              dimmed={hoveredIndex !== null && hoveredIndex !== idx}
              onEnter={() => setHoveredIndex(idx)}
              onLeave={() => setHoveredIndex(null)}
              label={g.label}
              value={g.value}
              sharePct={g.sharePct}
            />
          ))}

          {/* Bar values & labels (fade out cleanly as bars bend) */}
          <motion.g style={{ opacity: barLabelOpacity, pointerEvents: 'none' }}>
            {geometry.map((g) => (
              <g key={`${g.label}-lbl`}>
                <text
                  x={g.barX}
                  y={g.yTop - 7}
                  textAnchor="middle"
                  fill="#eaf7fc"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono, monospace)"
                >
                  {g.value}
                </text>
                <text
                  x={g.barX}
                  y={BAR_BASELINE + 14}
                  textAnchor="middle"
                  fill="#a9c2d0"
                  fontSize="8.5"
                  fontWeight="500"
                >
                  {g.label}
                </text>
              </g>
            ))}
          </motion.g>

          {/* Ring center readout (fades in as ring closes) */}
          <motion.g style={{ opacity: ringCenterOpacity, pointerEvents: 'none' }}>
            <text
              x={RING_CX}
              y={RING_CY - 2}
              textAnchor="middle"
              fill="#eaf7fc"
              fontSize="17"
              fontWeight="800"
              fontFamily="var(--font-mono, monospace)"
            >
              {activeDatum ? activeDatum.value : total}
            </text>
            <text
              x={RING_CX}
              y={RING_CY + 12}
              textAnchor="middle"
              fill="#9db9c9"
              fontSize="8.5"
              fontWeight="600"
            >
              {activeDatum ? activeDatum.label : 'Total'}
            </text>
          </motion.g>
        </svg>
      </div>

      {/* Compact interactive legend synced in both modes */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        {geometry.map((g, idx) => (
          <button
            key={`${g.label}-legend`}
            type="button"
            onMouseEnter={() => setHoveredIndex(idx)}
            onMouseLeave={() => setHoveredIndex(null)}
            onFocus={() => setHoveredIndex(idx)}
            onBlur={() => setHoveredIndex(null)}
            className={`inline-flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10px] transition-colors ${
              hoveredIndex === idx ? 'bg-[#0e354f] text-[#eaf7fc]' : 'text-[#9db9c9]'
            }`}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: g.color }}
            />
            <span>{g.label}</span>
            <span className="font-mono font-bold text-[#eaf7fc] tabular-nums">{g.value}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default MorphingAnalyticsChart;
