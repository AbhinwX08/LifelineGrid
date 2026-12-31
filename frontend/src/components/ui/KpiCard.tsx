import type { LucideIcon } from 'lucide-react';

export type KpiTone = 'default' | 'success' | 'warning' | 'critical' | 'info';

interface KpiCardProps {
  label: string;
  value: number | string;
  subtext?: string;
  tone?: KpiTone;
  icon?: LucideIcon;
  onClick?: () => void;
}

const ACCENT_BORDER: Record<KpiTone, string> = {
  default: 'border-l-[var(--color-navy)]',
  success: 'border-l-[var(--color-teal)]',
  warning: 'border-l-[var(--color-amber)]',
  critical: 'border-l-[var(--color-coral)]',
  info: 'border-l-[var(--color-info)]',
};

const ICON_COLOR: Record<KpiTone, string> = {
  default: 'text-[var(--color-ink-muted)]',
  success: 'text-[var(--color-teal-ink)]',
  warning: 'text-[var(--color-amber-ink)]',
  critical: 'text-[var(--color-coral-ink)]',
  info: 'text-[var(--color-info-ink)]',
};

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'default',
  icon: Icon,
  onClick,
}: KpiCardProps) {
  const classes = `group flex h-full w-full flex-col justify-between rounded-[var(--radius-md)] border border-l-[3px] border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 text-left shadow-[var(--shadow-xs)] transition-[border-color,box-shadow,background-color] duration-150 ${ACCENT_BORDER[tone]} ${
    onClick ? 'cursor-pointer hover:border-[var(--color-border-strong)] hover:shadow-[var(--shadow-sm)]' : ''
  }`;

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-wider text-[var(--color-ink-muted)] uppercase">
          {label}
        </span>
        {Icon ? <Icon className={`h-4 w-4 shrink-0 ${ICON_COLOR[tone]}`} aria-hidden="true" /> : null}
      </div>
      <div className="mt-2">
        <p className="text-2xl font-bold leading-none text-[var(--color-navy)] tabular-nums">
          {value}
        </p>
        {subtext ? (
          <p className="mt-1.5 text-[11px] leading-snug text-[var(--color-ink-subtle)]">{subtext}</p>
        ) : null}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {inner}
      </button>
    );
  }
  return <div className={classes}>{inner}</div>;
}
