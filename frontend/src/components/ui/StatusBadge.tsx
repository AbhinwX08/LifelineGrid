import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Hourglass,
  Info,
  MinusCircle,
  ShieldAlert,
} from 'lucide-react';

export type BadgeTone =
  | 'verified'
  | 'available'
  | 'warning'
  | 'critical'
  | 'info'
  | 'pending'
  | 'unavailable'
  | 'stale'
  | 'healthy'
  | 'alert'
  | 'neutral';

interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
}

const TONE_STYLES: Record<BadgeTone, string> = {
  verified: 'bg-[var(--status-verified-bg)] text-[var(--status-verified-fg)] border-[var(--status-verified-fg)]/30',
  available: 'bg-[var(--status-available-bg)] text-[var(--status-available-fg)] border-[var(--status-available-fg)]/30',
  warning: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border-[var(--status-warning-fg)]/30',
  critical: 'bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)] border-[var(--status-critical-fg)]/30',
  info: 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)] border-[var(--status-info-fg)]/30',
  pending: 'bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)] border-[var(--status-pending-fg)]/30',
  unavailable: 'bg-[var(--status-unavailable-bg)] text-[var(--status-unavailable-fg)] border-[var(--status-unavailable-fg)]/30',
  stale: 'bg-[var(--status-stale-bg)] text-[var(--status-stale-fg)] border-[var(--status-stale-fg)]/30',
  // Backward-compatible semantic aliases
  healthy: 'bg-[var(--status-verified-bg)] text-[var(--status-verified-fg)] border-[var(--status-verified-fg)]/30',
  alert: 'bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)] border-[var(--status-critical-fg)]/30',
  neutral: 'bg-[var(--status-unavailable-bg)] text-[var(--status-unavailable-fg)] border-[var(--border-default)]',
};

const TONE_ICONS = {
  verified: CheckCircle2,
  available: CheckCircle2,
  warning: AlertTriangle,
  critical: ShieldAlert,
  info: Info,
  pending: Hourglass,
  unavailable: MinusCircle,
  stale: Clock,
  healthy: CheckCircle2,
  alert: AlertTriangle,
  neutral: MinusCircle,
} as const;

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-0.5 text-xs font-semibold tracking-wide sm:whitespace-nowrap ${TONE_STYLES[tone]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
    </span>
  );
}
