import { cn } from '../../lib/utils';

export interface LifelineLogoProps {
  /** Pixel width & height (square aspect ratio preserves exact artwork proportions). */
  size?: number;
  className?: string;
  /** Kept for API compatibility; renders the official full-color emblem artwork. */
  variant?: 'color' | 'light';
}

/**
 * Official LIFELINE GRID emblem — rendered directly from the user-supplied artwork
 * (`/assets/brand/lifeline-grid-emblem.png`) with exact original colors, curves, and proportions.
 */
export function LifelineLogo({ size = 38, className }: LifelineLogoProps) {
  return (
    <picture className="inline-flex shrink-0">
      <source srcSet="/assets/brand/lifeline-grid-emblem.webp" type="image/webp" />
      <img
        src="/assets/brand/lifeline-grid-emblem.png"
        alt="Lifeline Grid logo"
        width={size}
        height={size}
        decoding="async"
        className={cn('shrink-0 object-contain select-none', className)}
      />
    </picture>
  );
}
