# Lifeline Grid — React Rendering Optimisation

**Date:** 2026-12-31

## Observations & Architecture Notes
- **Zero speculative memoization:** Followed an evidence-based policy — no blind `useMemo` / `useCallback` wrappers were added where no measurable re-render bottleneck occurred.
- **Zero interval-driven hero text re-renders:** Replacing `HyperText` (`setInterval` + `useState` scrambling) with pure CSS `AnimatedText` (`lg-breath`) permanently eliminated per-frame React state updates on the landing page.
- **Modular route splitting:** Existing `React.lazy` + `Suspense` splits keep heavy dashboards (`AdminDashboardPage`, `DispatcherDashboardPage`, `HospitalDashboardPage`, `ClinicianDashboardPage`, `AmbulanceDashboardPage`, `PatientDashboardPage`) and 3D viewers (`three.module`, `maplibre-gl`) out of the initial public landing chunk.
- **Removed unused route chunk:** Removing `/style-guide` (`StyleGuidePage`) from [AppRouter.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/routes/AppRouter.tsx) trims route table overhead while keeping design tokens intact.
- **Memory footprint:** Measured `usedJSHeapSize` on `/` dropped from **23 MB** to **21 MB** (`-8.7%`) after WebP migration and transition cleanup.
- **StrictMode dev double-mount note:** The `×2` mount requests observed on Vite dev server (`GET /api/v1/health/ready`, `GET /api/v1/public/stats`, `GET /api/v1/auth/me`) reflect React 19 StrictMode dev double-invocation; production builds mount once.
