# Lifeline Grid — Reusable Typography Component Library

**File Created:** `frontend/src/components/ui/Typography.tsx`  
**Status:** **`PASS`** (exported, typed, verified by `typography-regression.test.ts`, consumed by `LandingPage.tsx` and `AboutLifelineSection.tsx`)

| Component | Default Tag | CSS Utility | Font Role | Intended Use |
|---|---|---|---|---|
| `DisplayHeading` | `h2` | `.type-display-signature` | Spanik slot (`Manrope` fallback) | Selective major display headings only |
| `HeroHeading` | `h1` | `.type-hero` | Spanik slot (`Manrope` fallback) | Primary hero headlines |
| `SectionHeading` | `h2` | `.type-h2` | `Manrope` | Standard readable section titles |
| `CardTitle` | `h3` | `.type-h3` | `Manrope` | Card titles across public & dashboards |
| `BodyText` | `p` | `.type-body` / `.type-body-muted` | `DM Sans` | Paragraphs & descriptions |
| `CaptionText` | `p` | `.type-caption` | `DM Sans` | Supporting captions |
| `MetadataText` | `span` | `.type-meta` | `IBM Plex Mono` (`500`) | Compact eyebrows & metadata |
| `MetricValue` | `p` | `.type-kpi` | `IBM Plex Mono` (`tabular-nums`) | Numerical KPIs |
| `IdentifierText` | `span` | `.type-id` | `IBM Plex Mono` (`tabular-nums`) | Mission IDs, timestamps, codes |
