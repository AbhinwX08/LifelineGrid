# 12 — Text Hover Lag Root Cause & Fix

- **Evidence:** `Screen_Recording_2026-12-31_at_2.45.27_PM.mov` frames (`hover_frame_01..17.png`) proved `HyperText.tsx`'s unconditional `onMouseEnter={triggerAnimation}` caused random-letter scrambling, a dangling-`"y"` line-wrap, and a ~68px grid jump.
- **Fix:** Default `triggerOnHover = false` in `frontend/src/components/ui/hyper-text.tsx` + regression test guard in `typography-regression.test.ts`.
- **Live retest:** `textChangedOnHover: false`, `heightDeltaPx: 0`, `mutationsDuringHover: 0`, `clsDuringHover: 0`, `errors: []`.
