# Lifeline Grid — Landing Page, Navigation & Footer Architecture Audit (Baseline)

**Phase:** Prompt 4.1 (Initial Audit — Recorded Before Implementation)  
**Target:** Public Landing Page (`/`), Header (`PublicHeader.tsx`), Navigation Config (`public-nav.ts`), Layout (`PublicLayout.tsx`), and Footer (`PublicFooter.tsx`).  
**Verification Source:** Direct inspection of source files and live Playwright DOM audit against `http://127.0.0.1:5173/` (`1440×900`).

---

## 1. Existing Landing Page Section Order (Top to Bottom)

| # | Section | DOM `id` | Top (px) | Height (px) | `scrollMarginTop` | Notes |
|---|---|---|---:|---:|---:|---|
| 1 | Hero (`EVERY SECOND CONNECTS A LIFE TO CARE.`) | `#home` *(wrapper div)* | 0 | ~603 | — | Contains `HeroNetworkPanel` and CTAs (`#ecosystem`, `/login`). |
| 2 | `LifelineScrollStory` (6 Workspace 3D Folders) | `#ecosystem` (alias `#coordination-story`) | 603 | 1051 | `88px` | Linked from primary nav (`Ecosystem`). |
| 3 | `WorkspaceShowcase` (`SkateDeckRail`) | `#workspace-showcase` | 1654 | 1018 | `88px` | Interactive six-workspace showcase. |
| 4 | Three-Card Band (Our Mission · Journey · TrustNet) | *(missing)* | ~2672 | ~285 | — | Lacks semantic `id` and `aria-label`. |
| 5 | Platform Impact & Scale | `#impact` | 2957 | 521 | `88px` | Live synthetic DB counts + link to `/public-stats`. |
| 6 | Emergency Access (112/108 + `/intake`) & Family Status | *(missing)* | ~3478 | ~238 | — | Lacks semantic `id` and `aria-label`. |
| 7 | `FutureScopeSection` (Compact Illustrative Timeline) | `#future-scope` | 3716 | 1682 | `88px` | Preserves restored scroll-progress transition & `≤5 words`/item. |
| 8 | `AboutLifelineSection` (+ inner TrustNet 5 States) | `#about`, `#trustnet` | 5397, 6076 | 1004, 201 | `88px` | Official WebP/PNG lockup + `PlatformSimulationModal`. |
| 9 | Technology & Safeguards | `#technology` | 6402 | 451 | `88px` | 4 engineering safeguard cards. |
| 10 | Contact & Partnerships | `#contact` | 6853 | 506 | `88px` | Honest non-SMTP validation-only form. |

- **Header height:** `69px` (`sticky top-0 z-40`).
- **Duplicate DOM IDs:** `0` (`[]`).
- **Horizontal overflow at `1440px`:** `false`.

---

## 2. Verified Issues & Structural Gaps

### A. Accessibility & Landmarks
1. **Missing Skip-to-Content Link (`hasSkipLink: false`, `hasMainId: false`):** `PublicLayout.tsx` lacks a bypass link targeting `<main id="main-content" tabIndex={-1}>` (WCAG 2.4.1).
2. **Unlabelled Sections:** The Signature Three-Card Band (`Our Mission · Journey · TrustNet`) and Emergency Access / Family Status band have no `id` or `aria-label`.
3. **Mobile Menu ARIA Wiring:** The hamburger toggle button in `PublicHeader.tsx` sets `aria-expanded={mobileOpen}` but omits `aria-controls="mobile-site-menu"`.

### B. Navigation & Information Architecture
1. **Hardcoded Duplicate Footer Links:** `PublicFooter.tsx` defines `FOOTER_COLUMNS` independently from `public-nav.ts`.
   - `"How It Works"` and `"Platform Features"` both point to `/#ecosystem` (duplicate destination).
   - Footer **omits** primary landing sections `/#impact`, `/#about`, and `/#technology`.
   - Footer links `"Overview"` to `/` rather than canonical `/#home`.
   - Footer places internal `/style-guide` ahead of user-facing routes (`/family-status`, `/trust`, `/public-stats`).
2. **Mobile Drawer Completeness:** Mobile menu lists the 6 primary sections plus `/intake` and `/family-status`, omitting secondary public destinations (`/public-stats`, `/trust`, `/#future-scope`, `/#trustnet`).
3. **Dead Local Variable:** `LandingPage.tsx` computes `activeJourney` without rendering it.

### C. Preserved Strengths (Must Not Break)
- Clean 6-item primary nav (`Home`, `Ecosystem`, `Impact`, `About`, `Technology`, `Contact`) matching exact top-to-bottom section order.
- Existing `scrollMarginTop: 88px` already protects sections from sticky header occlusion.
- `FlipLink` properly hides decorative animated layers with `aria-hidden="true"` and exposes accessible text via `sr-only`.
- Emergency `112 / 108` and `/intake` links intentionally use conventional high-contrast buttons rather than animated `FlipLink`s.
- Honest placeholder contact email (`contact-placeholder@configure-domain.example`) and explicit non-live prototype disclaimers.
- Restored `FutureScopeSection` scroll-progress transition and WebP brand logo.

---

## 3. Scoped Remediation Plan
1. **Centralise config in `public-nav.ts`:** Add `PUBLIC_SECTION_IDS`, `PUBLIC_FOOTER_COLUMNS` (4 coherent non-duplicated groups: `Platform`, `Workspaces`, `Public Tools`, plus `Legal & Notice` column in footer), and `PUBLIC_MOBILE_SECONDARY_LINKS`.
2. **Upgrade `PublicLayout.tsx`:** Add accessible skip-to-content link and `id="main-content" tabIndex={-1}` on `<main>`.
3. **Refine `PublicHeader.tsx`:** Add `id="mobile-site-menu"` + `aria-controls="mobile-site-menu"`, add `PUBLIC_MOBILE_SECONDARY_LINKS` inside the mobile drawer, and ensure hash/back-forward navigation stays synchronized with `popstate`/`hashchange`.
4. **Refine `PublicFooter.tsx`:** Consume centralised `PUBLIC_FOOTER_COLUMNS` from `public-nav.ts`, remove duplicate `/#ecosystem` link, include `/#home`, `/#impact`, `/#about`, `/#technology`, `/#future-scope`, `/#trustnet`, and place `/style-guide` cleanly in the footer meta/secondary area or last resource item labelled clearly.
5. **Refine `LandingPage.tsx`:** Add semantic `id` and `aria-label` on `mission-journey` and `emergency-access` bands; remove unused `activeJourney` variable.
6. **Verify:** Build, unit tests, typecheck, live Playwright responsive/a11y/scroll/regression checks across desktop (`1440×900`), laptop (`1280×720`), tablet (`768×1024`), and mobile (`390×844`).
