# Prompt 13 — Component Inventory

## Existing Preserved Components
- `AppHeader.tsx`, `AppFooter.tsx`, `StatusBadge.tsx`, `LoadingState.tsx`, `ErrorBoundary.tsx`
- `ProtectedRoute.tsx`, `MapViewportPlaceholder.tsx`
- `TricityCommandCentre.tsx`, `TricityOperationsMap.tsx`
- `MissionOperationsPanel.tsx`, `RecommendationPanel.tsx`, `DispatcherFamilyRequestsPanel.tsx`, `DispatcherReferralPanel.tsx`, `HospitalIncomingReferralsPanel.tsx`, `OneTapShiftCheckInCard.tsx`, `TrustnetPassportPanel.tsx`, `TrustnetStatusBadge.tsx`, `ReferralStatusBadge.tsx`, `AdminGovernancePanel.tsx`

## New Reusable Design-System Primitives (`frontend/src/components/ui/`)
- `KpiCard.tsx` — Semantic KPI card with tabular numerals, accent tone, optional subtext, click drill-down, visible focus ring.
- `SectionHeader.tsx` — Consistent section title, concise subtitle, icon, and right-side actions/badges.
- `EmptyState.tsx` — Calm empty-data presentation with icon, message, and optional CTA.
- `ErrorBanner.tsx` — Accessible `role="alert"` error presentation with optional retry button.
- `DataBarChart.tsx` — Lightweight, accessible horizontal bar chart using strictly real DB data with tabular value readouts and `<figure>` semantics (zero heavy chart dependency!).
