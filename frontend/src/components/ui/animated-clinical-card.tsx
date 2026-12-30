import * as React from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { cn } from '../../lib/utils';

export type ClinicalCardVariant = 'neutral' | 'blue' | 'amber' | 'green' | 'red';

export interface ClinicalCardBadge {
  label: string;
  tone?: ClinicalCardVariant;
  icon?: React.ReactNode;
}

export interface ClinicalCardMetadataItem {
  key?: string;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}

export interface ClinicalCardProps {
  /** Primary clinical record, packet, or section title */
  title: string;
  /** Optional supporting context (e.g. patient name or facility) */
  subtitle?: string;
  /** Optional mission, packet, or reference identifier */
  identifier?: string;
  /** Optional emphasized clinical value or metric */
  primaryValue?: React.ReactNode;
  /** Optional clearly labeled metadata pairs */
  metadata?: ClinicalCardMetadataItem[];
  /** Optional workflow or record status badge (text + semantic tone) */
  status?: ClinicalCardBadge;
  /** Optional clinical or operational category label */
  category?: string;
  /** Optional priority or severity badge (text + semantic tone) */
  priority?: ClinicalCardBadge;
  /** Optional contextual pill labels */
  tags?: string[];
  /** Optional formatted date or timestamp label */
  dateLabel?: string;
  /** Optional leading icon element */
  icon?: React.ReactNode;
  /** Optional parent-supplied action controls placed inside the footer */
  actions?: React.ReactNode;
  /** Optional extra footer content */
  footer?: React.ReactNode;
  /** Controlled top-border and accent variant */
  variant?: ClinicalCardVariant;
  /** Visual selection highlight for parent-managed list/queue views */
  selected?: boolean;
  /** Disables subtle hover tilt even on pointer devices */
  disableTilt?: boolean;
  /** Optional accessible name override when the card is interactive */
  ariaLabel?: string;
  /** Optional styling extension */
  className?: string;
  /** Optional click callback; omitting keeps the card strictly informational */
  onClick?: () => void;
}

const VARIANT_TOP_BORDER: Record<ClinicalCardVariant, string> = {
  neutral: 'border-t-[#3d6075]',
  blue: 'border-t-[#27e8f2]',
  amber: 'border-t-[#ffb547]',
  green: 'border-t-[#00c99a]',
  red: 'border-t-[#ff4d61]',
};

const VARIANT_ICON_CONTAINER: Record<ClinicalCardVariant, string> = {
  neutral: 'border-[#254b63] bg-[#0b2538] text-[#9db9c9]',
  blue: 'border-[#27e8f2]/35 bg-[#09283c] text-[#27e8f2]',
  amber: 'border-[#ffb547]/40 bg-[#2a2112] text-[#ffd38f]',
  green: 'border-[#00c99a]/40 bg-[#062a26] text-[#7ef2d4]',
  red: 'border-[#ff4d61]/45 bg-[#2c121b] text-[#ff9aa6]',
};

const BADGE_STYLES: Record<ClinicalCardVariant, string> = {
  neutral: 'border-[#41657a]/75 bg-[#0d2b40]/85 text-[#c6dce8]',
  blue: 'border-[#27e8f2]/40 bg-[#27e8f2]/12 text-[#9cf4fa]',
  amber: 'border-[#ffb547]/45 bg-[#ffb547]/14 text-[#ffd38f]',
  green: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  red: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
};

function renderBadge(badge: ClinicalCardBadge, key: string) {
  const tone = badge.tone ?? 'neutral';
  return (
    <span
      key={key}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight tracking-wide',
        BADGE_STYLES[tone]
      )}
    >
      {badge.icon ? <span className="shrink-0" aria-hidden="true">{badge.icon}</span> : null}
      <span className="min-w-0 [overflow-wrap:anywhere]">{badge.label}</span>
    </span>
  );
}

function isNestedInteractiveTarget(
  target: EventTarget | null,
  currentTarget: HTMLElement
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const interactive = target.closest(
    'button, a, input, select, textarea, [role="button"], [role="link"]'
  );
  return Boolean(interactive && interactive !== currentTarget);
}

function useCanHoverFinePointer(): boolean {
  const [canHover, setCanHover] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return canHover;
}

/**
 * Reusable clinical information card adapted from the 21st.dev Animated Card.
 * Preserves a restrained, reduced-motion-safe tilt effect on hover-capable
 * desktop pointers while remaining flat, crisp, and accessible on touch devices.
 */
export const AnimatedClinicalCard = React.forwardRef<HTMLElement, ClinicalCardProps>(
  function AnimatedClinicalCard(
    {
      title,
      subtitle,
      identifier,
      primaryValue,
      metadata,
      status,
      category,
      priority,
      tags,
      dateLabel,
      icon,
      actions,
      footer,
      variant = 'neutral',
      selected = false,
      disableTilt = false,
      ariaLabel,
      className,
      onClick,
    },
    forwardedRef
  ) {
    const prefersReducedMotion = useReducedMotion();
    const canHoverFine = useCanHoverFinePointer();
    const tiltEnabled = !disableTilt && !prefersReducedMotion && canHoverFine;

    const internalRef = React.useRef<HTMLElement | null>(null);
    const setRefs = React.useCallback(
      (node: HTMLElement | null) => {
        internalRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef]
    );

    const pointerX = useMotionValue(0);
    const pointerY = useMotionValue(0);

    // Restrained tilt range (±3.5deg) keeps clinical text crisp and readable.
    const rotateX = useTransform(pointerY, [-160, 160], [3.5, -3.5]);
    const rotateY = useTransform(pointerX, [-160, 160], [-3.5, 3.5]);

    const springConfig = { stiffness: 320, damping: 28, mass: 0.6 };
    const springRotateX = useSpring(rotateX, springConfig);
    const springRotateY = useSpring(rotateY, springConfig);

    const handleMouseMove = (event: React.MouseEvent<HTMLElement>) => {
      if (!tiltEnabled || !internalRef.current) return;
      const rect = internalRef.current.getBoundingClientRect();
      pointerX.set(event.clientX - rect.left - rect.width / 2);
      pointerY.set(event.clientY - rect.top - rect.height / 2);
    };

    const handleMouseLeave = () => {
      pointerX.set(0);
      pointerY.set(0);
    };

    const isInteractive = typeof onClick === 'function';

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
      if (!isInteractive || isNestedInteractiveTarget(event.target, event.currentTarget)) {
        return;
      }
      onClick();
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
      if (!isInteractive || isNestedInteractiveTarget(event.target, event.currentTarget)) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onClick();
      }
    };

    const visibleMetadata = (metadata ?? []).filter(
      (item) => item.label.trim().length > 0 && item.value !== null && item.value !== undefined && item.value !== ''
    );
    const visibleTags = (tags ?? []).filter((tag) => tag.trim().length > 0);
    const hasBadges = Boolean(status?.label || priority?.label);
    const hasFooter = Boolean(dateLabel || actions || footer);
    const hasPrimaryLine = Boolean(primaryValue !== null && primaryValue !== undefined && primaryValue !== '');

    const computedAriaLabel =
      ariaLabel ??
      [
        title,
        identifier ? `ID ${identifier}` : null,
        status?.label ? `Status ${status.label}` : null,
        priority?.label ? `Priority ${priority.label}` : null,
      ]
        .filter(Boolean)
        .join(', ');

    return (
      <motion.article
        ref={setRefs}
        onClick={isInteractive ? handleClick : undefined}
        onKeyDown={isInteractive ? handleKeyDown : undefined}
        onMouseMove={tiltEnabled ? handleMouseMove : undefined}
        onMouseLeave={tiltEnabled ? handleMouseLeave : undefined}
        role={isInteractive ? 'button' : undefined}
        tabIndex={isInteractive ? 0 : undefined}
        aria-label={isInteractive ? computedAriaLabel : undefined}
        aria-pressed={isInteractive && selected ? true : undefined}
        style={
          tiltEnabled
            ? {
                rotateX: springRotateX,
                rotateY: springRotateY,
                transformPerspective: 900,
              }
            : undefined
        }
        className={cn(
          'relative flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[#17445b] border-t-[3px]',
          'bg-[linear-gradient(160deg,rgba(9,35,55,0.94)_0%,rgba(6,26,43,0.96)_100%)] p-4 sm:p-5',
          'text-[#eaf7fc] shadow-[0_12px_28px_-18px_rgba(0,0,0,0.78)]',
          'transition-[border-color,box-shadow,background-color] duration-200',
          VARIANT_TOP_BORDER[variant],
          selected && 'border-[#27e8f2]/70 ring-1 ring-[#27e8f2]/35 shadow-[0_0_24px_-12px_rgba(39,232,242,0.45)]',
          isInteractive &&
            'cursor-pointer hover:border-[#27e8f2]/55 hover:shadow-[0_16px_34px_-18px_rgba(0,0,0,0.85)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#041522]',
          className
        )}
      >
        <div className="flex min-w-0 flex-col gap-3.5">
          {/* Header: icon + identifier/category + badges */}
          {(icon || identifier || category || hasBadges) ? (
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {icon ? (
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
                      VARIANT_ICON_CONTAINER[variant]
                    )}
                    aria-hidden="true"
                  >
                    {icon}
                  </span>
                ) : null}
                {(identifier || category) ? (
                  <div className="min-w-0">
                    {identifier ? (
                      <div className="font-mono text-[11px] font-bold tracking-wide text-[#27e8f2] [overflow-wrap:anywhere]">
                        {identifier}
                      </div>
                    ) : null}
                    {category ? (
                      <div className="mt-0.5 text-[11px] font-medium leading-snug text-[#9db9c9] [overflow-wrap:anywhere]">
                        {category}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {hasBadges ? (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {priority?.label ? renderBadge(priority, 'priority') : null}
                  {status?.label ? renderBadge(status, 'status') : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Title, Subtitle & Optional Primary Value */}
          <div className="min-w-0 space-y-1">
            <h3 className="font-display text-[15px] font-bold leading-snug text-[#eaf7fc] [overflow-wrap:anywhere]">
              {title}
            </h3>
            {subtitle ? (
              <p className="text-xs leading-relaxed text-[#a9c2d0] [overflow-wrap:anywhere]">
                {subtitle}
              </p>
            ) : null}
            {hasPrimaryLine ? (
              <div className="pt-1 text-lg font-bold tracking-tight text-[#eaf7fc] [overflow-wrap:anywhere]">
                {primaryValue}
              </div>
            ) : null}
          </div>

          {/* Metadata Key/Value Grid */}
          {visibleMetadata.length > 0 ? (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-2 border-t border-[#17445b]/60 pt-3 sm:grid-cols-2">
              {visibleMetadata.map((item, idx) => (
                <div key={item.key ?? `${item.label}-${idx}`} className="min-w-0">
                  <dt className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#8eb0c3]">
                    {item.label}
                  </dt>
                  <dd
                    className={cn(
                      'mt-0.5 text-xs font-medium leading-snug text-[#d6e8f2] [overflow-wrap:anywhere]',
                      item.mono && 'font-mono text-[11px]'
                    )}
                  >
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {/* Contextual Tags */}
          {visibleTags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {visibleTags.map((tag, idx) => (
                <span
                  key={`${tag}-${idx}`}
                  className="inline-flex max-w-full items-center rounded-md border border-[#1d4c66] bg-[#071f31] px-2 py-0.5 text-[11px] font-medium text-[#b4cddb] [overflow-wrap:anywhere]"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}

          {/* Footer: Date Label, Extra Footer Node, Actions */}
          {hasFooter ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/60 pt-3">
              <div className="min-w-0 flex-1 space-y-1">
                {dateLabel ? (
                  <p className="font-mono text-[10px] text-[#8eb0c3] [overflow-wrap:anywhere]">
                    {dateLabel}
                  </p>
                ) : null}
                {footer ? <div className="min-w-0 text-xs text-[#a9c2d0]">{footer}</div> : null}
              </div>
              {actions ? (
                <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
              ) : null}
            </div>
          ) : null}
        </div>
      </motion.article>
    );
  }
);
