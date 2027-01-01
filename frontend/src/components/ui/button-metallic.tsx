'use client';

import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { forwardRef } from 'react';
import { cn } from '../../lib/utils';

export type MetallicButtonSize = 'xs' | 'sm' | 'md' | 'icon';
export type MetallicButtonTone = 'silver' | 'teal' | 'emerald' | 'amber' | 'rose';

export interface MetallicButtonProps extends Omit<HTMLMotionProps<'button'>, 'ref' | 'children'> {
  size?: MetallicButtonSize;
  tone?: MetallicButtonTone;
  /** Kept for API compatibility with existing callers. */
  paused?: boolean;
  children?: React.ReactNode;
}

const SIZE_CLASSES: Record<MetallicButtonSize, string> = {
  xs: 'h-7.5 rounded-full px-3 text-[11px] font-bold',
  sm: 'h-8.5 rounded-full px-3.5 text-xs font-bold',
  md: 'h-9.5 rounded-full px-4 text-xs font-bold',
  icon: 'h-9 w-9 rounded-full p-0',
};

// Solid high-contrast WCAG AA pill palette matching LiveSimulationPanel action buttons
const TONE_CLASSES: Record<MetallicButtonTone, string> = {
  teal: 'border-[#5eead4]/60 bg-[#0f766e] text-white hover:bg-[#115e59]',
  emerald: 'border-[#6ee7b7]/60 bg-[#047857] text-white hover:bg-[#065f46]',
  amber: 'border-[#fcd34d]/60 bg-[#92400e] text-white hover:bg-[#78350f]',
  silver: 'border-[#38bdf8]/55 bg-[#0f3d57] text-[#eaf7fc] hover:bg-[#165375]',
  rose: 'border-[#fda4af]/60 bg-[#be123c] text-white hover:bg-[#9f1239]',
};

/**
 * Shared high-contrast pill action button matching the Admin Command Centre's
 * LiveSimulationPanel controls (solid semantic fill, crisp rim border, pure white text).
 */
export const MetallicButton = forwardRef<HTMLButtonElement, MetallicButtonProps>(
  function MetallicButton(
    {
      size = 'sm',
      tone = 'silver',
      paused: _paused,
      disabled,
      className,
      children,
      type = 'button',
      ...rest
    },
    ref
  ) {
    const reduce = useReducedMotion();

    return (
      <motion.button
        ref={ref}
        type={type}
        disabled={disabled}
        whileTap={disabled || reduce ? undefined : { scale: 0.97 }}
        className={cn(
          'inline-flex cursor-pointer items-center justify-center gap-1.5 border whitespace-nowrap shadow-sm transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#041522]',
          'disabled:cursor-not-allowed disabled:opacity-45',
          SIZE_CLASSES[size],
          TONE_CLASSES[tone],
          className
        )}
        {...rest}
      >
        {children}
      </motion.button>
    );
  }
);

export default MetallicButton;
