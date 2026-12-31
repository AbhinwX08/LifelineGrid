# Lifeline Grid — Text Hover Performance Fix

## Targeted Root-Cause Fixes
1. **`frontend/src/components/ui/hyper-text.tsx`:**
   - Added opt-in prop `triggerOnHover = false` (disabled by default).
   - Changed `onMouseEnter={triggerAnimation}` → `onMouseEnter={triggerOnHover ? triggerAnimation : undefined}`.
   - Initial one-time load/in-view reveal remains intact, and `overflow-visible` remains intact (Prompt 6.3 clipping fix preserved).
2. **`tests/frontend/typography-regression.test.ts`:**
   - Extended the `HyperText` guard test to fail if unconditional `onMouseEnter={triggerAnimation}` is ever reintroduced.

Zero unrelated hover effects (`FlipLink` GPU CSS `translateY`, buttons, cards) were removed.
