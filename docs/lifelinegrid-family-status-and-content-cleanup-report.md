# Lifeline Grid — Family Status Fix & Content Cleanup Report

**Date:** 2026-12-31  
**Status:** Complete & Verified (local working tree; not yet committed or pushed)

---

## 1. Family Status Missing-Token Error — Root Cause & Fix

### Root Cause (Two Findings)
1. **Intentional capability-token model vs. bare navigation links:**  
   `/api/v1/public/family/status?token=...` is intentionally a public, privacy-preserving, revocable capability-token endpoint (Zod `z.string().min(10)`, SHA-256 hashed in DB, rate-limited at 20 req/min). It is **not** a broken JWT/session endpoint. Public links in the header, footer, landing page, and patient view navigate to bare `/family-status` with no `?token=` query string, and [FamilyStatusPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/FamilyStatusPage.tsx) previously displayed a stark red alert (`"Missing access token link."`).
2. **Unnecessary auth-refresh interception on `/public/*` 401s:**  
   In [http-client.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/services/http-client.ts#L124-L132), `REFRESH_EXCLUDED_PREFIXES` did not include `'/public'`. When an unauthenticated visitor supplied an invalid/expired/revoked tracking token, the backend returned `401 UNAUTHORIZED` (`"Invalid, expired, or revoked access link."`), causing the client interceptor to treat it as an expired user session and fire a redundant `POST /api/v1/auth/refresh`.

### Exact Changes
- **[FamilyStatusPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/FamilyStatusPage.tsx)**
  - Replaced the raw `"Missing access token link."` alert with a guided **Open a Family Status Link** card explaining the private, revocable tracking-link model.
  - Added an accessible tracking-token / shared-link entry form (`type="password"` with show/hide toggle, `autoComplete="off"`, `spellCheck={false}`, extracts `?token=` from pasted URLs, validates non-empty & `>= 10` chars).
  - Added clear action links: **Sign in to Patient Dashboard** (`/login?workspace=PATIENT`) and **Start Emergency Intake** (`/intake`).
  - Added `classifyFamilyStatusError()` mapping:
    - `400`/`401`/`403`/`404` → `invalid_token` (*"Tracking link could not be verified — invalid, expired, or has been revoked."*)
    - `429` → `rate_limited` (*"Too many status checks — please wait a minute."*)
    - `5xx` / network error → `service_unavailable` (*"Status service temporarily unavailable."*)
  - Never echoes raw tokens in error messages, logs, or UI notices.
  - Preserves loading state, refresh, **Change link**, and the **Second-Referral Request** form.
- **[http-client.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/services/http-client.ts#L124-L132)**
  - Added `'/public'` to `REFRESH_EXCLUDED_PREFIXES` so `401` responses from capability-token public endpoints never trigger redundant user-session refresh calls.

### Security Confirmation
- Backend authentication, rate limiting (`20 req/min`), SHA-256 token verification, RBAC, and tenant isolation were **not** weakened or bypassed.
- No hardcoded tokens, no token logging, and no fabricated family status updates.

---

## 2. Removed User-Facing `Current Platform Limitations` Content

- **[TrustPortalPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/TrustPortalPage.tsx)**
  - Removed the entire `<section id="limitations">` block titled **`Current Platform Limitations`**.
  - Removed the `['#limitations', 'Limitations']` section-nav jump pill.
  - Removed the unused `Info` and `PLATFORM_LIMITATIONS` imports.
  - No replacement section or empty layout gap left behind; `#faq` flows cleanly into `#roadmap`.
- **Safeguards preserved:** Real emergency notices (`112 / 108`), RBAC checks, prototype notices, and error handling remain intact.

---

## 3. Removed User-Facing `Design System` Details Page & Links

- **[public-nav.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/public/public-nav.ts#L96-L102)** — Removed `{ label: 'Design System', to: '/style-guide' }` from the footer `Public & Resources` group.
- **[safe-return-navigation.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/utils/safe-return-navigation.ts#L14-L16)** — Removed `'/style-guide': 'Back to Design System'`.
- **[AppRouter.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/routes/AppRouter.tsx)** — Removed the `/style-guide` route and `StyleGuidePage` lazy import (visiting `/style-guide` now cleanly falls through to `NotFoundPage`).
- **Underlying design system preserved:** `frontend/src/styles/tokens.css`, `index.css`, `public-website.css`, `Typography.tsx`, all font definitions, CSS variables, shared UI components, responsive breakpoints, and accessibility rules remain intact.

---

## 4. Verification Results

### Unit Tests, Typecheck, Build & Diff (`task-14634` + `task-14654`)
- `npm --workspace=frontend run typecheck` — **PASS**
- `npx vitest run tests/frontend` — **PASS** (`33/33` files, incl. new [family-status-and-cleanup.test.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/tests/frontend/family-status-and-cleanup.test.ts))
- `npx vitest run tests/frontend/auth-refresh-interceptor.test.ts tests/frontend/family-status-and-cleanup.test.ts` — **PASS** (`14/14` tests)
- `npm --workspace=frontend run build` — **PASS** (`built in 6.36s`)
- `git diff --check` — **PASS**

### Live Backend & Playwright Verification (Chrome, `http://127.0.0.1:5173/`)
- `curl http://127.0.0.1:4000/api/v1/public/family/status?token=invalid_test_token_12345` → `401 UNAUTHORIZED` (`"Invalid, expired, or revoked access link."`).
- Footer contains **Family Status** (`true`), no **Design System** link (`false`).
- Clicking **Family Status** opens the guided **Open a Family Status Link** view (`hasMissingTokenErr: false`, `hasGuidedHeading: true`).
- Submitting a short token (`"short"`) shows inline alert: `"That tracking token looks too short. Please paste the full token shared by the patient or dispatcher."`.
- Loading `/family-status?token=invalid_test_token_12345` shows `"Tracking link could not be verified..."` with **Enter a different token**, **Retry**, and **Sign in** (`leaksRawToken: false`), and completes `networkidle` cleanly after excluding `/public` from auth refresh interception.
- `/trust`: `hasLimitationsSection: false`, `hasLimitationsNav: false`.
- `/style-guide`: `hasDesignSystemPage: false` (route removed).
- Mobile (`390px`) `/family-status`: `mobileOverflow: false`.
- Screenshots inspected:
  - `scratch/family_status_guided_1440.png`
  - `scratch/family_status_invalid_1440.png`
  - `scratch/trust_portal_clean_1440.png`

---

## 5. Remaining Notes

- Unauthenticated initial app boot still triggers the existing `GET /api/v1/auth/me` session probe (which is expected behavior when no user is signed in).
- Legacy E2E specs mentioning `/style-guide` (`tests/e2e/master-components.spec.ts` and `tests/e2e/lifeline-grid.spec.ts`) were not modified in this pass; update them if you want those E2E specs run against the updated public navigation.
- Local working tree changes have **not** been committed, pushed, or deployed.
