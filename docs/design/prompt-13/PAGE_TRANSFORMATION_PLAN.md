# Prompt 13 — Page Transformation Plan

1. **`tokens.css` & `index.css`:** Add full semantic tokens, shadows, subtle `lg-fade-in` utility, and keep strict `prefers-reduced-motion`.
2. **New UI primitives:** `KpiCard`, `SectionHeader`, `EmptyState`, `ErrorBanner`, `DataBarChart`.
3. **`AppHeader.tsx` & `AppFooter.tsx`:** Refined sticky navy topbar with `Emergency Intake` quick action + clean multi-column footer with prominent `112`/`108` disclaimer.
4. **`LandingPage.tsx`:** Transform into flagship product showcase — Midnight Navy hero (*"One connected response. Every critical decision visible."*), `112`/`108` call strip, 5-step architectural ecosystem visual, live backend health band, 8-capability overview grid, upgraded 6 role portals, and public-safe Tricity map card.
5. **`WorkspaceShellPage.tsx`:** Refined role-accented workspace header, subtle enter transition, polished mobile drawer & read-model snapshot styling.
6. **`TricityCommandCentre.tsx` & `TricityOperationsMap.tsx`:** Group KPIs with `KpiCard`, add real DB-backed `DataBarChart` visualizations (**Fleet Readiness Breakdown** and **District Reserve vs Verified Units**), elevate legend/controls/detail drawer clarity while preserving `SIMULATED LOCATION` and `SIMULATED ETA`.
7. **Verification:** Build, typecheck, backend tests (`67/67`), Playwright E2E + responsive screenshots (`375`, `768`, `1280`, `1440`) + `axe-core`, visual screenshot inspection, and `PROMPT_13_FINAL_REPORT.md`.
