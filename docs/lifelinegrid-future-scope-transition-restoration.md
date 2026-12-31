# Lifeline Grid — Future Scope Scroll Transition Restoration

**Date:** 2026-12-31  
**Component Recovered:** `ScrollTimeline` (`frontend/src/components/ui/scroll-timeline.tsx`), adapted from `@ibrandify/components/scroll-timeline`.

---

## 1. What the Original Transition Was

Recovered directly from Git `HEAD` (`1a12ba9`, `frontend/src/components/ui/scroll-timeline.tsx`):
- A **vertical faded background rail** paired with an **animated foreground gradient progress line** (`linear-gradient(180deg, #27e8f2, #38bdf8, #34d399, #a78bfa)`) rendered strictly via GPU compositor `transform: translate3d(-50%, 0, 0) scaleY(progress)` (`origin-top`, zero competing CSS transition lag).
- **Scroll-activated glowing milestone dots** toggling directly via `data-active="true" | "false"` DOM attributes (zero React re-renders per scroll frame), smoothly scaling from `95% → 110%` with `--tl-accent` glow rings.
- **Smooth bidirectional content reveal** (`opacity-55 translate-y-3` → `opacity-100 translate-y-0` downward, cleanly reversing upward) synced to cached document geometry refreshed only via `resize` and `ResizeObserver`.
- **Accessibility:** Respects `prefers-reduced-motion: reduce` (static full line `scaleY(1)`, all nodes active, no reveal motion).

---

## 2. Why It Disappeared

During **Prompt 2.1**, `FutureScopeSection.tsx` was updated from bare two-word milestones to a 14-card expandable roadmap and temporarily replaced `<ScrollTimeline>` with a static CSS gradient line (`<div className="... bg-[linear-gradient(...)]" />`). The continuous scroll-linked drawing line, node activation, and reveal animations were disconnected, even though `scroll-timeline.tsx` itself stayed intact in `frontend/src/components/ui/`.

---

## 3. How It Was Restored & Made Content-Independent

Refactored `frontend/src/components/ui/scroll-timeline.tsx` cleanly into:
1. **`computeScrollProgress()` & `computeStepThresholds()`** — pure, unit-testable math functions with zero dependency on text, cards, or layout.
2. **`useScrollProgressRail(itemCount, resetKey)`** — shared GPU compositor scroll hook (passive scroll listener, `requestAnimationFrame` batching, `ResizeObserver` re-measurement for expandable cards, `resetKey` re-measurement when filters change, and reduced-motion listener).
3. **`ScrollProgressTimeline`** — reusable, content-independent wrapper accepting arbitrary `{ id, accentColor?, isStartingPoint?, content: ReactNode }[]`. Supports:
   - `align="left"` (full-width horizontal space for multi-column grids like the redesigned Future Scope section).
   - `align="center"` (original alternating `@ibrandify` layout for simplified or standalone milestone sections).
4. **`ScrollTimeline`** — preserved 100% backward-compatible export delegating to the exact same `ScrollProgressTimeline` engine.

**Future Scope independence verified:** Removing, shortening, filtering, expanding, or completely replacing the cards inside `FutureScopeSection.tsx` continues driving the identical scroll-linked drawing rail and dot activation automatically.
