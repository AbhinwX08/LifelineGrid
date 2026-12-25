interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

/**
 * Refined Lifeline Grid wordmark + rounded navy/teal pulse emblem.
 * Uses CSS variables from tokens.css so light/dark surfaces remain balanced.
 */
export function BrandLogo({ variant = 'light', compact = false }: BrandLogoProps) {
  const isDark = variant === 'dark';
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 select-none">
      <svg
        width={compact ? 28 : 34}
        height={compact ? 28 : 34}
        viewBox="0 0 34 34"
        fill="none"
        aria-hidden="true"
      >
        <rect
          width="34"
          height="34"
          rx="10"
          fill={isDark ? '#203C56' : '#172A40'}
        />
        <path
          d="M7.5 17H12l2.5-6 4 12 2.5-6H26.5"
          stroke="#23C7B7"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="7.5" cy="17" r="1.6" fill="#DDF5F1" />
        <circle cx="26.5" cy="17" r="1.6" fill="#DDF5F1" />
      </svg>
      <span
        className={`font-display font-extrabold tracking-tight ${
          compact ? 'text-[17px]' : 'text-[20px]'
        } ${isDark ? 'text-white' : 'text-[var(--brand-navy)]'}`}
      >
        Lifeline <span className={isDark ? 'text-[#23C7B7]' : 'text-[#077D73]'}>Grid</span>
      </span>
    </span>
  );
}
