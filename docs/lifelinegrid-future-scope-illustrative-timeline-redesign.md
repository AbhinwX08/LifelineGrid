# Lifeline Grid — Future Scope Illustrative Timeline Redesign

**Date:** 2026-12-31  
**Component:** `frontend/src/components/public/FutureScopeSection.tsx`

---

## 1. Visual Transformation

Replaced the verbose 14-card roadmap text layout with a **minimal, illustrative, alternating center-spine timeline** powered directly by the restored content-independent `<ScrollProgressTimeline align="center">` transition.

- **Main canvas:** Luminous gradient vertical rail, glowing circular milestone nodes, compact rounded-full scope pills with icons + short status badges, and zero visible paragraphs.
- **Progressive disclosure:** Clicking or focusing any pill optionally toggles a single concise status note below it (`aria-expanded`).
- **Bundle & DOM savings:** Entry bundle `index-*.js` shrank **`231.90 kB → 209.19 kB` (`-22.7 kB` raw)** and Landing DOM dropped **`2,269 → 2,046` nodes (`-223` nodes)**.
- **Transition preserved:** Original GPU compositor scroll-drawing rail, dot activation, and bidirectional fade/translate reveal remain intact and independent of label wording or count.
