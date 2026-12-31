# Lifeline Grid — Text Hover Lag Root-Cause Analysis

**Recording Analysed:** `Screen_Recording_2026-12-31_at_2.45.27_PM.mov` (20 frames extracted via `ffmpeg` at 2fps into `scratch/hover_frame_*.png`).

## Recording Observations
- `hover_frame_01.png`: `"Oae Rneswpber."` (gibberish scramble active on hover).
- `hover_frame_05.png`: `"One Xphmpurrv."` / `"Every Critical Connectjpg"`.
- `hover_frame_09.png`: `"Every Cxeqgazp Ohzqcwayb"` / **`"y"`** (wide random letters forced a wrap onto a second line, slamming the 6-folder Ecosystem grid down by ~68px).
- `hover_frame_13.png` / `17.png`: `"Every Critical Bklkftzbtj"` / `"Every Critical Connehjqel"`.

## Exact Root Cause
`frontend/src/components/ui/hyper-text.tsx` wired `onMouseEnter={triggerAnimation}` unconditionally. Every time the pointer grazed a `HyperText` heading (hero `<h1>` or `#lg-story-heading`), React mounted 25+ `<motion.span>` nodes and fired a `16ms` `setInterval` scramble loop (~60 updates/sec). Replacing narrow letters with wide random uppercase letters caused line-width expansion, wrapping, layout jumps, and hover lag.
