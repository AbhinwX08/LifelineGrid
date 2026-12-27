'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { cn } from '../../lib/utils';

export interface OrbitCarouselItem {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  meta: string;
  icon: LucideIcon;
  isSelectedAction?: boolean;
}

export interface OrbitCarouselProps {
  items: ReadonlyArray<OrbitCarouselItem>;
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onPrimaryAction?: (item: OrbitCarouselItem, index: number) => void;
  primaryActionLabel?: string;
  primaryActionDoneLabel?: string;
  autoRotateMs?: number;
  ariaLabel?: string;
  className?: string;
}

type ScreenBucket = 'xs' | 'sm' | 'md' | 'lg';

function useResponsiveBucket(): ScreenBucket {
  const [bucket, setBucket] = useState<ScreenBucket>('lg');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => {
      const w = window.innerWidth;
      if (w < 460) setBucket('xs');
      else if (w < 640) setBucket('sm');
      else if (w < 1024) setBucket('md');
      else setBucket('lg');
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return bucket;
}

/**
 * Orbiting Carousel with Animated Icons — adapted from @olovajs for Lifeline Grid.
 * Preserves circular orbital layout, upright counter-rotation of icons, spring-animated
 * central active card, clickable orbit nodes, prev/next controls, scoped keyboard
 * navigation, pause-on-hover/focus auto-rotation, and reduced-motion support.
 */
export function OrbitCarousel({
  items,
  activeIndex,
  onChangeIndex,
  onPrimaryAction,
  primaryActionLabel = 'Use Account',
  primaryActionDoneLabel = 'Selected',
  autoRotateMs = 2000,
  ariaLabel = 'Orbiting demo accounts carousel',
  className,
}: OrbitCarouselProps) {
  const reducedMotion = useReducedMotion();
  const bucket = useResponsiveBucket();
  const [isPaused, setIsPaused] = useState(false);

  const total = items.length;
  const safeIndex = total > 0 ? ((activeIndex % total) + total) % total : 0;
  const activeItem = items[safeIndex] ?? items[0];

  const getGeometry = () => {
    const dense = total > 10;
    switch (bucket) {
      case 'xs':
        return {
          radius: dense ? 122 : 108,
          nodeSize: dense ? 28 : 40,
          iconSize: dense ? 13 : 18,
          cardWidth: 'w-[172px]',
          cardPad: 'p-2.5',
        };
      case 'sm':
        return {
          radius: dense ? 142 : 128,
          nodeSize: dense ? 31 : 46,
          iconSize: dense ? 14 : 20,
          cardWidth: 'w-[188px]',
          cardPad: 'p-3',
        };
      case 'md':
        return {
          radius: dense ? 168 : 152,
          nodeSize: dense ? 34 : 52,
          iconSize: dense ? 16 : 22,
          cardWidth: 'w-[208px]',
          cardPad: 'p-3.5',
        };
      default:
        return {
          radius: dense ? 204 : 184,
          nodeSize: dense ? 40 : 58,
          iconSize: dense ? 18 : 24,
          cardWidth: 'w-[228px]',
          cardPad: 'p-4',
        };
    }
  };

  const { radius, nodeSize, iconSize, cardWidth, cardPad } = getGeometry();
  const stageSize = radius * 2 + nodeSize + 18;

  const stepBy = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      onChangeIndex((safeIndex + delta + total) % total);
    },
    [onChangeIndex, safeIndex, total]
  );

  // Pause-aware auto-rotation (every ~2s by default).
  // Uses a ref-backed index so the interval never resets/duplicates across activeIndex updates.
  const activeIndexRef = useState(() => ({ value: safeIndex }))[0];
  activeIndexRef.value = safeIndex;

  useEffect(() => {
    if (isPaused || reducedMotion || total <= 1 || autoRotateMs <= 0) return;
    const timer = window.setInterval(() => {
      onChangeIndex((activeIndexRef.value + 1) % total);
    }, autoRotateMs);
    return () => window.clearInterval(timer);
  }, [activeIndexRef, autoRotateMs, isPaused, onChangeIndex, reducedMotion, total]);

  if (!activeItem || total === 0) return null;
  const ActiveIcon = activeItem.icon;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          stepBy(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          stepBy(1);
        }
      }}
      className={cn(
        'relative flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)]/70 bg-[var(--color-offwhite)]/65 px-2 py-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)] sm:px-4 sm:py-5',
        className
      )}
    >
      {/* Orbital Stage */}
      <div
        className="relative flex max-w-full items-center justify-center"
        style={{ width: stageSize, height: stageSize }}
      >
        {/* Subtle circular orbit track */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border border-dashed border-[var(--color-border)]"
          style={{ width: radius * 2, height: radius * 2 }}
        />

        {/* Central Active Card */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeItem.id}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -6 }}
            transition={
              reducedMotion
                ? { duration: 0.01 }
                : { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }
            }
            className={cn(
              'relative z-10 rounded-[var(--radius-lg)] border border-[var(--color-teal)]/50 bg-white text-center shadow-md',
              cardWidth,
              cardPad
            )}
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-teal)]/35 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] shadow-sm sm:h-12 sm:w-12">
              <ActiveIcon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </div>

            <span className="mt-2 inline-flex items-center rounded-full bg-[var(--color-teal-soft)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[var(--color-teal-ink)]">
              {activeItem.badge}
            </span>

            <h3 className="mt-1.5 line-clamp-2 text-xs font-bold leading-snug text-[var(--color-navy)] sm:text-sm">
              {activeItem.title}
            </h3>
            <p className="mt-0.5 truncate text-[11px] text-[var(--color-ink-muted)]">
              {activeItem.subtitle}
            </p>
            <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--color-teal-ink)]">
              {activeItem.meta}
            </p>

            <div className="mt-2.5 flex items-center justify-center gap-1.5">
              <button
                type="button"
                aria-label="Previous demo account"
                onClick={() => stepBy(-1)}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-navy)] transition-colors hover:border-[var(--color-navy)] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              {onPrimaryAction ? (
                <button
                  type="button"
                  onClick={() => onPrimaryAction(activeItem, safeIndex)}
                  className={cn(
                    'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]',
                    activeItem.isSelectedAction
                      ? 'bg-[var(--color-teal)] text-[#041422]'
                      : 'bg-[var(--color-navy)] text-white hover:bg-[var(--color-slate)]'
                  )}
                >
                  {activeItem.isSelectedAction ? (
                    <>
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>{primaryActionDoneLabel}</span>
                    </>
                  ) : (
                    <span>{primaryActionLabel}</span>
                  )}
                </button>
              ) : null}

              <button
                type="button"
                aria-label="Next demo account"
                onClick={() => stepBy(1)}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-navy)] transition-colors hover:border-[var(--color-navy)] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Orbiting Icon Nodes with Counter-Rotation */}
        {items.map((item, idx) => {
          const angle = (idx - safeIndex) * (360 / total);
          const isActive = idx === safeIndex;
          const Icon = item.icon;

          return (
            <motion.div
              key={item.id}
              animate={{
                transform: `rotate(${angle}deg) translateY(-${radius}px)`,
              }}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 320, damping: 30, mass: 0.75 }
              }
              style={{
                width: nodeSize,
                height: nodeSize,
                position: 'absolute',
                top: `calc(50% - ${nodeSize / 2}px)`,
                left: `calc(50% - ${nodeSize / 2}px)`,
                zIndex: isActive ? 20 : 12,
              }}
            >
              {/* Counter-rotate so every icon stays upright */}
              <motion.div
                animate={{ rotate: -angle }}
                transition={
                  reducedMotion
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 320, damping: 30, mass: 0.75 }
                }
                className="h-full w-full"
              >
                <button
                  type="button"
                  aria-label={`Select ${item.title} (${item.badge})`}
                  aria-pressed={isActive}
                  title={`${item.title} · ${item.subtitle}`}
                  onClick={() => onChangeIndex(idx)}
                  className={cn(
                    'flex h-full w-full cursor-pointer items-center justify-center rounded-full border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]',
                    isActive
                      ? 'scale-110 border-2 border-[var(--color-teal)] bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] shadow-md ring-4 ring-[var(--color-teal)]/15'
                      : 'border-[var(--color-border)] bg-white text-[var(--color-navy)] shadow-sm hover:scale-110 hover:border-[var(--color-teal)]/70 hover:text-[var(--color-teal-ink)]'
                  )}
                >
                  <Icon
                    style={{ width: iconSize, height: iconSize }}
                    aria-hidden="true"
                  />
                </button>
              </motion.div>
            </motion.div>
          );
        })}
      </div>

      {/* Progress Dots */}
      <div
        className="mt-3 flex flex-wrap items-center justify-center gap-1.5"
        role="tablist"
        aria-label="Account slide indicators"
      >
        {items.map((item, idx) => {
          const isActive = idx === safeIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`View ${item.title}`}
              onClick={() => onChangeIndex(idx)}
              className={cn(
                'h-2 cursor-pointer rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]',
                isActive
                  ? 'w-5 bg-[var(--color-teal)]'
                  : 'w-2 bg-[var(--color-border)] hover:bg-[var(--color-navy)]/50'
              )}
            />
          );
        })}
      </div>

      <p className="mt-2 text-center text-[11px] font-medium text-[var(--color-ink-muted)]">
        Account <strong className="text-[var(--color-navy)]">{safeIndex + 1}</strong> of{' '}
        <strong className="text-[var(--color-navy)]">{total}</strong> · Click any orbiting icon,
        use arrows, or press ← / →
      </p>
    </div>
  );
}
