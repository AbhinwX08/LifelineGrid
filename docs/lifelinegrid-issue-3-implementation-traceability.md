# Lifeline Grid — Issue 3 Implementation Traceability Matrix (Prompt 3.4)

**Date:** 2026-12-31  
**Scope:** Reconciles Prompts **3.1** (API Architecture & Security), **3.2** (3D Experience & WebGL Reliability), and **3.3** (Core Web Vitals & Performance Optimisation) against the actual live repository and runtime evidence.

---

| Requirement ID | Prompt | Requirement | Implementation / Files | Evidence | Status |
|---|---|---|---|---|---|
| `P31-01` | 3.1 | Route & API inventory verified | `26` Express 5 route modules (~`274` handlers) under `backend/src/modules/` | `lifelinegrid-api-architecture-audit.md` | **PASS** |
| `P31-02` | 3.1 | Universal `Cache-Control: no-store` on non-public `/api/v1/*` | `backend/src/app.ts` | `prompt31-api-hardening.test.ts` + live benchmark | **PASS** |
| `P31-03` | 3.1 | Correlation ID (`X-Request-Id`) CORS exposure | `backend/src/app.ts` | `prompt31-api-hardening.test.ts` | **PASS** |
| `P31-04` | 3.1 | Eliminate correlated subqueries in Command Centre map | `backend/src/modules/command-centre/command-centre.service.ts` | `command-centre.test.ts` + live benchmark | **PASS** |
| `P31-05` | 3.1 | Complete OpenAPI 3.1 spec across all 26 modules | Legacy `docs/api/openapi-missions.yaml` only | Documented gap | **PARTIALLY PASSED** |
| `P31-06` | 3.1 | Live external OSRM / ABDM / e-RaktKosh / EHR / SMS adapters | Unconfigured in `env.ts` | Honest fallback active | **BLOCKED** |
| `P32-01` | 3.2 | Inventory all Three.js & MapLibre GL 3D scenes | `6` Three.js viewers + `map3dCore.ts` | `lifelinegrid-3d-architecture-audit.md` | **PASS** |
| `P32-02` | 3.2 | Shared WebGL context-loss & hidden-tab guards | `frontend/src/components/shared/webglLifecycle.ts` + 4 viewers | `webgl-lifecycle.test.ts` + live Chrome `verify_3d_live.mjs` | **PASS** |
| `P32-03` | 3.2 | Hospital 3D hidden-tab frame skip | `frontend/src/components/hospital/hospital-3d/sceneController.ts` | Live Chrome `verify_3d_live.mjs` | **PASS** |
| `P32-04` | 3.2 | Decimate `anatomy-male.glb` (`7.3 MB`) | Cached via `loadGltfCached()` + `MeshoptDecoder` | Requires authoring source files | **PARTIALLY PASSED** |
| `P32-05` | 3.2 | Physical mobile/low-end GPU FPS counters | Headless Chromium only | Honest limitation disclosed | **NOT TESTED** |
| `P33-01` | 3.3 | Live CWV baseline across Landing + 6 dashboards | `scratch/bench_cwv_33.mjs` (`task-13776`, `task-13808`) | `TTFB 1–6 ms`, `FCP 88–692 ms`, `LCP 404–764 ms` | **PASS** |
| `P33-02` | 3.3 | Defer simulation video (`preload="metadata"`) | `frontend/src/components/public/about/PlatformSimulationModal.tsx` | `mp4Loaded: false` on all 8 views | **PASS** |
| `P33-03` | 3.3 | Lock `HyperText` scramble dimensions | `frontend/src/components/ui/hyper-text.tsx` | Static invisible sizing clone | **PASS** |
| `P33-04` | 3.3 | CLS `< 0.1` across all 8 views | Good on 5/6 dashboards; font-swap variance on Landing & Ambulance async row | Documented in `lifelinegrid-core-web-vitals-optimisation.md` | **PARTIALLY PASSED** |
| `P33-05` | 3.3 | Self-host WOFF2 fonts & WebP image conversion | Not executed (zero unapproved asset replacement) | Deferred recommendation | **NOT IMPLEMENTED** |
| `P33-06` | 3.3 | Reverse-proxy `gzip`/`Brotli` wire compression | Not enabled in Express dev server | Infra recommendation | **NOT IMPLEMENTED** |
