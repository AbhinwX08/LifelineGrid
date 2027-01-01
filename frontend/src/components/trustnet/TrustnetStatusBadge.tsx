import { AlertTriangle, CheckCircle2, Clock, HelpCircle, ShieldBan } from 'lucide-react';
import type { TrustnetPassportStatus } from '../../services/trustnet.service';
import {
  TRUSTNET_STATUS_LABEL,
  TRUSTNET_STATUS_PILL_STYLE,
  normalizeTrustnetStatus,
} from './trustnetPresentation';

const STATUS_META: Record<
  TrustnetPassportStatus,
  { className: string; icon: typeof CheckCircle2 }
> = {
  VERIFIED_CURRENT: {
    className: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)] border-[var(--color-teal)]/40',
    icon: CheckCircle2,
  },
  REPORTED: {
    className: 'bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/50',
    icon: Clock,
  },
  STALE: {
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-amber-ink)] border-[var(--color-amber)]/40',
    icon: AlertTriangle,
  },
  UNKNOWN: {
    className: 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] border-[var(--color-border)]',
    icon: HelpCircle,
  },
  SUSPENDED: {
    className: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)] border-[var(--color-coral)]/50',
    icon: ShieldBan,
  },
};

export function TrustnetStatusBadge({
  status,
  tone = 'light',
  sourceChannel,
  isSimulated,
}: {
  status: TrustnetPassportStatus | string;
  tone?: 'light' | 'dark';
  sourceChannel?: string | null;
  isSimulated?: boolean;
}) {
  const normalized = normalizeTrustnetStatus(status);
  const meta = STATUS_META[normalized] ?? STATUS_META.UNKNOWN;
  const darkPill = TRUSTNET_STATUS_PILL_STYLE[normalized] ?? TRUSTNET_STATUS_PILL_STYLE.UNKNOWN;
  const label = TRUSTNET_STATUS_LABEL[normalized];
  const synthetic =
    Boolean(isSimulated) ||
    Boolean(sourceChannel && /SIMULAT|DEMO/i.test(sourceChannel));
  const Icon = meta.icon;
  return (
    <span
      title={
        synthetic
          ? `Scenario state: ${status} · SIMULATED DEMO provenance (not independent real-world verification)`
          : `Status code: ${status}`
      }
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        tone === 'dark' ? darkPill.pill : meta.className
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      {synthetic ? (
        <span className="rounded bg-black/20 px-1 py-0.25 font-mono text-[9px] font-bold uppercase tracking-wide">
          DEMO
        </span>
      ) : null}
    </span>
  );
}
