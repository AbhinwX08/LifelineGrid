# Lifeline Grid — Typography Accessibility Certification

**Status:** **`CERTIFIED WITH LIMITATIONS`**

## Automated & Live Verified
- **Contrast tokens:** Verified WCAG 2.2 AA+ pairs in `frontend/src/styles/tokens.css` (`14.89:1` primary, `6.26:1` secondary, `5.21:1` muted, `>= 4.93:1` status semantics).
- **Readability floor:** Global rules in `index.css` elevate tiny table/metadata labels to `11.5px–14.5px`.
- **Screen-reader text cleanliness:** Removing the invisible `HyperText` clone eliminated doubled `textContent`.
- **Skip link & focus indicators:** `#main-content` skip link and `2px solid #23c7b7` `:focus-visible` outline active.
- **Reduced motion:** Global `@media (prefers-reduced-motion: reduce)` rule + `HyperText` static fallback verified.
- **No faux-bold:** Footer `IBM Plex Mono` headings use native weight `600`.

## Limitations (Not Claimed as Full WCAG Audit)
- Full manual screen-reader session (VoiceOver / NVDA) was **`NOT TESTED`**.
