import type { ComponentProps } from 'react';
import {
  HighlightSweep,
  SweepText,
} from './infinite-highlight-sweep-utils/HighlightSweep';

export { SweepText };

/**
 * Infinite Highlight Sweep
 * Selectively draws subtle, repeating emphasis across key operational phrases.
 * Respects prefers-reduced-motion and pauses automatically when offscreen.
 */
export function InfiniteHighlightSweep(
  props: Omit<ComponentProps<typeof HighlightSweep>, 'repeat' | 'loop'>
) {
  return <HighlightSweep {...props} repeat="forever" />;
}

export default InfiniteHighlightSweep;
