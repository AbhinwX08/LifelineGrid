'use client';

import { ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/utils';

export type EntityStatusTone = 'healthy' | 'info' | 'warning' | 'critical' | 'neutral';

export interface EntityInfoCardProps {
  /** Primary entity label (e.g. "Registered Hospitals") */
  label: string;
  /** Prominent real numeric or ratio value */
  value: string | number;
  /** Supporting real context string */
  subtitle?: string;
  /** Icon rendered inside the elevated icon frame */
  icon: React.ReactNode;
  /** Controlled status tone for dot & icon accent */
  statusTone?: EntityStatusTone;
  /** Optional readable status label shown as tooltip / sr text */
  statusLabel?: string;
  /** Optional verification indicator badge */
  verified?: boolean;
  /** Optional concise classification tags */
  tags?: string[];
  /** Custom icon frame classes matching existing dashboard accents */
  iconContainerClassName?: string;
  /** Optional click handler to drill down into the existing Admin section */
  onClick?: () => void;
  className?: string;
}

const STATUS_DOT_CLASSES: Record<EntityStatusTone, string> = {
  healthy: 'bg-[#00c99a] shadow-[0_0_10px_rgba(0,201,154,0.65)]',
  info: 'bg-[#27e8f2] shadow-[0_0_10px_rgba(39,232,242,0.6)]',
  warning: 'bg-[#ffb547] shadow-[0_0_10px_rgba(255,181,71,0.55)]',
  critical: 'bg-[#ff4d61] shadow-[0_0_10px_rgba(255,77,97,0.65)]',
  neutral: 'bg-[#6f92a6]',
};

/**
 * Reusable entity & database summary card adapted from the 21st.dev Info Card (@ravikatiyar162).
 * Removes all hardcoded profile/avatar demo content and adapts depth, status, and verification
 * indicators to the dark Lifeline Grid Admin design system.
 */
export function EntityInfoCard({
  label,
  value,
  subtitle,
  icon,
  statusTone = 'neutral',
  statusLabel,
  verified = false,
  tags,
  iconContainerClassName,
  onClick,
  className,
}: EntityInfoCardProps) {
  const isInteractive = typeof onClick === 'function';
  const Wrapper = isInteractive ? 'button' : 'article';
  const visibleTags = (tags ?? []).filter((t) => t.trim().length > 0);

  return (
    <Wrapper
      type={isInteractive ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'group relative flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl',
        'border border-[#17445b]/90 bg-[linear-gradient(155deg,rgba(10,38,59,0.96)_0%,rgba(5,22,36,0.98)_100%)] p-3.5 text-left',
        'shadow-[0_12px_26px_-16px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]',
        'transition-[transform,border-color,box-shadow] duration-200',
        isInteractive &&
          'cursor-pointer hover:-translate-y-0.5 hover:border-[#27e8f2]/55 hover:shadow-[0_18px_34px_-18px_rgba(0,0,0,0.9),0_0_20px_-14px_rgba(39,232,242,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70',
        className
      )}
    >
      {/* Top-right status dot & optional verification mark */}
      <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5">
        {verified ? (
          <span
            title="Verified"
            className="flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[#00c99a]/40 bg-[#00c99a]/15 text-[#7ef2d4]"
          >
            <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
        ) : null}
        <span
          title={statusLabel}
          aria-hidden="true"
          className={cn('h-2 w-2 rounded-full ring-2 ring-[#051828]', STATUS_DOT_CLASSES[statusTone])}
        />
        {statusLabel ? <span className="sr-only">{statusLabel}</span> : null}
      </div>

      {/* Main row: elevated icon + entity label & value */}
      <div className={cn('flex min-w-0 items-center gap-3', verified ? 'pr-11' : 'pr-5')}>
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
            'shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_10px_-4px_rgba(0,0,0,0.7)]',
            'transition-transform duration-200 group-hover:scale-105',
            iconContainerClassName ?? 'border-[#254b63] bg-[#0b2538] text-[#27e8f2]'
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-semibold text-[#a9c2d0]">{label}</p>
          <p className="mt-0.5 font-mono text-xl leading-none font-extrabold text-[#eaf7fc] tabular-nums">
            {value}
          </p>
        </div>
      </div>

      {/* Footer context & optional tags */}
      {(subtitle || visibleTags.length > 0) ? (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#17445b]/55 pt-2">
          {subtitle ? (
            <p className="min-w-0 truncate text-[10px] text-[#96b3c4]">{subtitle}</p>
          ) : null}
          {visibleTags.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {visibleTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#1d516b] bg-[#072033] px-2 py-0.5 font-mono text-[9px] font-semibold text-[#9cf4fa]"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Wrapper>
  );
}

export default EntityInfoCard;
