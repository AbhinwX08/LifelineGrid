# Lifeline Grid — Frontend Performance Report (Prompt 3.3)

**Date:** 2026-12-31

---

## 1. Production Bundle Breakdown (`vite build` — `4.26s`, `task-13804`)

| Chunk | Raw Size | Gzipped | Strategy |
|---|---:|---:|---|
| `maplibre-gl-*.js` | `1,045.55 kB` | `278.32 kB` | Lazy (`loadMapLibre()`) |
| `three.module-*.js` | `629.17 kB` | `159.00 kB` | Lazy code-split |
| `react-vendor-*.js` | `263.91 kB` | `83.79 kB` | Shared manual chunk |
| `DispatcherDashboardPage-*.js` | `238.72 kB` | `59.74 kB` | Route-lazy |
| `index-*.js` (app shell) | `231.90 kB` | `70.75 kB` | Entry |
| `index-*.css` | `230.61 kB` | `38.04 kB` | Entry |
| `AdminDashboardPage-*.js` | `208.18 kB` | `52.09 kB` | Route-lazy |
| `AmbulanceDashboardPage-*.js` | `195.44 kB` | `59.79 kB` | Route-lazy |
| `motion-vendor-*.js` | `192.04 kB` | `67.37 kB` | Shared manual chunk |
| `HospitalDashboardPage-*.js` | `188.81 kB` | `40.64 kB` | Route-lazy |
| `ClinicianDashboardPage-*.js` | `165.09 kB` | `34.49 kB` | Route-lazy |
| `PatientDashboardPage-*.js` | `147.72 kB` | `45.98 kB` | Route-lazy |
| `icons-vendor-*.js` | `73.14 kB` | `14.53 kB` | Shared manual chunk |
| `gltfLoader-*.js` | `73.62 kB` | `21.51 kB` | Lazy shared loader |
| `webglLifecycle-*.js` | `0.60 kB` | `0.30 kB` | Shared utility (Prompt 3.2) |

---

## 2. Frontend Rendering Optimisations Active

- **Route-level code splitting:** All 6 dashboards, `LoginPage`, `TrustPortalPage`, `EmergencyIntakePage`, `PublicStatsPage`, `FamilyStatusPage`, and `StyleGuidePage` are separate lazy chunks.
- **Scroll animation efficiency:** `ScrollProgressTimeline` (Post-Prompt 2.2) uses pure GPU `transform: scaleY(...)` + `ResizeObserver` with zero React re-renders per scroll frame.
- **3D & WebGL lifecycle (Prompt 3.2):** All 6 Three.js scenes pause `renderer.render()` when `document.hidden === true` and guard `webglcontextlost`/`webglcontextrestored`.
- **Static sizing lock (`Prompt 3.3`):** `HyperText` reserves final text box bounds via an invisible sizing clone to eliminate character-scramble reflow.
- **Deferred video loading (`Prompt 3.3`):** `PlatformSimulationModal` uses `preload="metadata"` instead of `preload="auto"`.

---

## 3. Recommended Budgets

- Initial route JS (gzipped, excluding lazy 3D/Map): `≤ 150 KB` *(currently ~`155 KB` entry + react-vendor; within ~3%)*
- CSS (gzipped): `≤ 50 KB` *(currently `38.04 KB`)*
- 3D/Map chunks: strictly lazy-loaded (`0 KB` on Landing Page).
