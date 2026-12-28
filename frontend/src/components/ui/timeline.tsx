'use client';

import {
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import gsap from 'gsap';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export type HorizontalTimelineStatus = 'completed' | 'active' | 'pending' | 'attention';

export interface HorizontalTimelineItem {
  id: string;
  label: string;
  timestamp: string | null;
  caption: string;
  status: HorizontalTimelineStatus;
}

export interface TimelineProps {
  items: HorizontalTimelineItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  title?: string;
  periodLabel?: string;
  duration?: number;
  className?: string;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeToReducedMotion(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches ?? false;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
}

function statusColors(status: HorizontalTimelineStatus) {
  switch (status) {
    case 'completed':
      return {
        dot: '#00c99a',
        stem: 'rgba(0, 201, 154, 0.75)',
        title: 'text-[#7ef2d4]',
        dotBorder: 'border-[#00c99a] bg-[#06362f] text-[#7ef2d4]',
      };
    case 'active':
      return {
        dot: '#27e8f2',
        stem: 'rgba(39, 232, 242, 0.9)',
        title: 'text-[#27e8f2]',
        dotBorder: 'border-[#27e8f2] bg-[#073a4a] text-[#eaf7fc] shadow-[0_0_14px_-2px_#27e8f2]',
      };
    case 'attention':
      return {
        dot: '#ffb547',
        stem: 'rgba(255, 181, 71, 0.8)',
        title: 'text-[#ffd38f]',
        dotBorder: 'border-[#ffb547] bg-[#302410] text-[#ffd38f]',
      };
    default:
      return {
        dot: '#3d637a',
        stem: 'rgba(61, 99, 122, 0.55)',
        title: 'text-[#96b3c4]',
        dotBorder: 'border-[#2a556e] bg-[#061a2b] text-[#96b3c4]',
      };
  }
}

export function Timeline({
  items,
  selectedId,
  onSelect,
  title,
  periodLabel,
  duration = 0.65,
  className,
}: TimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  const lastCompletedOrActiveIdx = items.reduce((acc, item, i) => {
    if (item.status === 'completed' || item.status === 'active') return i;
    return acc;
  }, 0);
  const progressPct =
    items.length > 1
      ? Math.round((lastCompletedOrActiveIdx / (items.length - 1)) * 100)
      : 0;

  // Scoped GSAP reveal for horizontal progress line, alternating vertical stems, dots, and copy
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || items.length === 0) return;

    const ctx = gsap.context(() => {
      const stems = el.querySelectorAll<HTMLElement>('.hg-stem');
      const dots = el.querySelectorAll<HTMLElement>('.hg-dot');
      const copies = el.querySelectorAll<HTMLElement>('.hg-copy');
      const line = el.querySelector<HTMLElement>('.hg-journey-line');

      if (reducedMotion) {
        if (line) gsap.set(line, { width: `${progressPct}%` });
        gsap.set(stems, { scaleY: 1 });
        gsap.set(dots, { scale: 1 });
        gsap.set(copies, { opacity: 1, y: 0 });
        return;
      }

      const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
      if (line) {
        tl.fromTo(line, { width: '0%' }, { width: `${progressPct}%`, duration: duration * 1.1 });
      }
      tl.fromTo(
        stems,
        { scaleY: 0 },
        { scaleY: 1, duration: duration * 0.55, stagger: 0.055 },
        0.05
      )
        .fromTo(
          dots,
          { scale: 0 },
          { scale: 1, duration: duration * 0.45, stagger: 0.055, ease: 'back.out(1.6)' },
          0.08
        )
        .fromTo(
          copies,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: duration * 0.5, stagger: 0.055 },
          0.14
        );
    }, el);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, progressPct, reducedMotion, duration]);

  const scrollTrack = (dir: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: dir * 220, behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  if (items.length === 0) return null;

  return (
    <div ref={containerRef} className={cn('relative min-w-0', className)}>
      {/* Optional header bar with contained horizontal scroll arrows */}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-[10px]">
          {title ? (
            <span className="truncate font-display font-bold text-[#eaf7fc]">{title}</span>
          ) : null}
          {periodLabel ? (
            <span className="truncate font-mono text-[9.5px] text-[#7c99aa]">{periodLabel}</span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => scrollTrack(-1)}
            aria-label="Scroll timeline left"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollTrack(1)}
            aria-label="Scroll timeline right"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Contained Horizontal Alternating Scroll Track (zero page scroll hijacking) */}
      <div
        ref={scrollerRef}
        className="relative overflow-x-auto rounded-xl border border-[#17445b]/80 bg-[#051828] px-4 py-3 scrollbar-thin"
      >
        <div
          className="relative flex min-w-max items-stretch"
          style={{ height: '164px' }}
        >
          {/* Base full-width horizontal axis track */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-6 left-6 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[#163a50]"
          />
          {/* Animated GSAP progress line */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-6 left-6 top-1/2 h-[2px] -translate-y-1/2"
          >
            <div
              className="hg-journey-line h-full rounded-full"
              style={{
                width: `${progressPct}%`,
                background: 'linear-gradient(90deg, #00c99a 0%, #27e8f2 100%)',
                boxShadow: '0 0 10px rgba(39, 232, 242, 0.45)',
              }}
            />
          </div>

          {/* Alternating Top / Bottom Milestone Columns */}
          {items.map((item, idx) => {
            const isTop = idx % 2 === 0;
            const isSelected = selectedId === item.id;
            const colors = statusColors(item.status);
            const stemStyle: CSSProperties = {
              backgroundColor: isSelected ? '#27e8f2' : colors.stem,
              transformOrigin: isTop ? 'bottom center' : 'top center',
            };

            return (
              <div
                key={item.id}
                className="relative flex w-[112px] shrink-0 flex-col items-center"
              >
                {/* Top Half */}
                <div className="relative flex h-1/2 w-full flex-col items-center justify-end pb-7">
                  {isTop ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        aria-pressed={isSelected}
                        aria-label={`${item.label}: ${item.status}. Click for details.`}
                        className={cn(
                          'hg-copy group z-10 flex w-full cursor-pointer flex-col items-center rounded-lg px-1.5 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]',
                          isSelected ? 'bg-[#0b3146]/90' : 'hover:bg-[#082436]/80'
                        )}
                      >
                        <span className={cn('text-[10.5px] leading-tight font-bold', isSelected ? 'text-[#eaf7fc]' : colors.title)}>
                          {item.label}
                        </span>
                        <span className="mt-0.5 max-w-[100px] truncate font-mono text-[8.5px] text-[#7fa0b3]">
                          {item.timestamp ?? item.caption}
                        </span>
                      </button>
                      <span
                        aria-hidden="true"
                        className="hg-stem absolute bottom-0 left-1/2 h-[26px] w-[1.5px] -translate-x-1/2"
                        style={stemStyle}
                      />
                    </>
                  ) : null}
                </div>

                {/* Center Milestone Dot mathematically centered on the horizontal axis */}
                <div className="pointer-events-none absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
                  <button
                    type="button"
                    onClick={() => onSelect(item.id)}
                    aria-pressed={isSelected}
                    aria-label={`${item.label}: ${item.status}`}
                    className={cn(
                      'hg-dot pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-2 text-[9.5px] font-bold transition-transform duration-150 hover:scale-115 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]',
                      colors.dotBorder,
                      isSelected && 'scale-125 border-[#27e8f2] ring-4 ring-[#27e8f2]/20'
                    )}
                  >
                    {item.status === 'completed' ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      idx + 1
                    )}
                  </button>
                </div>

                {/* Bottom Half */}
                <div className="relative flex h-1/2 w-full flex-col items-center justify-start pt-7">
                  {!isTop ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="hg-stem absolute top-0 left-1/2 h-[26px] w-[1.5px] -translate-x-1/2"
                        style={stemStyle}
                      />
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        aria-pressed={isSelected}
                        aria-label={`${item.label}: ${item.status}. Click for details.`}
                        className={cn(
                          'hg-copy group z-10 flex w-full cursor-pointer flex-col items-center rounded-lg px-1.5 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]',
                          isSelected ? 'bg-[#0b3146]/90' : 'hover:bg-[#082436]/80'
                        )}
                      >
                        <span className={cn('text-[10.5px] leading-tight font-bold', isSelected ? 'text-[#eaf7fc]' : colors.title)}>
                          {item.label}
                        </span>
                        <span className="mt-0.5 max-w-[100px] truncate font-mono text-[8.5px] text-[#7fa0b3]">
                          {item.timestamp ?? item.caption}
                        </span>
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default Timeline;
