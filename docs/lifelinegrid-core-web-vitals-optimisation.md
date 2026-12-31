# Lifeline Grid — Core Web Vitals Optimisation (Prompt 3.3)

**Date:** 2026-12-31

---

## 1. Metric-by-Metric Status

- **TTFB (`1–6 ms` local):** Fast on both public and authenticated routes (Express 5 + PG 16.4 + Redis).
- **FCP (`88–692 ms`) & LCP (`404–764 ms`):** Already well below the `2.5s` "Good" threshold across all 8 tested views (both desktop and `390×844` mobile).
- **CLS:**
  - **Good (`< 0.1`):** Patient (`0.0099`), Dispatcher (`0.0212`), Clinician (`0.0229`), Hospital (`0.0296`), Admin (`0.0849`).
  - **Needs Improvement (`> 0.1`):** Landing desktop (`0.3477`–`0.5721` due to Google Font swap + `MarkerText`/SVG reveal in dev) and Ambulance (`0.2027` due to async action header expansion).
- **INP / TBT:** Not directly measured with synthetic field interaction traces in this pass (no field RUM deployed).

---

## 2. Changes Implemented & Evidence-Based Revert

1. **Implemented — `HyperText` Static Sizing Clone (`frontend/src/components/ui/hyper-text.tsx`):**
   - Added an invisible static clone (`className="invisible select-none"`) reserving the exact final bounding box while the scrambling characters animate inside an `absolute inset-0` overlay. Prevents width/height jitter during character scramble.
2. **Implemented — Deferred Video Metadata (`frontend/src/components/public/about/PlatformSimulationModal.tsx`):**
   - Switched `<video preload="auto">` → `preload="metadata"` so opening the simulation modal fetches only duration/dimensions metadata instead of eagerly downloading the full `15 MB` MP4.
3. **Tested & Reverted — Async Google Fonts `media="print"` Hack (`frontend/index.html`):**
   - Tested switching the Google Fonts `<link>` to `rel="preload" as="style"` + `media="print" onload="this.media='all'"`.
   - Re-measurement (`task-13802`) showed **higher CLS variance on Landing Mobile (`0.0271 → 0.2654`)** and slower `loadMs` (`307 → 761ms`) because delayed stylesheet application caused late font swap shifts.
   - Reverted cleanly to synchronous `preconnect` + Google Fonts `display=swap` (`task-13808`).

---

## 3. Recommended Next Steps for CLS `< 0.1` Everywhere

1. Reserve explicit `min-height` skeletons on Ambulance top action bar (`DIV.mt-4`) and Admin overview panel (`lg-admin-panel-glow`) before async fetch resolves.
2. Self-host `DM Sans`, `Manrope`, and `IBM Plex Mono` subset WOFF2 files (matching how `@fontsource-variable/inter` is already bundled) to eliminate external font-swap CLS on Landing.
