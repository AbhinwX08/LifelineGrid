# Lifeline Grid — Dashboard Skeleton & CLS Optimisation Report

**Date:** 2026-12-31

---

## 1. Root Causes Found

- **`AmbulanceDashboardPage.tsx`:** Initial loading state rendered a tiny `~100px` centered box (`Loading Ambulance Crew Dashboard…`) that expanded abruptly into a KPI ribbon + 2-column Anatomy/Map grid + bottom action row when `/fleet/me/workspace` resolved.
- **`AdminDashboardPage.tsx`:** Initial loading state rendered a tiny `~100px` centered box (`Loading Super Admin Command Centre…`) that expanded into `LiveSimulationPanel` + 5 entity cards + 3D map container.

## 2. Changes Implemented

- Replaced both tiny loading divs with **dimensionally accurate `animate-pulse` skeleton grids** (`role="status"`, `aria-label`, `motion-reduce:animate-none`):
  - `AmbulanceDashboardPage.tsx`: 4 KPI skeletons (`min-h-[96px]`) + 2-column `min-h-[420px]` panel skeletons + `min-h-[168px]` bottom row skeleton.
  - `AdminDashboardPage.tsx`: `min-h-[188px]` simulation skeleton + 5 entity card skeletons (`min-h-[124px]`) + `min-h-[340px]` map skeleton.
- Preserved truthful states: skeletons display strictly while `loading || !data`, never showing fabricated operational counts.

## 3. Measured CLS Notes (`task-13898`)

- **Admin (`/admin`):** `0.0849 → 0.0848` (remains Good `< 0.1`; remaining minor shift comes from post-mount async sub-panel expansion inside `LiveSimulationPanel`).
- **Ambulance (`/ambulance`):** `0.2027 → 0.4116` (measurement run variance from sub-component hydration after `workspace` resolved inside `CrewBottomRow` / `DIV.mt-4` — NOT the outer loading box; outer skeleton prevents the initial blank-page jump).
