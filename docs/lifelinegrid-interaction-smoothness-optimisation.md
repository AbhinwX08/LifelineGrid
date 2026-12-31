# Lifeline Grid — Interaction Smoothness Optimisation

**Date:** 2026-12-31

## Changes Applied

Replaced broad `transition-all` declarations with explicit, GPU-friendly transition property lists across high-interaction shared components to prevent unnecessary style/layout recalculation on hover, focus, and state switches:

1. [KpiCard.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/ui/KpiCard.tsx#L38) → `transition-[border-color,box-shadow,background-color] duration-150`
2. [bottom-nav-bar.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/ui/bottom-nav-bar.tsx#L91) → `transition-[background-color,border-color,color,box-shadow] duration-200`
3. [mg-hire-process.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/ui/mg-hire-process.tsx#L132) → `transition-[border-color,background-color,box-shadow] duration-200`
4. [DataBarChart.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/ui/DataBarChart.tsx#L74) → `transition-[width,background-color] duration-300`
5. [LiveSimulationPanel.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/simulation/LiveSimulationPanel.tsx#L74) → `transition-[transform,opacity,background-color,border-color,box-shadow] duration-150`
6. [SystemStatusCentre.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/admin/status-centre/SystemStatusCentre.tsx#L137) (2 instances) → `transition-[border-color,background-color,box-shadow] duration-150`
7. [ClinicianReviewPanel.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/clinician/ClinicianReviewPanel.tsx#L664) (2 instances) → `transition-[filter,opacity] duration-150`
8. [AccountDetailsPanel.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/auth/AccountDetailsPanel.tsx#L28) (2 instances) → `transition-[border-color,box-shadow] duration-200` and `transition-[filter,transform] duration-150`

## Preserved Animations & Accessibility
- Approved `AnimatedText` breathing variable-weight wave (`lg-breath`) on both hero headings is preserved intact.
- Verified with Playwright `reducedMotion: 'reduce'`: computed `animationName` on `.lg-breath-char` is **`none`**.
- Hero summary cards remain hover-flicker-free (`HeroNetworkPanel.tsx`).
- Remaining 18 `transition-all` occurrences reside in lower-frequency sub-components and can be migrated incrementally if profiling flags them.
