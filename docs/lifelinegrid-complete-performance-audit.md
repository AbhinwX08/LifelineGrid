# Lifeline Grid — Complete Performance Audit

**Date:** 2026-12-31  
**Environment:** Vite dev server (`http://127.0.0.1:5173/`) + Express/PostgreSQL backend (`http://127.0.0.1:4000/`)  
**Tooling:** Headless Chrome via Playwright, grep/static audit across `frontend/src/`, Python Pillow asset audit

---

## 1. Key Findings Identified (Evidence-Based)

| Category | Measured Finding | Impact | Action Taken |
|---|---|---|---|
| **Large Raster Assets** | 8 landing/hero JPGs totalled **2,466 KB** (`dark-city-map.jpg` 617 KB, `hero-hospital.jpg` 480 KB, `ambulance-3d.jpg` 418 KB, 5 story JPGs totalling 951 KB) | Slow image decode & heavy network payload on `/`, `/patient`, `/dispatcher`, `/ambulance` | Converted all 8 to WebP (`314 KB` total, **87.2% smaller**) and switched components to `<picture>` / `.webp` |
| **Missing Lazy Load** | 1 `<img>` without `loading="lazy"` (`SkateDeckRail.tsx:1386`) | Unnecessary eager download of offscreen deck images | Added `loading="lazy" decoding="async"` |
| **Layout-Thrashing CSS Transitions** | **29** `transition-all` declarations across shared UI & dashboard components | Browser tracks layout properties on hover/active instead of GPU-composited properties | Replaced **11** high-traffic declarations across 8 shared components with explicit property lists |
| **Concurrent Duplicate GETs** | On initial mount, `GET /api/v1/health/ready` (×2), `GET /api/v1/public/stats` (×2), and `GET /api/v1/auth/me` (×2) fired concurrently | Redundant round-trips | Added in-flight `GET` request deduplication (`inFlightGets`) in `http-client.ts` |
| **Unnecessary Auth Refresh on `/public/*`** | `REFRESH_EXCLUDED_PREFIXES` lacked `'/public'` | Invalid family tracking tokens (`401`) triggered redundant `POST /api/v1/auth/refresh` | Added `'/public'` to `REFRESH_EXCLUDED_PREFIXES` (completed in previous step) |
| **Glass/Blur Surface Density** | **81** `backdrop-blur` / `backdrop-filter` declarations across `frontend/src/` | Potential GPU cost on dense mobile scrolling | Catalogued for future selective tuning; left sticky header/modals visually intact |

## 2. Largest Remaining Assets (Unmodified)
- `frontend/public/assets/brand/lifeline-grid-simulation.mp4` (`15 MB` — owner-supplied video, lazy inside modal)
- `frontend/public/models/anatomy/anatomy-male.glb` (`7.3 MB` — lazy 3D asset)
- `frontend/public/assets/brand/lifeline-grid-emblem.png` (`483 KB` — fallback for `<source type="image/webp">` `97 KB`)
- `frontend/public/assets/brand/lifeline-grid-lockup-official.webp` (`221 KB`)
- `frontend/public/models/ambulance/ambulance.glb` (`382 KB` — lazy 3D asset)

## 3. Contact Section Update (Same Pass)
- Updated `CONTACT_CONFIG.email` in [ContactSection.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/public/ContactSection.tsx) to **`lifelinegridsupport@gmail.com`** (clickable `mailto:` link) and removed the red `ACTIVE EMERGENCY NOTICE` warning card inside `Project Contact Information` as requested.
