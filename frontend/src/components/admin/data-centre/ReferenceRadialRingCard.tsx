import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeRadialSegments,
  describeArcPath,
  type ComputedRadialSegment,
  type RadialSegmentDatum,
} from './dataMetrics';

interface ReferenceRadialRingCardProps {
  items: ReadonlyArray<RadialSegmentDatum>;
  title: string;
  subtitle?: string;
  sourceTag?: string;
  unitLabel?: string;
  ariaLabel: string;
  className?: string;
}

const CX = 110;
const CY = 110;
const RADIUS = 74;
const STROKE_W = 24;
const ACTIVE_STROKE_W = 28;

interface PillBadgeProps {
  seg: ComputedRadialSegment;
  isActive: boolean;
  isDimmed: boolean;
  align: 'left' | 'right' | 'center';
  onHoverStart: (id: string) => void;
  onHoverEnd: () => void;
  onTogglePin: (id: string) => void;
}

const PillBadge = memo(function PillBadge({
  seg,
  isActive,
  isDimmed,
  align,
  onHoverStart,
  onHoverEnd,
  onTogglePin,
}: PillBadgeProps) {
  const offsetClass =
    align === 'left'
      ? 'sm:justify-end'
      : align === 'right'
        ? 'sm:justify-start'
        : 'justify-center';

  return (
    <div className={`flex ${offsetClass}`}>
      <button
        type="button"
        onMouseEnter={() => onHoverStart(seg.id)}
        onMouseLeave={onHoverEnd}
        onFocus={() => onHoverStart(seg.id)}
        onBlur={onHoverEnd}
        onClick={() => onTogglePin(seg.id)}
        aria-pressed={isActive}
        className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-[border-color,background-color,color,opacity] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] ${
          isActive
            ? 'border-white/40 bg-[#10324b] text-[#ffffff]'
            : isDimmed
              ? 'border-[#17445b]/60 bg-[#051828] text-[#7d9bad] opacity-60'
              : 'border-[#1e4d66] bg-[#071e30] text-[#eaf7fc] hover:border-[#27e8f2]/60'
        }`}
      >
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: seg.color }}
          aria-hidden="true"
        />
        <span className="whitespace-nowrap">{seg.label}</span>
        <span className="font-mono text-[10px] text-[#9ebcd0] tabular-nums">{seg.value}</span>
      </button>
    </div>
  );
});

/**
 * Performance-optimized reference-driven radial donut ring:
 * - Zero `AnimatePresence mode="wait"` blocking delays (instant non-blocking swaps)
 * - Zero animated `radial-gradient` or SVG `stroke-width` repaints (pure GPU opacity transitions)
 * - Memoized SVG arc geometry & pill badges with stable callbacks
 * - Gentle 45ms hover-leave debounce prevents flicker when sweeping between arcs/pills
 * - Preserves full reference layout: coordinate grid, ambient glow, "100%" resting readout,
 *   staggered side pills, recessed track, exact share %, and caption card on hover/click.
 */
export const ReferenceRadialRingCard = memo(function ReferenceRadialRingCard({
  items,
  title,
  subtitle,
  sourceTag,
  unitLabel = 'records',
  ariaLabel,
  className = '',
}: ReferenceRadialRingCardProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
    };
  }, []);

  const { total, segments, pathsById } = useMemo(() => {
    const computed = computeRadialSegments(items);
    const map = new Map<string, string>();
    for (const seg of computed.segments) {
      map.set(seg.id, describeArcPath(CX, CY, RADIUS, seg.startAngle, seg.endAngle));
    }
    return { ...computed, pathsById: map };
  }, [items]);

  const activeId = pinnedId ?? hoveredId;
  const activeSeg = useMemo(
    () => (activeId ? segments.find((s) => s.id === activeId) ?? null : null),
    [activeId, segments]
  );

  const { leftPills, rightPills } = useMemo(() => {
    const mid = Math.ceil(segments.length / 2);
    return {
      leftPills: segments.slice(0, mid),
      rightPills: segments.slice(mid),
    };
  }, [segments]);

  const handleHoverStart = useCallback((id: string) => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setHoveredId((prev) => (prev === id ? prev : id));
  }, []);

  const handleHoverEnd = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = window.setTimeout(() => {
      setHoveredId(null);
      leaveTimerRef.current = null;
    }, 45);
  }, []);

  const handleTogglePin = useCallback((id: string) => {
    setPinnedId((curr) => (curr === id ? null : id));
  }, []);

  const handleReset = useCallback(() => {
    setPinnedId(null);
    setHoveredId(null);
  }, []);

  const staggerForIndex = (idx: number, count: number, side: 'left' | 'right') => {
    if (count < 3 || idx === 0 || idx === count - 1) return '';
    return side === 'left' ? 'sm:-translate-x-2.5' : 'sm:translate-x-2.5';
  };

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape' && (pinnedId || hoveredId)) {
          handleReset();
        }
      }}
      className={`relative overflow-hidden rounded-2xl border border-[#17445b] bg-[#04111c] ${className}`}
    >
      {/* Static coordinate grid backdrop (composited once) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(39, 130, 165, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(39, 130, 165, 0.14) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'radial-gradient(ellipse at center, black 42%, transparent 92%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 42%, transparent 92%)',
        }}
      />

      {/* Base ambient glow layer (static — never triggers repaint) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[85%]"
        style={{
          background:
            'radial-gradient(ellipse at 50% 62%, rgba(14, 165, 183, 0.22) 0%, rgba(14, 165, 183, 0.06) 44%, transparent 74%)',
        }}
      />

      {/* Pre-stacked per-segment glow layers (GPU opacity crossfade only, zero repaint) */}
      {segments.map((seg) => (
        <div
          key={`glow-${seg.id}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[85%] transition-opacity duration-150 ease-out"
          style={{
            opacity: activeId === seg.id ? 1 : 0,
            willChange: 'opacity',
            background: `radial-gradient(ellipse at 50% 62%, ${seg.color}3d 0%, ${seg.color}12 44%, transparent 74%)`,
          }}
        />
      ))}

      <div className="relative z-10 p-4 sm:p-5">
        {/* Top Caption Slot — strict fixed height so the ring NEVER shifts vertically on hover */}
        <div className="mb-3 flex h-[78px] items-center justify-center overflow-hidden">
          {activeSeg ? (
            <div className="w-full max-w-[400px] rounded-xl border border-white/15 bg-[#061826]/95 px-3.5 py-2 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-[#eaf7fc]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: activeSeg.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{activeSeg.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[10.5px] font-bold text-[#eaf7fc] tabular-nums">
                  {activeSeg.value} {unitLabel} ({activeSeg.percentLabel})
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#9ebcd0]">
                {activeSeg.description ??
                  `Share of ${total} total ${unitLabel} in the current dataset.`}
              </p>
            </div>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-display text-sm font-bold text-[#eaf7fc]">{title}</h3>
                {subtitle ? <p className="truncate text-[11px] text-[#96b3c4]">{subtitle}</p> : null}
              </div>
              {sourceTag ? (
                <span className="shrink-0 rounded-full border border-[#ffb547]/40 bg-[#ffb547]/12 px-2.5 py-0.5 font-mono text-[9.5px] font-bold text-[#ffd38f]">
                  {sourceTag}
                </span>
              ) : null}
            </div>
          )}
        </div>

        {/* Main Radial Stage: Left Pills — Donut Ring — Right Pills */}
        {total === 0 ? (
          <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-[#17445b] text-xs text-[#96b3c4]">
            No {unitLabel} reported for this view yet.
          </div>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_220px_minmax(0,1fr)]">
            {/* Left pill column */}
            <div className="hidden flex-col gap-3 sm:flex">
              {leftPills.map((seg, idx) => (
                <div key={seg.id} className={staggerForIndex(idx, leftPills.length, 'left')}>
                  <PillBadge
                    seg={seg}
                    isActive={activeId === seg.id}
                    isDimmed={Boolean(activeId && activeId !== seg.id)}
                    align="left"
                    onHoverStart={handleHoverStart}
                    onHoverEnd={handleHoverEnd}
                    onTogglePin={handleTogglePin}
                  />
                </div>
              ))}
            </div>

            {/* Stationary Thick Donut Ring (GPU opacity transitions only) */}
            <div
              className="relative mx-auto flex h-[220px] w-[220px] items-center justify-center"
              role="img"
              aria-label={ariaLabel}
            >
              <svg viewBox="0 0 220 220" className="h-full w-full">
                {/* Dark recessed ring track */}
                <circle
                  cx={CX}
                  cy={CY}
                  r={RADIUS}
                  fill="none"
                  stroke="#1c2f3e"
                  strokeWidth={STROKE_W}
                />

                {/* Base proportional segments — GPU opacity only (never animate stroke-width) */}
                {segments.map((seg) => {
                  const isActive = activeId === seg.id;
                  const dimmed = Boolean(activeId && !isActive);
                  const d = pathsById.get(seg.id) ?? '';
                  return (
                    <path
                      key={seg.id}
                      d={d}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={STROKE_W}
                      strokeLinecap="butt"
                      style={{
                        opacity: dimmed ? 0.14 : 1,
                        transition: 'opacity 120ms ease-out',
                        willChange: 'opacity',
                      }}
                      onMouseEnter={() => handleHoverStart(seg.id)}
                      onMouseLeave={handleHoverEnd}
                      onClick={() => handleTogglePin(seg.id)}
                      className="cursor-pointer"
                    />
                  );
                })}

                {/* Single lightweight highlight stroke rendered only on active arc */}
                {activeSeg ? (
                  <path
                    d={pathsById.get(activeSeg.id) ?? ''}
                    fill="none"
                    stroke={activeSeg.color}
                    strokeWidth={ACTIVE_STROKE_W}
                    strokeLinecap="butt"
                    className="pointer-events-none"
                  />
                ) : null}
              </svg>

              {/* Center Percentage Readout (instant crisp swap, zero flicker) */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <p className="font-display text-3xl font-extrabold tracking-tight text-[#ffffff] tabular-nums">
                  {activeSeg ? activeSeg.percentLabel : '100%'}
                </p>
                <p className="mt-0.5 max-w-[116px] truncate font-mono text-[10px] font-medium text-[#9ebcd0] tabular-nums">
                  {activeSeg ? `${activeSeg.value} ${unitLabel}` : `${total} ${unitLabel}`}
                </p>
              </div>
            </div>

            {/* Right pill column */}
            <div className="hidden flex-col gap-3 sm:flex">
              {rightPills.map((seg, idx) => (
                <div key={seg.id} className={staggerForIndex(idx, rightPills.length, 'right')}>
                  <PillBadge
                    seg={seg}
                    isActive={activeId === seg.id}
                    isDimmed={Boolean(activeId && activeId !== seg.id)}
                    align="right"
                    onHoverStart={handleHoverStart}
                    onHoverEnd={handleHoverEnd}
                    onTogglePin={handleTogglePin}
                  />
                </div>
              ))}
            </div>

            {/* Responsive Mobile Pill Row */}
            <div className="flex flex-wrap justify-center gap-2 sm:hidden">
              {segments.map((seg) => (
                <PillBadge
                  key={`mob-${seg.id}`}
                  seg={seg}
                  isActive={activeId === seg.id}
                  isDimmed={Boolean(activeId && activeId !== seg.id)}
                  align="center"
                  onHoverStart={handleHoverStart}
                  onHoverEnd={handleHoverEnd}
                  onTogglePin={handleTogglePin}
                />
              ))}
            </div>
          </div>
        )}

        {/* Footer hint */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/60 pt-2 text-[10px] text-[#8eb0c3]">
          <span>Hover or click any pill or ring segment to inspect its exact share.</span>
          {pinnedId ? (
            <button
              type="button"
              onClick={handleReset}
              className="cursor-pointer font-semibold text-[#27e8f2] hover:underline"
            >
              Reset to 100%
            </button>
          ) : (
            <span className="font-mono text-[#a9c2d0]">Total: {total}</span>
          )}
        </div>
      </div>
    </div>
  );
});
