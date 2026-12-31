# Lifeline Grid — 3D Performance Report (Prompt 3.2)

**Date:** 2026-12-31  
**Note on Measurements:** Bundle and asset sizes are measured directly from Vite production build output (`task-13745`) and filesystem `ls -lh`. Hardware GPU FPS counters are **not claimed** because headless Chromium runs without physical GPU profiling hardware.

---

## 1. Real Measured Bundle & Asset Sizes (`vite build` — `4.24s`)

| Chunk / Asset | Raw Size | Gzipped | Loading Strategy |
|---|---:|---:|---|
| `maplibre-gl-*.js` | `1,045.55 kB` | `278.32 kB` | Lazy (`loadMapLibre()`) |
| `three.module-*.js` | `629.17 kB` | `159.00 kB` | Lazy code-split |
| `gltfLoader-*.js` | `73.62 kB` | `21.51 kB` | Lazy shared loader |
| `Hospital3DScene-*.js` | `39.24 kB` | `13.19 kB` | Lazy |
| `HospitalCampus3D-*.js` | `25.55 kB` | `9.44 kB` | Lazy |
| `webglLifecycle-*.js` | `0.60 kB` | `0.30 kB` | Shared utility |
| `anatomy-male.glb` | `7.3 MB` | — | Cached (`loadGltfCached`) |
| `ambulance.glb` | `382 KB` | — | Cached (`loadGltfCached`) |

## 2. Optimisations Verified & Applied

- **Hidden-tab rendering skipped (`3D-PERF-01` & `webglLifecycle.ts`):** All 6 Three.js dashboard scenes now skip `renderer.render()` when `document.hidden === true` (and `HospitalCampus3D` also pauses via `IntersectionObserver`).
- **Adaptive pixel ratio:** All 6 scenes cap DPR via `Math.min(window.devicePixelRatio || 1, 2)` (and `1.5` on compact `HospitalCampus3D`).
- **Shared GLTF promise caching:** `gltfLoader.ts` deduplicates `anatomy-male.glb` and `ambulance.glb` across mounts with `MeshoptDecoder` enabled.
- **Reduced motion:** All 6 Three.js scenes and `map3dCore.ts` (`animDuration`) respect `prefers-reduced-motion: reduce`.

## 3. Known Limitations

- Physical GPU frame-time profiling across low-end Android/iOS hardware was **not performed** in this headless environment.
- `anatomy-male.glb` (`7.3 MB`) remains the single largest runtime download on `/ambulance` and `/clinician`.
