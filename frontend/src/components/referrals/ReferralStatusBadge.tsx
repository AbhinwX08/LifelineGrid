import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldX,
  XCircle,
} from 'lucide-react';
import type { ReferralStatus } from '../../services/referrals.service';

const META: Record<
  ReferralStatus,
  { label: string; className: string; icon: typeof Clock }
> = {
  PENDING: {
    label: 'Pending',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/50',
    icon: Clock,
  },
  SUBMITTED: {
    label: 'Submitted',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/50',
    icon: Clock,
  },
  DRAFT: {
    label: 'Draft',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: HelpCircle,
  },
  NEEDS_CLARIFICATION: {
    label: 'Needs Review',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/60',
    icon: AlertCircle,
  },
  CAPACITY_UNCONFIRMED: {
    label: 'Capacity Unconfirmed',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/45',
    icon: AlertCircle,
  },
  ACCEPTED: {
    label: 'Accepted',
    className: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] border-[var(--color-teal)]/45',
    icon: CheckCircle2,
  },
  HANDOVER_ACKNOWLEDGED: {
    label: 'Handover Confirmed',
    className: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] border-[var(--color-teal)]/45',
    icon: CheckCircle2,
  },
  DECLINED: {
    label: 'Declined',
    className: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)] border-[var(--color-coral)]/50',
    icon: XCircle,
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: Ban,
  },
  EXPIRED: {
    label: 'Expired',
    className: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)] border-[var(--color-coral)]/40',
    icon: ShieldX,
  },
  SUPERSEDED: {
    label: 'Replaced',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: Ban,
  },
  WITHDRAWN: {
    label: 'Withdrawn',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: Ban,
  },
};

export function ReferralStatusBadge({ status }: { status: ReferralStatus }) {
  const m = META[status] ?? META.PENDING;
  const Icon = m.icon;
  return (
    <span
      title={`Status code: ${status}`}
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${m.className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{m.label}</span>
    </span>
  );
}
