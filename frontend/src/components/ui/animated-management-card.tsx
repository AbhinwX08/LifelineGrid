import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../lib/utils';

export type ManagementCardVariant =
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'coral'
  | 'slate';

export interface ManagementCardMetaItem {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}

export interface AnimatedManagementCardProps {
  /** Primary entity or person name */
  title: string;
  /** Secondary identifying line (email, facility code, specialty, etc.) */
  subtitle?: string;
  /** Leading icon or neutral initials element */
  leading: React.ReactNode;
  /** Prominent status badge label */
  statusLabel?: string;
  /** Compact category / type eyebrow */
  category?: string;
  /** Real structured key/value metadata pairs */
  metadata?: ReadonlyArray<ManagementCardMetaItem>;
  /** Real role, scope, or attribute pill tags */
  tags?: ReadonlyArray<string>;
  /** Optional secondary footer label (e.g., organization or reference) */
  footerText?: string;
  /** Optional expandable real details (progressive disclosure) */
  details?: React.ReactNode;
  /** Optional existing authorized action controls */
  actions?: React.ReactNode;
  /** Meaningful colored top-border variant matching category or real status */
  variant?: ManagementCardVariant;
  /** Disables pointer-based 3D tilt (auto-disabled on touch / reduced motion) */
  disableTilt?: boolean;
  /** Optional card click callback */
  onClick?: () => void;
  className?: string;
}

const TOP_BORDER_CLASSES: Record<ManagementCardVariant, string> = {
  cyan: 'border-t-[#27e8f2]',
  emerald: 'border-t-[#00c99a]',
  amber: 'border-t-[#ffb547]',
  violet: 'border-t-[#8b5cf6]',
  coral: 'border-t-[#ff4d61]',
  slate: 'border-t-[#4e738a]',
};

const ICON_SURFACE_CLASSES: Record<ManagementCardVariant, string> = {
  cyan: 'border-[#27e8f2]/35 bg-[#082c3f] text-[#27e8f2]',
  emerald: 'border-[#00c99a]/40 bg-[#062d28] text-[#7ef2d4]',
  amber: 'border-[#ffb547]/40 bg-[#2a2112] text-[#ffd38f]',
  violet: 'border-[#8b5cf6]/40 bg-[#1e1840] text-[#c4b5fd]',
  coral: 'border-[#ff4d61]/45 bg-[#2c121b] text-[#ff9aa6]',
  slate: 'border-[#3a5d73] bg-[#0d2638] text-[#b8d0de]',
};

const STATUS_BADGE_CLASSES: Record<ManagementCardVariant, string> = {
  cyan: 'border-[#27e8f2]/40 bg-[#27e8f2]/12 text-[#9cf4fa]',
  emerald: 'border-[#00c99a]/40 bg-[#00c99a]/15 text-[#7ef2d4]',
  amber: 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]',
  violet: 'border-[#8b5cf6]/45 bg-[#8b5cf6]/18 text-[#ddd6fe]',
  coral: 'border-[#ff4d61]/50 bg-[#ff4d61]/16 text-[#fecdd3]',
  slate: 'border-[#41657a]/75 bg-[#0d2b40]/85 text-[#c6dce8]',
};

const GLOW_SHADOW_CLASSES: Record<ManagementCardVariant, string> = {
  cyan: 'hover:shadow-[0_18px_38px_-16px_rgba(39,232,242,0.34)]',
  emerald: 'hover:shadow-[0_18px_38px_-16px_rgba(0,201,154,0.34)]',
  amber: 'hover:shadow-[0_18px_38px_-16px_rgba(255,181,71,0.3)]',
  violet: 'hover:shadow-[0_18px_38px_-16px_rgba(139,92,246,0.34)]',
  coral: 'hover:shadow-[0_18px_38px_-16px_rgba(255,77,97,0.34)]',
  slate: 'hover:shadow-[0_18px_38px_-16px_rgba(0,0,0,0.65)]',
};

const SPRING_CONFIG = { stiffness: 180, damping: 36, mass: 1 };
const MAX_TILT_DEG = 0.65;

function useSupportsHoverTilt(): boolean {
  const [canHover, setCanHover] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanHover(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return canHover;
}

/**
 * Reusable 3D-tilting healthcare management record card adapted from
 * @kavikatiyar's Animated Card (21st.dev):
 * - Colored top border (`border-t-4`) mapped strictly to real category or status
 * - Spring-based pointer-tracking 3D tilt driven solely via Framer Motion values
 *   (zero React re-renders per mouse move)
 * - Auto-disables tilt on touch devices and when `prefers-reduced-motion: reduce`
 */
export const AnimatedManagementCard = memo(function AnimatedManagementCard({
  title,
  subtitle,
  leading,
  statusLabel,
  category,
  metadata,
  tags,
  footerText,
  details,
  actions,
  variant = 'cyan',
  disableTilt = false,
  onClick,
  className,
}: AnimatedManagementCardProps) {
  const reduceMotion = useReducedMotion();
  const canHover = useSupportsHoverTilt();
  const tiltEnabled = !disableTilt && !reduceMotion && canHover;

  const [expanded, setExpanded] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useTransform(mouseY, [-1, 1], [MAX_TILT_DEG, -MAX_TILT_DEG]);
  const rotateY = useTransform(mouseX, [-1, 1], [-MAX_TILT_DEG, MAX_TILT_DEG]);
  const springRotateX = useSpring(rotateX, SPRING_CONFIG);
  const springRotateY = useSpring(rotateY, SPRING_CONFIG);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!tiltEnabled || !cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(-1, Math.min(1, (e.clientX - rect.left - rect.width / 2) / (rect.width / 2)));
      const ny = Math.max(-1, Math.min(1, (e.clientY - rect.top - rect.height / 2) / (rect.height / 2)));
      mouseX.set(nx);
      mouseY.set(ny);
    },
    [tiltEnabled, mouseX, mouseY]
  );

  const handleMouseLeave = useCallback(() => {
    if (!tiltEnabled) return;
    mouseX.set(0);
    mouseY.set(0);
  }, [tiltEnabled, mouseX, mouseY]);

  const interactiveProps = onClick
    ? {
        role: 'button' as const,
        tabIndex: 0,
        onClick,
        onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        },
      }
    : {};

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        tiltEnabled
          ? {
              rotateX: springRotateX,
              rotateY: springRotateY,
              transformPerspective: 1200,
            }
          : undefined
      }
      {...interactiveProps}
      aria-label={onClick ? `${title}${statusLabel ? `, ${statusLabel}` : ''}` : undefined}
      className={cn(
        'relative flex w-full min-w-0 flex-col self-start overflow-hidden rounded-2xl border border-[#17445b] border-t-4 bg-[linear-gradient(160deg,rgba(10,36,56,0.95)_0%,rgba(5,22,36,0.98)_100%)] p-4 text-[#eaf7fc] shadow-[0_10px_26px_-18px_rgba(0,0,0,0.85)] transition-[border-color,box-shadow] duration-200 hover:border-[#27e8f2]/45',
        TOP_BORDER_CLASSES[variant],
        GLOW_SHADOW_CLASSES[variant],
        tiltEnabled && 'transform-gpu will-change-transform',
        onClick &&
          'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]',
        className
      )}
    >
      <div className="flex flex-col gap-3">
        {/* Header: Icon/Initials + Title/Subtitle + Status */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                ICON_SURFACE_CLASSES[variant]
              )}
              aria-hidden="true"
            >
              {leading}
            </span>
            <div className="min-w-0">
              {category ? (
                <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#8eb0c3]">
                  {category}
                </p>
              ) : null}
              <h3 className="truncate font-display text-sm font-bold text-[#eaf7fc]">
                {title}
              </h3>
              {subtitle ? (
                <p className="truncate text-[11px] text-[#9ebcd0]">{subtitle}</p>
              ) : null}
            </div>
          </div>

          {statusLabel ? (
            <span
              className={cn(
                'shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold',
                STATUS_BADGE_CLASSES[variant]
              )}
            >
              {statusLabel}
            </span>
          ) : null}
        </div>

        {/* Metadata Pairs */}
        {metadata && metadata.length > 0 ? (
          <dl className="grid grid-cols-2 gap-2 rounded-xl border border-[#17445b]/65 bg-[#041522]/70 p-2.5 text-[11px]">
            {metadata.map((item) => (
              <div key={item.label} className="min-w-0">
                <dt className="truncate font-mono text-[9px] font-semibold uppercase tracking-wide text-[#83a4b7]">
                  {item.label}
                </dt>
                <dd
                  className={cn(
                    'mt-0.5 truncate font-semibold text-[#d9edf7]',
                    item.mono && 'font-mono text-[10.5px]'
                  )}
                >
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {/* Tags */}
        {tags && tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag, idx) => (
              <span
                key={`${tag}-${idx}`}
                className="rounded-full border border-[#1d4a63] bg-[#072033] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#b9d7e6]"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}

        {/* Expandable Details (Progressive Disclosure) */}
        {details && expanded ? (
          <div className="rounded-xl border border-[#17445b]/70 bg-[#041422]/85 p-2.5 text-[11px] text-[#b9d7e6]">
            {details}
          </div>
        ) : null}
      </div>

      {/* Footer */}
      {(footerText || details || actions) ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/60 pt-2.5">
          <span className="min-w-0 truncate font-mono text-[10px] text-[#8eb0c3]">
            {footerText ?? ''}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            {details ? (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((v) => !v);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2 py-1 text-[10px] font-semibold text-[#9cf4fa] transition-colors hover:border-[#27e8f2]/55"
              >
                <span>{expanded ? 'Less' : 'Details'}</span>
                {expanded ? (
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            ) : null}
            {actions}
          </div>
        </div>
      ) : null}
    </motion.div>
  );
});

export function AnimatedManagementCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-3 rounded-2xl border border-[#17445b] border-t-4 border-t-[#254b63] bg-[#061b2c]/90 p-4"
    >
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-[#0d2b40]" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-2/3 rounded bg-[#0d2b40]" />
          <div className="h-2.5 w-1/2 rounded bg-[#0b2335]" />
        </div>
      </div>
      <div className="h-14 rounded-xl bg-[#041522]/80" />
      <div className="flex gap-1.5">
        <div className="h-5 w-16 rounded-full bg-[#0d2b40]" />
        <div className="h-5 w-20 rounded-full bg-[#0d2b40]" />
      </div>
    </div>
  );
}
