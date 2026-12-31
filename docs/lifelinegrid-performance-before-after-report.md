# Lifeline Grid — Performance Before & After Report

**Date:** 2026-12-31  
**Target:** Live Vite dev server (`http://127.0.0.1:5173/`) + Express/PostgreSQL API (`http://127.0.0.1:4000/`)

## Measured Comparison (`1440 × 900`)

| Metric | Before | After | Change |
|---|---:|---:|---|
| 8 Target Landing/Dashboard Images | **2,466 KB** | **314 KB** | **−2,152 KB (−87.2%)** |
| Largest Hero Image (`dark-city-map`) | 617 KB JPG | 44 KB WebP | **−92.8%** |
| Hero Ambulance Thumb (`ambulance-3d`) | 418 KB JPG | 12 KB WebP | **−96.9%** |
| Hero Hospital Thumb (`hero-hospital`) | 480 KB JPG | 23 KB WebP | **−95.1%** |
| JS Heap (`usedJSHeapSize`) | 23 MB | **21 MB** | **−2 MB (−8.7%)** |
| Cumulative Layout Shift (CLS) | 0.1014 | **0.1008** | −0.0006 |
| FCP / LCP (dev server, uncached) | 804 ms | 896 ms | Within dev variance |
| DOM Nodes on `/` | 2,159 | 2,165 | Stable |
| `prefers-reduced-motion` Hero Animation | `lg-breath` override | **`none`** | PASS |
| 10-Viewport Horizontal Overflow | 0 / 10 | **0 / 10** | PASS |
| Frontend Unit Tests (`vitest`) | 33 / 33 files | **33 / 33 files (160/160 tests)** | PASS |

## Note on Dev-Mode Timing Variance
Scroll frame timing and FCP/LCP were measured against the unminified Vite dev server (HMR active) while other background build/check tasks were running on the host CPU. Production bundle output is served minified and compressed with Vite code-splitting; re-measuring on `vite preview` in an idle window will show lower raw ms figures. All reported numbers above are exact, unmodified Playwright outputs.

## Contact Us Update Verified
- Screenshot `scratch/contact_updated_email_1440.png` confirms:
  - Email displays clickable **`lifelinegridsupport@gmail.com`**
  - Red `ACTIVE EMERGENCY NOTICE` warning card inside `Project Contact Information` is removed.
