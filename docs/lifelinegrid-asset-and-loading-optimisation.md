# Lifeline Grid — Asset & Loading Optimisation Report (Prompt 3.3)

**Date:** 2026-12-31

---

## 1. Largest Public Assets Audit (`frontend/public/`)

| Asset | Size | Where Used | Optimisation Status |
|---|---:|---|---|
| `assets/brand/lifeline-grid-simulation.mp4` | `15 MB` | `PlatformSimulationModal.tsx` (only when modal opened) | **Optimised:** `mp4Loaded: false` on initial page load + changed `preload="auto"` → `preload="metadata"` |
| `models/anatomy/anatomy-male.glb` | `7.3 MB` | `/ambulance`, `/clinician` | **Cached:** shared `loadGltfCached()` + `MeshoptDecoder`; decimation requires original source file |
| `assets/brand/lifeline-grid-lockup-official.png` | `1.1 MB` | Brand lockup | **Candidate:** convert to WebP/AVIF (target `< 120 KB`) when image pipeline approved |
| `assets/patient/hospital-thumb.jpg` | `690 KB` | Patient cards | **Candidate:** resize/compress to WebP (`< 100 KB`) |
| `assets/dispatcher/dark-city-map.jpg` | `617 KB` | Dispatcher fallback | **Candidate:** compress to WebP (`< 120 KB`) |
| `assets/brand/lifeline-grid-emblem.png` | `483 KB` | Favicon + `LifelineLogo` (`32–42px`) | **Candidate:** export crisp `128×128` PNG/WebP (`< 25 KB`) for huge favicon/header savings |
| `assets/patient/hero-hospital.jpg` | `480 KB` | Patient hero | **Candidate:** compress to WebP (`< 120 KB`) |
| `models/ambulance/ambulance.glb` | `382 KB` | `/ambulance`, `/dispatcher` | **Cached:** shared `loadGltfCached()` |
| `assets/chatbot-avatars/*.png` (`5` files) | `319–368 KB` each | 5 authenticated dashboards | **Candidate:** convert `512×512` PNGs to WebP (`~35–60 KB` each, preserving crisp portraits) |

---

## 2. Asset Policy Honoured

- **Zero unapproved asset deletion or lossy replacement** of official brand logos, supplied chatbot portraits, or user-provided simulation video (`lifeline-grid-simulation.mp4`).
- `LifelineLogo` already uses `decoding="async"` and explicit `width`/`height` attributes.
