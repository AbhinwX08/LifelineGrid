'use client';

import type { CSSProperties } from 'react';
import { cn } from '../../lib/utils';

export interface AnimatedTextProps {
  text: string;
  /** Optional explicit font-size in px; omit to inherit responsive heading typography tokens. */
  fontSize?: number;
  minWeight?: number;
  maxWeight?: number;
  animationDuration?: number;
  delayMultiplier?: number;
  className?: string;
}

/**
 * Breathing variable-weight text animation adapted from @designali-in (21st.dev).
 * Vite-compatible pure CSS keyframes (`lg-breath` in `src/styles/index.css`) with
 * zero React state loops, zero reload scramble, zero hover handlers, screen-reader
 * safe `aria-label`, and full `prefers-reduced-motion` support.
 */
export function AnimatedText({
  text,
  fontSize,
  minWeight = 520,
  maxWeight = 800,
  animationDuration = 1.8,
  delayMultiplier = 0.08,
  className,
}: AnimatedTextProps) {
  const chars = Array.from(text);
  const numLetters = chars.length;

  const containerStyle = {
    ...(fontSize !== undefined ? { fontSize: `${fontSize}px` } : {}),
    '--lg-breath-min': String(minWeight),
    '--lg-breath-max': String(maxWeight),
    '--lg-breath-duration': `${animationDuration}s`,
  } as CSSProperties;

  return (
    <span
      className={cn('lg-breath-root inline', className)}
      style={containerStyle}
    >
      <span className="sr-only">{text}</span>
      {chars.map((char, i) => {
        const mappedIndex = i - numLetters / 2;
        const delay = (mappedIndex * delayMultiplier).toFixed(3);
        return (
          <span
            key={i}
            aria-hidden="true"
            className="lg-breath-char"
            style={{ animationDelay: `${delay}s` }}
          >
            {char === ' ' ? ' ' : char}
          </span>
        );
      })}
    </span>
  );
}

export default AnimatedText;
