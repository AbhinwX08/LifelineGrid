import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  MinusCircle,
  XCircle,
} from 'lucide-react';

export type CanonicalTruthStatus =
  | 'CONFIRMED'
  | 'PENDING'
  | 'UNAVAILABLE'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'UNKNOWN'
  | 'STALE'
  | 'AT_RISK'
  | 'FAILED';

export interface StatusTruthMeta {
  label: string;
  classes: string;
  Icon: typeof CheckCircle2;
  srPrefix: string;
}

export const STATUS_TRUTH_MAP: Record<CanonicalTruthStatus, StatusTruthMeta> = {
  CONFIRMED: {
    label: 'Confirmed',
    classes: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200',
    Icon: CheckCircle2,
    srPrefix: 'Confirmed status:',
  },
  PENDING: {
    label: 'Pending',
    classes: 'border-sky-500/45 bg-sky-500/15 text-sky-200',
    Icon: Clock,
    srPrefix: 'Pending status:',
  },
  UNAVAILABLE: {
    label: 'Unavailable',
    classes: 'border-slate-500/45 bg-slate-500/20 text-slate-200',
    Icon: MinusCircle,
    srPrefix: 'Unavailable status:',
  },
  DECLINED: {
    label: 'Declined',
    classes: 'border-rose-500/45 bg-rose-500/15 text-rose-200',
    Icon: XCircle,
    srPrefix: 'Declined status:',
  },
  CANCELLED: {
    label: 'Cancelled',
    classes: 'border-zinc-500/45 bg-zinc-500/20 text-zinc-200',
    Icon: MinusCircle,
    srPrefix: 'Cancelled status:',
  },
  EXPIRED: {
    label: 'Expired',
    classes: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
    Icon: Clock,
    srPrefix: 'Expired status:',
  },
  UNKNOWN: {
    label: 'Unknown',
    classes: 'border-slate-500/45 bg-slate-600/20 text-slate-200',
    Icon: HelpCircle,
    srPrefix: 'Unknown status:',
  },
  STALE: {
    label: 'Stale',
    classes: 'border-amber-500/50 bg-amber-500/20 text-amber-100',
    Icon: AlertTriangle,
    srPrefix: 'Stale data warning:',
  },
  AT_RISK: {
    label: 'At Risk',
    classes: 'border-orange-500/55 bg-orange-500/20 text-orange-100',
    Icon: AlertTriangle,
    srPrefix: 'Risk warning:',
  },
  FAILED: {
    label: 'Failed',
    classes: 'border-red-500/55 bg-red-500/20 text-red-100',
    Icon: XCircle,
    srPrefix: 'Failure status:',
  },
};

interface StatusTruthBadgeProps {
  status: CanonicalTruthStatus;
  detail?: string;
  className?: string;
}

/**
 * Accessible non-color-only badge distinguishing warning, stale, pending,
 * confirmed, unavailable, declined, expired, unknown, and failure states.
 */
export function StatusTruthBadge({ status, detail, className = '' }: StatusTruthBadgeProps) {
  const meta = STATUS_TRUTH_MAP[status];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide ${meta.classes} ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="sr-only">{meta.srPrefix} </span>
      <span>{detail ? `${meta.label}: ${detail}` : meta.label}</span>
    </span>
  );
}
