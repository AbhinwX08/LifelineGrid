'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ProcessTimelineStage {
  id: string;
  step?: string;
  title: string;
  description?: string;
  icon?: LucideIcon;
  accentColor: string;
  toneClassName?: string;
  branchTag?: string;
}

export interface ProcessTimelineProps {
  stages: readonly ProcessTimelineStage[];
  activeId?: string;
  onSelect?: (id: string) => void;
  /** Visual layout: compact icon-node journey rail or wider card-based state track. */
  variant?: 'nodes' | 'states';
  ariaLabel: string;
  className?: string;
}

/**
 * Interactive workflow timeline adapted for the web from 21st.dev's `mg-hire-process`
 * ("Hiring Process Timeline") reference.
 *
 * NOTE: The upstream snippet supplied only Remotion's `defFor` schema/metadata wrapper
 * and Composition demo (without the underlying Remotion scene source), so this is a
 * faithful native React + Framer Motion adaptation tailored to Lifeline Grid's dark
 * healthcare design system — zero Remotion or extra dependencies required.
 */
export function ProcessTimeline({
  stages,
  activeId,
  onSelect,
  variant = 'nodes',
  ariaLabel,
  className,
}: ProcessTimelineProps) {
  const reducedMotion = useReducedMotion();
  const activeIndex = Math.max(
    0,
    stages.findIndex((s) => s.id === activeId)
  );
  const progressPct =
    stages.length > 1 ? (activeIndex / (stages.length - 1)) * 100 : 0;

  if (variant === 'states') {
    return (
      <div className={cn('relative w-full', className)}>
        {/* Connected horizontal routing track on lg+ */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative mx-auto mb-3 hidden h-4 items-center px-8 lg:flex"
        >
          <div className="relative h-[2px] w-full rounded-full bg-[#263b52]">
            <motion.div
              initial={reducedMotion ? false : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 'some' }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.75, ease: [0.22, 1, 0.36, 1] }
              }
              className="h-full w-full origin-left rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #64ddb0 0%, #35d6c3 28%, #ffb547 55%, #71869c 76%, #ff6b7d 100%)',
              }}
            />
            {stages.map((st, idx) => {
              const leftPct =
                stages.length > 1 ? (idx / (stages.length - 1)) * 100 : 50;
              return (
                <span
                  key={st.id}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0b1525]"
                  style={{
                    left: `${leftPct}%`,
                    width: 11,
                    height: 11,
                    backgroundColor: st.accentColor,
                    boxShadow: `0 0 10px ${st.accentColor}99`,
                  }}
                />
              );
            })}
          </div>
        </div>

        <ol
          aria-label={ariaLabel}
          className="grid list-none gap-2.5 p-0 sm:grid-cols-2 lg:grid-cols-5"
        >
          {stages.map((st, idx) => {
            const isSelected = activeId === st.id;
            return (
              <motion.li
                key={st.id}
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : {
                        duration: 0.42,
                        delay: idx * 0.07,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                className="relative"
              >
                <div
                  role={onSelect ? 'button' : undefined}
                  tabIndex={onSelect ? 0 : undefined}
                  aria-pressed={onSelect ? isSelected : undefined}
                  onClick={() => onSelect?.(st.id)}
                  onKeyDown={(e) => {
                    if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelect(st.id);
                    }
                  }}
                  className={cn(
                    'flex h-full flex-col rounded-xl border p-3 transition-[border-color,background-color,box-shadow] duration-200',
                    onSelect && 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#35d6c3]',
                    isSelected && 'shadow-[0_0_20px_-8px_rgba(53,214,195,0.45)] -translate-y-0.5',
                    st.toneClassName
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: st.accentColor }}
                      />
                      {st.title}
                    </span>
                    <span className="font-mono text-[9px] font-semibold opacity-65">
                      0{idx + 1}
                    </span>
                  </div>
                  {st.description ? (
                    <p className="mt-1.5 text-[11px] leading-snug text-[#eef7fc]/90">
                      {st.description}
                    </p>
                  ) : null}
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
    );
  }

  const activeStage = stages[activeIndex];

  return (
    <div className={cn('relative w-full', className)}>
      {/* Connected horizontal timeline track behind nodes on sm+ */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[28px] right-[8.33%] left-[8.33%] hidden h-[2px] rounded-full bg-[#263b52] sm:block"
        >
          <motion.div
            initial={false}
            animate={{ width: `${progressPct}%` }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 280, damping: 32 }
            }
            className="h-full rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #35d6c3 0%, #568cff 50%, #a78bfa 100%)',
              boxShadow: '0 0 10px rgba(53,214,195,0.45)',
            }}
          />
        </div>

        <ol
          aria-label={ariaLabel}
          className="relative z-10 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-6"
        >
          {stages.map((st, idx) => {
            const Icon = st.icon;
            const isActive = st.id === activeId;
            const isReached = idx <= activeIndex;

            return (
              <motion.li
                key={st.id}
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : {
                        duration: 0.36,
                        delay: idx * 0.055,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
              >
                <motion.button
                  type="button"
                  onClick={() => onSelect?.(st.id)}
                  aria-pressed={isActive}
                  whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                  className={cn(
                    'flex h-full w-full cursor-pointer flex-col items-center rounded-xl border px-1.5 py-2.5 text-center transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#35d6c3]',
                    isActive
                      ? 'border-[#35d6c3]/75 bg-[#0c2e44] shadow-[0_0_20px_-8px_rgba(53,214,195,0.65)]'
                      : isReached
                        ? 'border-[#263b52]/80 bg-[#081a2c]/70 hover:border-[#35d6c3]/45'
                        : 'border-transparent hover:border-[#263b52] hover:bg-[#081a2c]/55'
                  )}
                >
                  <span
                    className={cn(
                      'relative flex h-10 w-10 items-center justify-center rounded-full border-2 bg-[#081524] transition-transform duration-200',
                      isActive && 'scale-105',
                      st.toneClassName
                    )}
                    style={
                      isActive
                        ? { boxShadow: `0 0 14px -4px ${st.accentColor}` }
                        : undefined
                    }
                  >
                    {Icon ? <Icon className="h-4.5 w-4.5" aria-hidden="true" /> : null}
                  </span>
                  <span
                    className={cn(
                      'mt-2 text-[10px] leading-tight font-bold',
                      isActive ? 'text-[#f3f7fc]' : 'text-[#bdccda]'
                    )}
                  >
                    {st.step ? `${st.step}. ` : ''}
                    {st.title}
                  </span>
                </motion.button>
              </motion.li>
            );
          })}
        </ol>
      </div>

      {/* Animated stage detail panel */}
      {activeStage?.description ? (
        <div
          aria-live="polite"
          className="mt-3 overflow-hidden rounded-xl border border-[#263b52] bg-[#081726]/95 px-3.5 py-2.5 text-xs text-[#bdccda]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={activeStage.id}
              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
              className="m-0"
            >
              <strong style={{ color: activeStage.accentColor }}>
                Stage {activeStage.step ?? activeIndex + 1}:
              </strong>{' '}
              {activeStage.description}
            </motion.p>
          </AnimatePresence>
        </div>
      ) : null}
    </div>
  );
}
