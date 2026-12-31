# Lifeline Grid — Navigation System Restructuring

## Summary
The public navigation configuration, header scroll-spy, browser history sync, skip-link accessibility, and mobile drawer completeness were consolidated around a single source of truth in `frontend/src/components/public/public-nav.ts`.

## Key Changes

### 1. Centralised Navigation Configuration (`frontend/src/components/public/public-nav.ts`)
- Added `PUBLIC_SECTION_IDS` covering every landing page landmark (`home`, `ecosystem`, `workspaceShowcase`, `missionJourney`, `impact`, `emergencyAccess`, `futureScope`, `about`, `trustnet`, `technology`, `contact`).
- Kept the 6-item primary top bar order (`Home`, `Ecosystem`, `Impact`, `About`, `Technology`, `Contact`) aligned with exact top-to-bottom section order.
- Added `PUBLIC_MOBILE_SECONDARY_LINKS` (`Future Scope`, `TrustNet States`, `Public Stats`, `Trust & FAQ`) for the mobile drawer.
- Added `PUBLIC_FOOTER_COLUMNS` so header, mobile drawer, and footer share one canonical module.

### 2. Header & Browser History (`frontend/src/components/public/PublicHeader.tsx`)
- Replaced `window.history.replaceState` with `window.history.pushState` (when the hash changes) so browser Back/Forward navigates between visited landing sections cleanly.
- Added `popstate` and `hashchange` listeners so Back/Forward updates `activeSection` and scrolls smoothly to the target section (respecting `prefers-reduced-motion`).
- Added `id="mobile-site-menu"` on the mobile `<nav>` and `aria-controls="mobile-site-menu"` on the hamburger toggle button.
- Added `PUBLIC_MOBILE_SECONDARY_LINKS` into the mobile menu (`12` total links on tablet/mobile) while preserving Escape-to-close behaviour.

### 3. Skip-to-Content & Landmark Wiring (`frontend/src/layouts/PublicLayout.tsx`)
- Added an accessible skip link (`<a href="#main-content">Skip to main content</a>`) visible on keyboard focus.
- Added `id="main-content"` and `tabIndex={-1}` on `<main>`.

### 4. Section Landmarks (`frontend/src/pages/LandingPage.tsx`)
- Added `id="mission-journey"` + `aria-label` to the Signature Three-Card Band.
- Added `id="emergency-access"` + `aria-label` to the Emergency Access / Family Status band.
- Removed unused `activeJourney` local variable.
- Preserved existing `scrollMarginTop: 88px` sticky-header offset across all anchor target sections.

## Files Modified
- `frontend/src/components/public/public-nav.ts`
- `frontend/src/components/public/PublicHeader.tsx`
- `frontend/src/layouts/PublicLayout.tsx`
- `frontend/src/pages/LandingPage.tsx`
- `tests/frontend/public-nav-architecture.test.ts` (new)
