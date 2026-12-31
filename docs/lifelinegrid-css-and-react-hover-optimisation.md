# Lifeline Grid — CSS & React Hover Optimisation Audit

- **`HyperText.tsx`:** Fixed — zero React state updates or `setInterval` loops on pointer hover.
- **`FlipLink.tsx` (footer):** Pure GPU CSS `transform: translateY(...)` with `motion-reduce` — zero JS state updates on hover.
- **`public-website.css`:** `.lg-flow-seam::before` uses `pointer-events: none`; buttons/cards use restrained transform/opacity/brightness transitions.
- **`Typography.tsx`:** Pure presentational components with zero mouse/pointer event listeners.
