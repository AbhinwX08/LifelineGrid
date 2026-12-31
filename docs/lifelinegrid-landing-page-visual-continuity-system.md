# Lifeline Grid — Landing Page Visual Continuity System

**File Updated:** `frontend/src/styles/public-website.css`

## New CSS Utilities
- **`.lg-flow-seam`:** Centered luminous hairline (`width: min(92%, 1240px)`, `height: 1px`) using a feathered `linear-gradient(90deg, transparent, cyan 22%, violet 50%, cyan 78%, transparent)` — replacing hard full-width box borders.
- **`.lg-flow-band-soft`:** Feathered transparent atmospheric wash (`rgba(8, 27, 44, 0.42)` fading to `transparent` top and bottom).
- **`.lg-flow-band-deep`:** Feathered deeper horizon wash (`rgba(4, 14, 26, 0.58–0.62)` fading cleanly top and bottom).
- **`.lg-flow-band-footer-lead`:** Bottom blend guiding `#contact` smoothly into the `#030e19` footer canvas.

Zero new npm dependencies, zero heavy blur/filter animation cost, and 100% compatible with `prefers-reduced-motion`.
