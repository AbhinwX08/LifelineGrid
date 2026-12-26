# PERFORMANCE AND BUILD AUDIT

**Date:** 2026-12-26  
**Build Tooling:** TypeScript `5.8.3`, Vite `6.4.6`, Tailwind CSS `v4` (`@tailwindcss/vite`).

---

## 1. Fresh Production Build Measurements (`npm run build`)

- **Backend build (`tsc -p tsconfig.build.json`):** Clean exit `0`.
- **Frontend build (`tsc -b && vite build`):** Clean exit `0` — **`2211` modules transformed in `2.21s`**, **zero Vite chunk-size warnings** (`LG-014` resolved).

### Top JavaScript Chunks (`frontend/dist/assets/`)

| Chunk | Size (Raw) | Role |
|---|---:|---|
| `react-vendor-*.js` | `258K` | React, React DOM, React Router (`manualChunks`) |
| `motion-vendor-*.js` | `164K` | Framer Motion (`manualChunks`) |
| `DispatcherDashboardPage-*.js` | `120K` | Lazy dashboard chunk |
| `index-*.js` | **`102K`** | Main entry chunk (**down from `536K`**, `-81%`) |
| `ClinicianDashboardPage-*.js` | `77K` | Lazy dashboard chunk |
| `AmbulanceDashboardPage-*.js` | `75K` | Lazy dashboard chunk |
| `HospitalDashboardPage-*.js` | `73K` | Lazy dashboard chunk |
| `AdminDashboardPage-*.js` | `59K` | Lazy dashboard chunk |
| `PatientDashboardPage-*.js` | `55K` | Lazy dashboard chunk |
| `icons-vendor-*.js` | `46K` | Lucide icons (`manualChunks`) |
| `FrostedClinicalFolder-*.js` | `22K` | Lazy interaction chunk |
| `TrustnetPassportPanel-*.js` | `20K` | Lazy shared panel |
| `LoginPage-*.js` | `16K` | Lazy auth page |
| `PeakChart-*.js` | `15K` | Lazy canvas chart |
| Main CSS (`index-*.css`) | `107.45 kB` (`18.72 kB` gzip) | Centralized + Tailwind CSS |

---

## 2. Static Media Assets (`FA-008`, **P2**)

Four un-transcoded JPEGs in `frontend/public/assets/` total **`2,205 KB` (`2.2 MB`)**:

| File | Current Size |
|---|---:|
| `frontend/public/assets/patient/hospital-thumb.jpg` | `690K` |
| `frontend/public/assets/dispatcher/dark-city-map.jpg` | `617K` |
| `frontend/public/assets/patient/hero-hospital.jpg` | `480K` |
| `frontend/public/assets/dispatcher/ambulance-3d.jpg` | `418K` |

**Recommendation:** Transcode to responsive WebP/AVIF (`< 120 KB` each, preserving aspect ratios and visual quality) to cut initial hero/dashboard image payload by ~75–85%.

---

## 3. Observed Local Runtime Timings

- **Workspace E2E Load Time (`pilot-uat.spec.ts` `[PILOT_WORKSPACE_LOAD_MS]` on `http://localhost:4000`):** `patient: 1296ms`, `dispatcher: 1028ms`, `ambulance: 978ms`, `hospital: 487ms`, `clinician: 985ms`, `admin: 974ms`.
- **Database Health Probe Latency (embedded PGlite):** `3ms`.
- **Polling intervals:** `25s–30s` HTTP fallback (`60s` when SSE is `LIVE CONNECTION`); clean `AbortController` + `clearInterval` cleanup on unmount.
- **Note:** Local single-origin PGlite timings do **not** establish production-scale multi-user PostgreSQL throughput; load testing (`k6`/Locust) belongs to pre-production (`FA-016`/`FA-018`).
