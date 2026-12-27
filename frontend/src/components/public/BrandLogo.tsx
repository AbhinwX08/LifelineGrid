import { LifelineLogo } from '../brand/LifelineLogo';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

/**
 * Refined Lifeline Grid wordmark + official Kinetic Handover emblem.
 * Uses CSS variables from tokens.css so light/dark surfaces remain balanced.
 */
export function BrandLogo({ variant = 'light', compact = false }: BrandLogoProps) {
  const isDark = variant === 'dark';
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 select-none">
      <LifelineLogo size={compact ? 30 : 36} />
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
