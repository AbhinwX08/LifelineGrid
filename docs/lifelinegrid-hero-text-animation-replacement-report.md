# Lifeline Grid — Hero Text Animation Replacement Report

**Date:** 2026-12-31  
**Scope:** Public Landing Page hero headings (`LandingPage.tsx` and `LifelineScrollStory.tsx`)  
**Status:** Complete & Verified (local working tree; not yet committed or pushed)

---

## 1. Summary

The previous `HyperText` reload/in-view character-scramble animation has been **completely removed** from the codebase and replaced with the `@designali-in` **`AnimatedText`** breathing variable-weight wave animation (pure CSS, Vite-native, zero runtime interval loops, zero hover handlers, `prefers-reduced-motion` safe).

### Affected Headings
1. **Primary Hero Heading** (`frontend/src/pages/LandingPage.tsx`):
   - `EVERY SECOND`
   - `CONNECTS A LIFE`
   - `TO CARE.`
2. **Ecosystem Scroll Story Heading** (`frontend/src/components/public/LifelineScrollStory.tsx`):
   - `One Emergency.`
   - `Every Critical Connection`

Exact wording, line breaks, and the approved `--font-display-signature` (`Spanik` slot / `Manrope` fallback) typography hierarchy are preserved.

---

## 2. Root Cause & Removal of the Old Animation

- **Old component:** `frontend/src/components/ui/hyper-text.tsx` (deleted).
- **Problems caused by `HyperText`:**
  - Ran a `setInterval` character-scramble effect on page load, reload, and in-view entry.
  - Previously triggered layout width jumps (`68px`) and gibberish flashes on pointer hover (`onMouseEnter`).
  - Contributed to earlier hero glyph/period clipping issues caused by its hidden sizing clone.
- **Verification of complete removal:**
  - Deleted `frontend/src/components/ui/hyper-text.tsx`.
  - Confirmed zero remaining `HyperText` or `hyper-text` references in `frontend/src/`.
  - Only remaining mentions are negative assertions inside `tests/frontend/typography-regression.test.ts` ensuring `HyperText` is not reintroduced.

---

## 3. New Implementation (`AnimatedText`)

Because the original 21st.dev snippet used Next.js `<style jsx>`, the animation was adapted cleanly for Vite + React + TypeScript with zero extra dependencies:

- **Created:** `frontend/src/components/ui/animated-text.tsx`
  - Pure CSS keyframe animation (`lg-breath`) driving `font-variation-settings` / variable `font-weight` smoothly per character.
  - Zero `setInterval`, zero `useState`, zero `onMouseEnter` handlers.
  - Accessible `aria-label={text}` on the wrapper so screen readers announce the intact phrase instead of individual character spans.
- **Modified:** `frontend/src/styles/index.css`
  - Added `@keyframes lg-breath`, `.lg-breath-root`, `.lg-breath-char`.
  - Added `@media (prefers-reduced-motion: reduce)` override to keep text static at a balanced weight when reduced motion is requested.
- **Modified:** `frontend/src/pages/LandingPage.tsx`
  - Replaced all 3 `<HyperText>` instances with `<AnimatedText minWeight={560} maxWeight={800} animationDuration={1.8} delayMultiplier={0.09} />`.
- **Modified:** `frontend/src/components/public/LifelineScrollStory.tsx`
  - Replaced both `<HyperText>` instances with `<AnimatedText minWeight={560} maxWeight={800} animationDuration={1.8} delayMultiplier={0.09} />`.
- **Modified:** `tests/frontend/typography-regression.test.ts`
  - Asserts that `LandingPage.tsx` and `LifelineScrollStory.tsx` do **not** contain `HyperText`, **do** contain `<AnimatedText`, and that `animated-text.tsx` contains no `onMouseEnter` or `setInterval`.

---

## 4. Files Changed (Current Uncommitted Working Tree)

### AnimatedText Replacement
- **Added:** `frontend/src/components/ui/animated-text.tsx`
- **Deleted:** `frontend/src/components/ui/hyper-text.tsx`
- **Modified:** `frontend/src/styles/index.css`
- **Modified:** `frontend/src/pages/LandingPage.tsx`
- **Modified:** `frontend/src/components/public/LifelineScrollStory.tsx`
- **Modified:** `tests/frontend/typography-regression.test.ts`
- **Added:** `docs/lifelinegrid-hero-text-animation-replacement-report.md`

### Accompanying Uncommitted Landing-Page Tweaks (Preserved)
- `frontend/src/components/public/HeroNetworkPanel.tsx` (removed hover transitions from hero summary cards)
- `frontend/src/components/public/public-nav.ts` (added `Future Scope` link pill to landing navbar; 7 total items)
- `tests/frontend/public-nav-architecture.test.ts` (updated navbar assertion; `4/4` pass)

---

## 5. Verification Results

### Static, Unit & Production Build (`task-14545` — exit `0`)
| Check | Command | Result |
|---|---|---|
| TypeScript | `npm --workspace=frontend run typecheck` | PASS |
| Frontend Vitest | `npx vitest run tests/frontend` | PASS (`31/31` files) |
| Production Build | `npm --workspace=frontend run build` | PASS (`built in 5.58s`, `index-b3qqngXx.js`: `210.77 kB`) |
| Whitespace / Diff | `git diff --check` | PASS |

### Live Browser Verification (Playwright, `task-14546` — exit `0`)
- **Immediate text (zero scramble on first paint):**
  - Primary `<h1>`: `"EVERY SECONDCONNECTS A LIFETO CARE."`
  - Story heading: `"One Emergency.Every Critical Connection"`
  - Active CSS animation name: `"lg-breath"` across `74` character spans
- **Reload 1:** `"EVERY SECONDCONNECTS A LIFETO CARE."`
- **Reload 2:** `"EVERY SECONDCONNECTS A LIFETO CARE."`
- **Navigation back:** `"EVERY SECONDCONNECTS A LIFETO CARE."`
- **Responsive overflow:** Tablet `false`, Mobile `false`
- **Console / page errors:** `[]`
- **Visual inspection:** Verified live `1440px` capture (`scratch/animated_text_hero_1440.png`) — both headings are crisp, legible, unclipped, and show the subtle variable-weight wave across characters with zero hover flicker and intact 7-item navbar.

---

## 6. Notes

- The commercial `Spanik` webfont (Typeberry) remains unavailable pending licence; the approved `--font-display-signature` slot continues to fall back cleanly to `Manrope`.
- None of the local changes listed in Section 4 have been committed or pushed to GitHub (`origin/main` remains at `4c77fb5`).
