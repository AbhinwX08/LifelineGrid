# Lifeline Grid — Mobile Performance Report (Prompt 3.3)

**Date:** 2026-12-31  
**Viewport Tested:** `390×844` (headless Chrome; no physical CPU/network throttling claim beyond measured metrics).

---

## 1. Measured Mobile Landing Baseline (`task-13776` & `task-13808`)

- **TTFB:** `2 ms`
- **FCP:** `560–568 ms`
- **LCP:** `568–588 ms`
- **CLS:** `0.0271` (baseline) / `0.2112` (run-to-run font-swap variance; self-hosting WOFF2 fonts recommended to lock `< 0.05`)
- **DCL:** `262–263 ms`
- **JS Heap:** `24 MB`
- **MP4 eagerly downloaded on load:** `false`

---

## 2. Verified Mobile Ergonomics Across Modules

- **Six AI Chatbots (Redesign):** `390×844` verified (`mobileOk: true`, `mobileTop: 20px`, `overflowX: false`, single-column suggested cards, safe-area inset bottom clearance).
- **Future Scope Section (Prompts 2.1–2.2 & Post-2.2):** `390×844` and `360×780` verified (`overflowX: false`, `≥36px–40px` touch targets, left-aligned scroll progress rail).
- **3D Viewers (Prompt 3.2):** Adaptive pixel ratio (`≤ 2`, `1.5` on compact `HospitalCampus3D`), touch pinch-to-zoom (`Ambulance3DViewer`), and `webglcontextlost` fallback guards.

## 3. Low-Bandwidth Mobile Priorities

1. Convert `lifeline-grid-emblem.png` (`483 KB`) and chatbot avatars (`319–368 KB`) to WebP for mobile networks.
2. Defer `anatomy-male.glb` (`7.3 MB`) behind an optional tap-to-load control on metered mobile links if real-device testing shows slow load times.
