# Lifeline Grid — Issue 3 Defect & Resolution Register (Prompt 3.4)

**Date:** 2026-12-31

---

| Defect ID | Severity | Module | Root Cause | Fix Applied | Status |
|---|---|---|---|---|---|
| `SEC-API-01` | Medium | `backend/src/app.ts` | Only 4 route prefixes set `Cache-Control: no-store` | Applied `no-store` / `no-cache` to all non-public `/api/v1/*` routes | **FIXED & VERIFIED** |
| `SEC-API-02` | Low | `backend/src/app.ts` | `X-Request-Id` not in CORS `exposedHeaders` | Added `X-Request-Id` to `exposedHeaders` | **FIXED & VERIFIED** |
| `PERF-API-01` | Medium | `command-centre.service.ts` | Per-row correlated SQL subqueries (`5×H`, `1×M`) | Replaced with pre-aggregated `LEFT JOIN` subqueries (`fc_agg`, `rr_agg`, `me_agg`) | **FIXED & VERIFIED** |
| `3D-REL-01..04` | Medium | 4 Three.js viewers | Missing `webglcontextlost`/`restored` & hidden-tab guards | Created shared `webglLifecycle.ts` and wired into all 4 viewers | **FIXED & VERIFIED** |
| `3D-PERF-01` | Low | `hospital-3d/sceneController.ts` | Rendered frames while tab hidden | Added `document.hidden` early return inside `tick()` | **FIXED & VERIFIED** |
| `PERF-VID-01` | Medium | `PlatformSimulationModal.tsx` | `preload="auto"` buffered `15 MB` video eagerly on modal open | Switched to `preload="metadata"` | **FIXED & VERIFIED** |
| `PERF-CLS-01` | Low | `hyper-text.tsx` | Character scramble resized layout box | Added invisible static sizing clone | **FIXED & VERIFIED** |
| `PERF-EXP-01` | Low | `frontend/index.html` | Async font `media="print"` preload raised mobile CLS | Reverted to `preconnect` + `display=swap` based on live data | **REVERTED (CLEAN)** |
| `LIM-ASSET-01` | Low | `haven-avatar.png` | Portrait not yet uploaded | Clean `HV` emblem fallback active | **OPEN (ASSET PENDING)** |
| `LIM-GLB-01` | Low | `anatomy-male.glb` (`7.3 MB`) | Authoring source unavailable for decimation | Cached once via `loadGltfCached()` + `MeshoptDecoder` | **OPEN (NON-CRITICAL)** |
