# Lifeline Grid — 3D Architecture Audit (Prompt 3.2)

**Date:** 2026-12-31  
**3D Stack:** Three.js (`three` `0.188.0`) + `GLTFLoader` (`EXT_meshopt_compression` via `MeshoptDecoder`) + MapLibre GL (`maplibre-gl` `6.23.1`) with lazy code-split chunks (`loadMapLibre()`, `loadGltfCached()`).

---

## 1. Scene & Component Inventory

| Scene / Component | Dashboard | Engine / Asset | Status |
|---|---|---|---|
| `Hospital3DScene.tsx` + `hospital-3d/sceneController.ts` | `/hospital` | Three.js procedural multi-floor hospital interior/exterior | **Active** (cutaway, dept trim, hover/select, `webglcontextlost` + `document.hidden` pause) |
| `HospitalCampus3D.tsx` + `hospitalCampusBuilder.ts` | `/patient` | Three.js procedural campus | **Active** (`IntersectionObserver`, `visibilitychange`, `webglcontextlost`, reduced-motion) |
| `ClinicianBodySystemVisual.tsx` | `/clinician` | Three.js + `anatomy-male.glb` (`7.3 MB`) | **Active — Hardened** (added `attachWebglLifecycleGuards`) |
| `PatientAnatomy3DViewer.tsx` | `/ambulance` | Three.js + `anatomy-male.glb` (`7.3 MB`) | **Active — Hardened** (added `attachWebglLifecycleGuards`) |
| `CrewVehicle3DViewer.tsx` | `/ambulance` | Three.js + `ambulance.glb` (`382 KB`) | **Active — Hardened** (added `attachWebglLifecycleGuards`) |
| `Ambulance3DViewer.tsx` | `/dispatcher` | Three.js + `ambulance.glb` (`382 KB`) | **Active — Hardened** (added `attachWebglLifecycleGuards`) |
| `map3dCore.ts` + `Map3DControls.tsx` | All map views | MapLibre GL 3D vector extrusions (`fill-extrusion`) | **Active** (shared worker, lazy chunk, reduced-motion `animDuration`) |
| `cloth-gallery.tsx` | UI primitive | Three.js/Canvas with `webglcontextlost` | **Active** |

---

## 2. Asset Inventory

- `frontend/public/models/anatomy/anatomy-male.glb` — **`7.3 MB`** (cached once via `loadGltfCached()` with `MeshoptDecoder`).
- `frontend/public/models/ambulance/ambulance.glb` — **`382 KB`** (cached once via `loadGltfCached()`).

---

## 3. Architectural Weaknesses Found & Fixed

- **`3D-REL-01`–`04` (Missing WebGL context-loss & hidden-tab guards):** `ClinicianBodySystemVisual.tsx`, `PatientAnatomy3DViewer.tsx`, `CrewVehicle3DViewer.tsx`, and `Ambulance3DViewer.tsx` previously lacked `webglcontextlost` / `webglcontextrestored` handling and `visibilitychange` frame skipping. Added shared helper `frontend/src/components/shared/webglLifecycle.ts` and wired it into all 4 viewers.
- **`3D-PERF-01` (Hidden-tab GPU work in Hospital 3D scene):** Added `document.hidden` frame skip in `hospital-3d/sceneController.ts`.
