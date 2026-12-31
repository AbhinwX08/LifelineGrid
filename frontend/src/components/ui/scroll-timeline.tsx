import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface ScrollTimelineMilestone {
  id: string;
  /** Compact stage or date badge label (e.g., "PRESENT", "FUTURE · PHASE A"). */
  stage: string;
  title: string;
  /** Optional concise summary sentence. */
  description?: string;
  /** Optional structured content rendered beneath the title (e.g., compact capability list). */
  content?: ReactNode;
  /** Accent hex color for the active dot ring and stage badge. */
  accentColor?: string;
  /** Marks the starting Present milestone with a subtly distinct foundation ring. */
  isStartingPoint?: boolean;
}

export interface ScrollTimelineProps {
  milestones: ReadonlyArray<ScrollTimelineMilestone>;
  className?: string;
  ariaLabel?: string;
}

export interface ScrollProgressItem {
  id: string;
  /** Arbitrary section content — completely decoupled from any specific text or card schema. */
  content: ReactNode;
  /** Accent hex color for the active node dot & glow halo. */
  accentColor?: string;
  /** Slightly larger foundation dot for the starting item. */
  isStartingPoint?: boolean;
}

export interface ScrollProgressTimelineProps {
  items: ReadonlyArray<ScrollProgressItem>;
  /** `'left'` keeps full horizontal width for rich grids; `'center'` alternates left/right like @ibrandify. */
  align?: 'left' | 'center';
  /** Custom CSS gradient for the animated foreground line. */
  lineGradient?: string;
  /** Optional accessible label for the timeline region. */
  ariaLabel?: string;
  /** Optional key that forces geometry re-measurement when external filters change. */
  resetKey?: string;
  className?: string;
}

/**
 * Pure, testable scroll-progress computation matching the original ScrollTimeline math.
 * Returns a clamped ratio in `[0, 1]` that advances downward and reverses upward 1:1.
 */
export function computeScrollProgress(
  scrollY: number,
  viewportHeight: number,
  railDocTop: number,
  railHeight: number
): number {
  const safeVh = Math.max(1, viewportHeight);
  const safeHeight = Math.max(1, railHeight);
  const triggerY = scrollY + safeVh * 0.62;
  const raw = (triggerY - railDocTop) / (safeHeight * 0.88);
  return raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
}

/** Computes activation thresholds for N steps (first step always active on load). */
export function computeStepThresholds(count: number): number[] {
  if (count <= 0) return [];
  const divisor = Math.max(1, count - 1);
  return Array.from({ length: count }, (_, idx) =>
    idx === 0 ? -1 : Math.max(0, idx / divisor - 0.08)
  );
}

/**
 * Shared high-performance scroll transition hook:
 * - Zero React state updates or re-renders during scroll.
 * - Direct GPU compositor `transform: translate3d(-50%, 0, 0) scaleY(progress)`.
 * - Cached document geometry refreshed only on mount, resize, `resetKey`, and `ResizeObserver`.
 * - Full `prefers-reduced-motion: reduce` support (static full rail, all steps visible).
 */
function useScrollProgressRail(itemCount: number, resetKey?: string) {
  const railRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    const lineEl = lineRef.current;
    const railEl = railRef.current;
    if (!lineEl || !railEl || itemCount === 0) return;

    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let reducedMotion = mq?.matches ?? false;
    let rafId: number | null = null;
    let railDocTop = 0;
    let railHeight = 1;
    let viewportHeight = window.innerHeight || 1;
    const thresholds = computeStepThresholds(itemCount);
    const lastActive: boolean[] = new Array(itemCount).fill(false);

    const measureGeometry = () => {
      const rect = railEl.getBoundingClientRect();
      railDocTop = rect.top + window.scrollY;
      railHeight = Math.max(1, rect.height);
      viewportHeight = window.innerHeight || 1;
    };

    const applyProgress = (progress: number, forceAllActive = false) => {
      lineEl.style.transform = `translate3d(-50%, 0, 0) scaleY(${progress.toFixed(4)})`;
      lineEl.dataset.progress = progress.toFixed(3);
      for (let i = 0; i < itemCount; i += 1) {
        const shouldActivate =
          forceAllActive || i === 0 || progress >= (thresholds[i] ?? 0);
        if (lastActive[i] !== shouldActivate) {
          lastActive[i] = shouldActivate;
          const node = itemRefs.current[i];
          if (node) {
            node.dataset.active = shouldActivate ? 'true' : 'false';
          }
        }
      }
    };

    const updateFrame = () => {
      rafId = null;
      if (reducedMotion) {
        applyProgress(1, true);
        return;
      }
      const progress = computeScrollProgress(
        window.scrollY,
        viewportHeight,
        railDocTop,
        railHeight
      );
      applyProgress(progress, false);
    };

    const scheduleFrame = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateFrame);
    };

    const handleResize = () => {
      measureGeometry();
      scheduleFrame();
    };

    const handleReducedMotionChange = () => {
      reducedMotion = mq?.matches ?? false;
      measureGeometry();
      updateFrame();
    };

    measureGeometry();
    updateFrame();

    window.addEventListener('scroll', scheduleFrame, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });
    mq?.addEventListener('change', handleReducedMotionChange);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        measureGeometry();
        scheduleFrame();
      });
      ro.observe(railEl);
    }

    return () => {
      window.removeEventListener('scroll', scheduleFrame);
      window.removeEventListener('resize', handleResize);
      mq?.removeEventListener('change', handleReducedMotionChange);
      if (ro) ro.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }, [itemCount, resetKey]);

  return { railRef, lineRef, itemRefs };
}

/**
 * Content-independent reusable scroll-animated timeline wrapper.
 * Works identically with rich multi-column card grids (`align="left"`), concise milestone lists,
 * or minimal placeholder sections (`align="center"` or `"left"`).
 */
export function ScrollProgressTimeline({
  items,
  align = 'left',
  lineGradient = 'linear-gradient(180deg, #27e8f2 0%, #38bdf8 34%, #34d399 68%, #a78bfa 100%)',
  ariaLabel = 'Scroll progress timeline',
  resetKey,
  className,
}: ScrollProgressTimelineProps) {
  const { railRef, lineRef, itemRefs } = useScrollProgressRail(items.length, resetKey);

  if (items.length === 0) return null;

  const isCentered = align === 'center';

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      data-scroll-timeline="true"
      data-timeline-align={align}
      className={cn('relative w-full', className)}
    >
      <div ref={railRef} className="relative">
        {/* Background faded rail */}
        <div
          aria-hidden="true"
          className={cn(
            'absolute top-0 bottom-0 w-[2px] -translate-x-1/2 rounded-full bg-[#1a3e54]/80',
            isCentered ? 'left-4 md:left-1/2' : 'left-2.5 sm:left-3'
          )}
        />

        {/* Original GPU compositor scroll-drawing progress line — ZERO transition lag */}
        <div
          ref={lineRef}
          data-timeline-progress="true"
          data-progress="0.000"
          aria-hidden="true"
          className={cn(
            'absolute top-0 bottom-0 z-0 w-[2px] origin-top rounded-full will-change-transform',
            isCentered ? 'left-4 md:left-1/2' : 'left-2.5 sm:left-3'
          )}
          style={{
            background: lineGradient,
            transform: 'translate3d(-50%, 0, 0) scaleY(0)',
          }}
        />

        <ol className={cn('relative z-10 flex flex-col', isCentered ? 'gap-12 sm:gap-16 md:gap-20' : 'gap-12 sm:gap-14')}>
          {items.map((item, index) => {
            const isEven = index % 2 === 0;
            const accent = item.accentColor ?? '#27e8f2';
            const initialActive = index === 0;

            return (
              <li
                key={item.id}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                data-scroll-step={item.id}
                data-active={initialActive ? 'true' : 'false'}
                style={{ '--tl-accent': accent } as CSSProperties}
                className={cn(
                  'group relative flex w-full flex-col items-start',
                  isCentered && 'md:flex-row',
                  isCentered && isEven && 'md:flex-row-reverse'
                )}
              >
                {/* Glowing Scroll-Activated Node Dot */}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-1.5 z-20 -translate-x-1/2 scale-95 rounded-full border-2 border-[#2b526a] bg-[#0b2336] transition-transform duration-300 ease-out motion-reduce:transition-none',
                    'group-data-[active=true]:scale-110 group-data-[active=true]:border-[var(--tl-accent)] group-data-[active=true]:bg-[#041120] group-data-[active=true]:shadow-[0_0_0_4px_rgba(4,17,32,0.9),0_0_14px_-2px_var(--tl-accent)]',
                    isCentered ? 'left-4 md:left-1/2' : 'left-2.5 sm:left-3',
                    item.isStartingPoint ? 'h-5 w-5' : 'h-4 w-4'
                  )}
                >
                  <span className="block h-full w-full scale-0 rounded-full bg-[var(--tl-accent)] transition-transform duration-300 ease-out group-data-[active=true]:scale-50 motion-reduce:transition-none" />
                </span>

                {isCentered ? <div className="hidden w-1/2 md:block" aria-hidden="true" /> : null}

                {/* Arbitrary Child Content with Smooth Scroll Reveal */}
                <div
                  className={cn(
                    'w-full translate-y-3 opacity-55 transition-[opacity,transform] duration-300 ease-out motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none',
                    'group-data-[active=true]:translate-y-0 group-data-[active=true]:opacity-100',
                    isCentered
                      ? cn('pl-11 md:w-1/2 md:pl-0', isEven ? 'md:pr-12 md:text-right' : 'md:pl-12 md:text-left')
                      : 'pl-8 sm:pl-10'
                  )}
                >
                  {item.content}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/**
 * Backward-compatible Scroll Animated Timeline adapted from @ibrandify/components/scroll-timeline.
 * Now delegates to the shared content-independent `ScrollProgressTimeline` engine.
 */
export function ScrollTimeline({
  milestones,
  className,
  ariaLabel = 'Roadmap timeline',
}: ScrollTimelineProps) {
  if (milestones.length === 0) return null;

  const items: ScrollProgressItem[] = milestones.map((milestone, index) => {
    const isEven = index % 2 === 0;
    return {
      id: milestone.id,
      accentColor: milestone.accentColor,
      isStartingPoint: milestone.isStartingPoint,
      content: (
        <>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1d445c] bg-[#061826]/85 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.12em] text-[#8eb0c3] uppercase transition-colors duration-300 motion-reduce:transition-none group-data-[active=true]:border-[var(--tl-accent)] group-data-[active=true]:bg-[#082236]/95 group-data-[active=true]:text-[var(--tl-accent)]">
            {milestone.stage}
          </div>
          <h3 className="mt-3 font-display text-xl font-extrabold leading-snug tracking-tight text-[#eef7fc] sm:text-2xl">
            {milestone.title}
          </h3>
          {milestone.description ? (
            <p className="mt-2 text-sm leading-relaxed text-[#a9c2d0]">{milestone.description}</p>
          ) : null}
          {milestone.content ? (
            <div className={cn('mt-4', isEven ? 'md:flex md:flex-col md:items-end' : '')}>
              {milestone.content}
            </div>
          ) : null}
        </>
      ),
    };
  });

  return (
    <ScrollProgressTimeline
      items={items}
      align="center"
      lineGradient="linear-gradient(180deg, #27e8f2 0%, #34d399 52%, #a78bfa 100%)"
      ariaLabel={ariaLabel}
      className={cn('mx-auto max-w-5xl px-2 py-8 sm:px-4 sm:py-12', className)}
    />
  );
}

export default ScrollTimeline;
