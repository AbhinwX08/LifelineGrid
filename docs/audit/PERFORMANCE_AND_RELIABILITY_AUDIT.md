# Performance & Reliability Audit — LifelineGrid

**Audit Date:** 2026-12-28 (IST)

## 1. Production Build Bundle Metrics (`vite build` — 4.69s)

| Chunk | Raw Size | Gzip Size | Notes |
|---|---|---|---|
| `index.js` (core app) | `178.35 kB` | `54.76 kB` | Fast initial load |
| `react-vendor.js` | `263.91 kB` | `83.79 kB` | Lazy/shared vendor chunk |
| `motion-vendor.js` | `160.36 kB` | `56.54 kB` | Shared animation chunk |
| `PatientDashboardPage.js` | `147.84 kB` | `46.47 kB` | Includes `ClothGallery`, `AiOrchestrationOrbit`, 3-level IA |
| `DispatcherDashboardPage.js` | `126.46 kB` | `27.63 kB` | Route-split |
| `HospitalDashboardPage.js` | `87.56 kB` | `19.30 kB` | Route-split |
| `ClinicianDashboardPage.js` | `84.77 kB` | `19.34 kB` | Route-split |
| `AmbulanceDashboardPage.js` | `76.54 kB` | `17.17 kB` | Route-split |
| `AdminDashboardPage.js` | `69.32 kB` | `17.55 kB` | Route-split |
| `HospitalCampus3D.js` | `595.51 kB` | `153.14 kB` | **>500 kB warning** (lazy-loaded on Patient hero only) |
| `maplibre-gl.js` | `1,045.55 kB` | `278.32 kB` | **>500 kB warning** (lazy-loaded on map views only) |
| `index.css` | `152.60 kB` | `27.25 kB` | Tailwind v4 + Inter variable font CSS |

## 2. Live Runtime Response & Navigation Measurements
- `/api/v1/health/ready` DB latency: `18–20 ms` (PostgreSQL + PostGIS)
- Authenticated dashboard login → full render in Chromium: `3.58s – 3.83s` across all 6 dashboards (includes `/login` load, authentication roundtrip, and `1.8s` settle window).
- Hospital photos extracted from PDF were web-optimized to **≤960px JPEG (quality 86)** (`11 KB – 186 KB` per image; `3.9 MB` total across 19 files).

## 3. Reliability Controls Verified
- **PostgreSQL + PostGIS** healthy with `21` applied migrations.
- **Redis Pub/Sub** healthy for cross-instance SSE distribution, with local in-memory and `30s` polling fallback.
- **Redis-backed rate limiting** active across instances.
- **React ErrorBoundary** wraps 3D/dashboard subtrees (`CampusErrorBoundary` + global error boundary).
- **WebGL2 fallback** implemented in `ClothGallery` (plain scrollable gallery if WebGL2 unavailable or context lost).
- **Portaled `PatientDetailDrawer`** eliminates `backdrop-filter` scroll-lock bugs.
- **Strict cleanup**: `IntersectionObserver`, `ResizeObserver`, animation frames, WebGL textures/VAOs, and SSE subscriptions are disposed on unmount.

## 4. Bottlenecks & Optimization Opportunities
- **P2:** Further isolate `three` vendor chunk or defer `HospitalCampus3D` mount until idle / intersection on low-end mobile devices.
- **P2:** `maplibre-gl` remains large (`1.04 MB` raw); acceptable while lazy-loaded on map views, monitor on slow 3G.
- **P3:** Run Lighthouse CI against a production preview build to capture formal LCP/INP/CLS lab scores.
