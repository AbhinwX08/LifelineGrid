import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorBanner({
  title = 'Unable to load operational data',
  message,
  onRetry,
  retryLabel = 'Retry',
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-4 text-sm text-[var(--color-coral-ink)]"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">{title}</p>
          <p className="mt-1 text-sm leading-relaxed">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3.5 py-2 text-xs font-bold text-white hover:bg-[var(--color-navy-elevated)]"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
