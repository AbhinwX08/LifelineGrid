# 05 — API Security & Performance Remediation

- **Fresh live compression test (`http://127.0.0.1:4000`):**
  - `GET /api/v1/public-stats/overview` (`identity`): **`112,665 B` (`200`)**
  - `GET /api/v1/public-stats/overview` (`gzip`): **`6,068 B` (`-94.6%`, `200`)**
  - `GET /api/v1/public-stats/overview` (`br`): **`5,015 B` (`-95.5%`, `200`)**
  - `GET /api/v1/missions` (`Accept-Encoding: br`): **`401 Unauthorized`**, **`Cache-Control: no-store`**, **NOT compressed** (BREACH-safe).
- **WebGL lifecycle:** `frontend/src/components/shared/webglLifecycle.ts` preserved and tested (`webgl-lifecycle.test.ts`).
- **Asset optimisation:** Now **8 PNG assets + 8 WebP equivalents** (including newly added `haven-avatar.png` / `haven-avatar.webp`).
- **Font dependencies:** `@fontsource-variable/inter` self-hosted; `DM Sans`, `Manrope`, and `IBM Plex Mono` await owner approval before installing npm packages.
