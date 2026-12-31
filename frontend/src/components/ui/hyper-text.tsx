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
  /** Opt-in hover scramble (disabled by default to prevent hover lag and line-wrap jumps). */
  triggerOnHover?: boolean;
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
 * Prompt 6.3 fix: renders the settled heading as plain native text with zero
 * `overflow: hidden` clipping wrapper and no doubled invisible sizing clone.
 * During the brief scramble phase, characters render inline with `overflow-visible`
 * so no characters, periods, or wrapped lines are ever cut off at any viewport.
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
  triggerOnHover = false,
}: HyperTextProps) {
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(containerRef, { once: true, amount: 0.4 });
  const [displayText, setDisplayText] = useState<string[]>(() => text.split(''));
  const [isScrambling, setIsScrambling] = useState(false);
  const [runId, setRunId] = useState(0);
  const iterations = useRef(0);
  const hasPlayedOnView = useRef(false);
  const isFirstRender = useRef(true);

  const formattedText = preserveCase ? text : text.toUpperCase();

  const triggerAnimation = useCallback(() => {
    if (reducedMotion) return;
    iterations.current = 0;
    setRunId((n) => n + 1);
  }, [reducedMotion]);

  useEffect(() => {
    setDisplayText(text.split(''));
    setIsScrambling(false);
    iterations.current = 0;
  }, [text]);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayText(text.split(''));
      setIsScrambling(false);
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
      setIsScrambling(false);
      return;
    }

    if (isFirstRender.current) {
      isFirstRender.current = false;
      if (!animateOnLoad) {
        return;
      }
    }

    setIsScrambling(true);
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
        setIsScrambling(false);
        window.clearInterval(interval);
      }
    }, stepMs);

    return () => {
      window.clearInterval(interval);
      setIsScrambling(false);
    };
  }, [text, duration, runId, animateOnLoad, preserveCase, reducedMotion]);

  return (
    <span
      ref={containerRef}
      aria-label={text}
      className={cn('relative inline-block cursor-default align-baseline overflow-visible', containerClassName)}
      onMouseEnter={triggerOnHover ? triggerAnimation : undefined}
    >
      {isScrambling && !reducedMotion ? (
        <span aria-hidden="true" className={cn('inline overflow-visible whitespace-pre-wrap', className)}>
          {displayText.map((letter, i) => (
            <motion.span
              key={i}
              className="inline-block whitespace-pre"
              variants={framerProps}
              initial="initial"
              animate="animate"
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {preserveCase ? letter : letter.toUpperCase()}
            </motion.span>
          ))}
        </span>
      ) : (
        <span className={cn('inline', className)}>{formattedText}</span>
      )}
    </span>
  );
}
