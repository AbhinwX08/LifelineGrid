import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = 'Checking system status...' }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 text-sm text-[var(--color-ink-muted)]"
    >
      <Loader2 className="h-4 w-4 animate-spin text-[var(--color-teal)]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
