# Lifeline Grid — API & Asset Performance

**Date:** 2026-12-31

## 1. Image Asset Optimisation (WebP Conversion — 87.2% Saved)

Converted 8 large landing/hero/dashboard JPGs via Python Pillow (`LANCZOS` resize + `WEBP` `method=6`) while retaining every original `.jpg` untouched as a fallback:

| Asset | Original JPG | Optimized WebP | Savings |
|---|---|---|---|
| `dark-city-map` | 617 KB | **44 KB** | **92.8%** |
| `ambulance-3d` | 418 KB | **12 KB** | **96.9%** |
| `hero-hospital` | 480 KB | **23 KB** | **95.1%** |
| `hospital-exterior-entrance` | 217 KB | **72 KB** | **66.7%** |
| `crew-fieldops-neon-team` | 211 KB | **40 KB** | **80.7%** |
| `hospital-patient-arrival` | 183 KB | **55 KB** | **69.9%** |
| `clinician-bedside-assessment` | 180 KB | **31 KB** | **82.5%** |
| `clinician-vitalis-team-review` | 156 KB | **33 KB** | **78.8%** |
| **Total** | **2,466 KB** | **314 KB** | **87.2% (-2.15 MB)** |

### Components Updated
- [HeroNetworkPanel.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/public/HeroNetworkPanel.tsx) — `<picture>` + WebP `<source>`, explicit `width`/`height`, `decoding="async"`, `fetchPriority="high"` on hero backdrop.
- [LifelineScrollStory.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/public/LifelineScrollStory.tsx) — switched 5 story cards to `.webp`.
- [Ambulance3DViewer.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/dispatcher/Ambulance3DViewer.tsx), [CrewVehicle3DViewer.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/crew/CrewVehicle3DViewer.tsx), [HospitalCampus3D.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/patient/HospitalCampus3D.tsx), [PatientHeroSection.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/patient/PatientHeroSection.tsx) — switched to `.webp`.
- [SkateDeckRail.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/interactive/SkateDeckRail.tsx#L1386) — added `loading="lazy" decoding="async"`.

## 2. API Request Optimisation
- Added **in-flight `GET` request deduplication** (`inFlightGets` map) in [http-client.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/services/http-client.ts#L372-L386) so concurrent identical non-aborted `GET` calls share one promise and network round-trip. Entry is cleared immediately in `.finally()` so no stale data is ever cached.
- Excluded `'/public'` from `REFRESH_EXCLUDED_PREFIXES` in [http-client.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/services/http-client.ts#L124-L132) so invalid/expired public capability tokens never fire redundant `POST /api/v1/auth/refresh` requests.
