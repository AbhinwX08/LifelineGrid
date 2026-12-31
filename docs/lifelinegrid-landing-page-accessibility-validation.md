# Lifeline Grid — Landing Page Accessibility Validation (Issue 8)

- All decorative `.lg-flow-seam::before` hairlines use `pointer-events: none` and CSS pseudo-elements (invisible to screen readers, never block clicks or focus).
- Semantic section landmarks (`#mission-journey`, `#impact`, `#emergency-access`, `#future-scope`, `#about`, `#trustnet`, `#technology`, `#contact`) and skip link `#main-content` remain intact.
- Approved hero heading (`EVERY SECOND` / `CONNECTS A LIFE` / `TO CARE.`), second heading (`One Emergency.` / `Every Critical Connection`), and supporting paragraph remain verbatim.
- `prefers-reduced-motion` honoured globally.
