import { ChevronDown, ChevronUp } from 'lucide-react';

interface ShowMoreToggleProps {
  expanded: boolean;
  onToggle: () => void;
  totalCount: number;
  initialCount: number;
  tone?: 'dark' | 'light';
  controlsId?: string;
  sectionLabel?: string;
}

export function ShowMoreToggle({
  expanded,
  onToggle,
  totalCount,
  initialCount,
  tone = 'dark',
  controlsId,
  sectionLabel,
}: ShowMoreToggleProps) {
  if (totalCount <= initialCount) return null;

  const remaining = totalCount - initialCount;
  const styles =
    tone === 'light'
      ? 'border-[#077d73]/30 bg-white text-[#077d73] hover:bg-[#e8f6f5] focus-visible:ring-[#077d73]'
      : 'border-[#1e5c78] bg-[#0a2a3b]/80 text-[#7ef2f7] hover:border-[#27e8f2]/60 hover:bg-[#0e394f] focus-visible:ring-[#27e8f2]';

  const ariaLabel = sectionLabel
    ? expanded
      ? `View less ${sectionLabel}`
      : `View ${remaining} more ${sectionLabel}`
    : undefined;

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-controls={controlsId}
      aria-label={ariaLabel}
      className={`mt-2.5 inline-flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${styles}`}
    >
      <span>{expanded ? 'View Less' : `View More (${remaining})`}</span>
      {expanded ? (
        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}
