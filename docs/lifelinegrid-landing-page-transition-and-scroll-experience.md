# Lifeline Grid — Landing Page Transition & Scroll Experience

- **Preserved intact:** Independent `FutureScopeSection` continuous GPU `scaleY` scroll-progress transition (`futureScopeOk: true` across all 11 viewports).
- **Preserved intact:** Compact `≤ 4 word` illustrative Future Scope timeline labels.
- **Preserved intact:** Smooth anchor scrolling (`PublicHeader.tsx`, `scrollMarginTop: 88px`), browser Back/Forward hash navigation, and `prefers-reduced-motion` support.
- **Zero scroll hijacking:** No forced snapping, no parallax overload, pure CSS gradient transitions.
