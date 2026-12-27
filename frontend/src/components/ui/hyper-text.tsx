'use client';

import { motion, useInView, useReducedMotion, type Variants } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export interface HyperTextProps {
  text: string;
  duration?: number;
  framerProps?: Variants;
  className?: string;
  containerClassName?: string;
  animateOnLoad?: boolean;
  /** Trigger the scramble reveal once when scrolled into view (ideal for below-the-fold headings). */
  triggerOnView?: boolean;
  /** Preserve original character casing instead of forcing uppercase. */
  preserveCase?: boolean;
}

const UPPER_ALPHABETS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const LOWER_ALPHABETS = 'abcdefghijklmnopqrstuvwxyz'.split('');

const getRandomInt = (max: number) => Math.floor(Math.random() * max);

function randomCharMatching(source: string, preserveCase: boolean): string {
  if (preserveCase && source >= 'a' && source <= 'z') {
    return LOWER_ALPHABETS[getRandomInt(26)]!;
  }
  return UPPER_ALPHABETS[getRandomInt(26)]!;
}

function isScramblable(char: string): boolean {
  return /^[A-Za-z]$/.test(char);
}

/**
 * Hyper Text scramble-and-resolve transition adapted from @dillionverma (21st.dev).
 * Respects prefers-reduced-motion, preserves screen-reader semantics, keeps
 * punctuation/spaces stable, and avoids clipping font descenders.
 */
export function HyperText({
  text,
  duration = 800,
  framerProps = {
    initial: { opacity: 0.9, y: -4 },
    animate: { opacity: 1, y: 0 },
  },
  className,
  containerClassName,
  animateOnLoad = true,
  triggerOnView = false,
  preserveCase = false,
}: HyperTextProps) {
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(containerRef, { once: true, amount: 0.4 });
  const [displayText, setDisplayText] = useState<string[]>(() => text.split(''));
  const [runId, setRunId] = useState(0);
  const iterations = useRef(0);
  const hasPlayedOnView = useRef(false);
  const isFirstRender = useRef(true);

  const triggerAnimation = useCallback(() => {
    if (reducedMotion) return;
    iterations.current = 0;
    setRunId((n) => n + 1);
  }, [reducedMotion]);

  useEffect(() => {
    setDisplayText(text.split(''));
    iterations.current = 0;
  }, [text]);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayText(text.split(''));
      return;
    }

    if (triggerOnView && inView && !hasPlayedOnView.current) {
      hasPlayedOnView.current = true;
      iterations.current = 0;
      setRunId((n) => n + 1);
    }
  }, [inView, reducedMotion, text, triggerOnView]);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayText(text.split(''));
      return;
    }

    if (isFirstRender.current) {
      isFirstRender.current = false;
      if (!animateOnLoad) {
        return;
      }
    }

    const totalLength = Math.max(text.length, 1);
    const stepMs = Math.max(16, duration / (totalLength * 5));
    const stepIncrement = Math.max(0.2, 0.2 * (stepMs / Math.max(1, duration / (totalLength * 5))));

    const interval = window.setInterval(() => {
      if (iterations.current < text.length) {
        const revealed = Math.floor(iterations.current);
        setDisplayText(
          text.split('').map((char, index) => {
            if (!isScramblable(char)) return char;
            if (index <= revealed) return char;
            return randomCharMatching(char, preserveCase);
          })
        );
        iterations.current += stepIncrement;
      } else {
        setDisplayText(text.split(''));
        window.clearInterval(interval);
      }
    }, stepMs);

    return () => window.clearInterval(interval);
  }, [text, duration, runId, animateOnLoad, preserveCase, reducedMotion]);

  return (
    <span
      ref={containerRef}
      aria-label={text}
      className={cn('inline-block cursor-default align-baseline', containerClassName)}
      onMouseEnter={triggerAnimation}
    >
      <span aria-hidden="true">
        {displayText.map((letter, i) => (
          <motion.span
            key={i}
            className={cn('inline-block whitespace-pre', className)}
            variants={framerProps}
            initial={reducedMotion ? false : 'initial'}
            animate="animate"
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {preserveCase ? letter : letter.toUpperCase()}
          </motion.span>
        ))}
      </span>
    </span>
  );
}
