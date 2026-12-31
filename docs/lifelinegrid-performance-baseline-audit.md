# Lifeline Grid — Performance Baseline Audit (Prompt 3.3)

**Date:** 2026-12-31  
**Environment:** Live Google Chrome (`Playwright`, headless) against `http://127.0.0.1:5173` (Vite dev server) proxied to Express 5 (`127.0.0.1:4000`) + PostgreSQL 16.4 + PostGIS 3.4.3 + Redis.  
**Important Measurement Note:** Dev-server transfer sizes and request counts include unminified ES module graphs (`90–183` requests). Production build sizes are measured separately from `vite build` output.

---

## 1. Live Baseline Core Web Vitals (`task-13776`)

| Page / Route | Viewport | TTFB (ms) | FCP (ms) | LCP (ms) | CLS | DCL (ms) | Load (ms) | Requests | Transfer (KB) | DOM Nodes | JS Heap (MB) | MP4 Eager? |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Landing (`/`) | `1440×900` | `1` | `688` | `764` | **`0.3477`** | `304` | `307` | `102` | `10,702` | `2,264` | `28` | `false` |
| Landing (`/`) | `390×844` | `2` | `568` | `568` | `0.0271` | `262` | `264` | `90` | `9,181` | `2,272` | `24` | `false` |
| Patient (`/patient`) | `1440×900` | `1` | `128` | `500` | `0.0099` | `78` | `80` | `161` | `6,602` | `859` | `49` | `false` |
| Dispatcher (`/dispatcher`) | `1440×900` | `2` | `88` | `436` | `0.0212` | `50` | `52` | `183` | `11,660` | `929` | `66` | `false` |
| Ambulance (`/ambulance`) | `1440×900` | `2` | `120` | `492` | **`0.2027`** | `84` | `86` | `159` | `18,062` | `663` | `92` | `false` |
| Hospital (`/hospital`) | `1440×900` | `1` | `128` | `680` | `0.0296` | `79` | `81` | `162` | `5,471` | `738` | `64` | `false` |
| Clinician (`/clinician`) | `1440×900` | `1` | `116` | `584` | `0.0229` | `79` | `81` | `152` | `12,455` | `868` | `84` | `false` |
| Admin (`/admin`) | `1440×900` | `2` | `116` | `640` | **`0.0849`** | `79` | `81` | `173` | `8,727` | `857` | `46` | `false` |

---

## 2. Prioritised Bottlenecks Discovered

1. **P0 — Oversized Public Assets:** `lifeline-grid-simulation.mp4` (`15 MB`), `anatomy-male.glb` (`7.3 MB`), `lifeline-grid-lockup-official.png` (`1.1 MB`), `hospital-thumb.jpg` (`690 KB`), `dark-city-map.jpg` (`617 KB`), `lifeline-grid-emblem.png` (`483 KB`).
2. **P0 — Modal Video Eager Preload:** `PlatformSimulationModal.tsx` used `preload="auto"`, triggering full `15 MB` video buffering on modal open.
3. **P1 — CLS on Landing, Ambulance & Admin:** Traced via `PerformanceObserver` (`layout-shift`):
   - **Landing (`/`):** `HyperText` scramble width jitter + `MarkerText`/SVG font-swap shifts (`t = 635–837ms`).
   - **Ambulance (`/ambulance`):** Async content expansion in top action row (`DIV.mt-4`, `0.1111`–`0.2027`).
   - **Admin (`/admin`):** Async panel population (`SECTION.lg-admin-panel-glow`, `0.0817`–`0.0849`).
4. **P1 — Heavy Initial Transfer on `/ambulance` & `/clinician`:** Driven by `anatomy-male.glb` (`7.3 MB`) and lazy Three.js/MapLibre chunks.
5. **P2 — No Express Wire Compression:** JSON overview/map responses (`99.6–157 KB`) are sent uncompressed locally.
