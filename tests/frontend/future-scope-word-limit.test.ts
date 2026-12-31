import { describe, expect, it } from 'vitest';
import { COMPACT_TIMELINE_PHASES } from '../../frontend/src/components/public/FutureScopeSection';

describe('Pre-Issue 4 Future Scope — Strict Five-Word Timeline Limit', () => {
  it('ensures every individual scope item label contains 5 words or fewer', () => {
    const items = COMPACT_TIMELINE_PHASES.flatMap((p) => p.items);
    expect(items.length).toBe(14);
    for (const item of items) {
      const wordCount = item.label.trim().split(/\s+/).length;
      expect(wordCount, `"${item.label}" exceeds 5 words (${wordCount})`).toBeLessThanOrEqual(5);
    }
  });
});
