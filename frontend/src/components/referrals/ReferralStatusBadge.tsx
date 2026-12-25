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
    label: 'PENDING — AWAITING RESPONSE',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/50',
    icon: Clock,
  },
  SUBMITTED: {
    label: 'SUBMITTED — AWAITING RESPONSE',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/50',
    icon: Clock,
  },
  DRAFT: {
    label: 'DRAFT',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: HelpCircle,
  },
  NEEDS_CLARIFICATION: {
    label: 'NEEDS CLARIFICATION',
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/60',
    icon: AlertCircle,
  },
  CAPACITY_UNCONFIRMED: {
    label: 'CAPACITY UNCONFIRMED',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/45',
    icon: AlertCircle,
  },
  ACCEPTED: {
    label: 'ACCEPTED — EXPLICIT',
    className: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] border-[var(--color-teal)]/45',
    icon: CheckCircle2,
  },
  HANDOVER_ACKNOWLEDGED: {
    label: 'HANDOVER ACKNOWLEDGED',
    className: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] border-[var(--color-teal)]/45',
    icon: CheckCircle2,
  },
  DECLINED: {
    label: 'DECLINED — EXPLICIT',
    className: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)] border-[var(--color-coral)]/50',
    icon: XCircle,
  },
  CANCELLED: {
    label: 'CANCELLED',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: Ban,
  },
  EXPIRED: {
    label: 'EXPIRED — NO ACCEPTANCE',
    className: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)] border-[var(--color-coral)]/40',
    icon: ShieldX,
  },
  SUPERSEDED: {
    label: 'SUPERSEDED',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: Ban,
  },
  WITHDRAWN: {
    label: 'WITHDRAWN',
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: Ban,
  },
};

export function ReferralStatusBadge({ status }: { status: ReferralStatus }) {
  const m = META[status] ?? META.PENDING;
  const Icon = m.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap ${m.className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{m.label}</span>
    </span>
  );
}
