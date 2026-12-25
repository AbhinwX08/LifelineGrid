import { AlertTriangle, CheckCircle2, Clock, HelpCircle, ShieldBan } from 'lucide-react';
import type { TrustnetPassportStatus } from '../../services/trustnet.service';

const STATUS_META: Record<
  TrustnetPassportStatus,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  VERIFIED_CURRENT: {
    label: 'VERIFIED_CURRENT',
    className: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] border-[var(--color-teal)]/40',
    icon: CheckCircle2,
  },
  REPORTED: {
    label: 'REPORTED',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/50',
    icon: Clock,
  },
  STALE: {
    label: 'STALE',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/40',
    icon: AlertTriangle,
  },
  UNKNOWN: {
    label: 'UNKNOWN',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: HelpCircle,
  },
  SUSPENDED: {
    label: 'SUSPENDED',
    className: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)] border-[var(--color-coral)]/50',
    icon: ShieldBan,
  },
};

export function TrustnetStatusBadge({ status }: { status: TrustnetPassportStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.UNKNOWN;
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap ${meta.className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
