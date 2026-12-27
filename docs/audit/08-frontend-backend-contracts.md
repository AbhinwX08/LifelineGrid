# 08 — Frontend–Backend Contracts

## 1. HTTP Client & Auth Boundary Verification

- `frontend/src/services/http-client.ts` uses relative `/api/v1` first-party cookies (`credentials: 'include'`), injects `X-CSRF-Token` from `lg_csrf` on all mutating verbs, implements single-flight token refresh on `401` (excluding `/auth/*`), and supports validated blob downloads (`apiGetBlob`) with content-type checking and filename sanitization.
- `frontend/src/context/AuthContext.tsx` synchronizes SSE teardown across login, logout, workspace switch, and session expiry, and now clears offline drafts on logout/expiry (`LG-AUD-004`).

## 2. SSE Stream Lifecycle & Reconnection

- `missionSseManager.ts` and `workspaceSseManager.ts`: ref-counted per `(userId, missionId)` / `userId`, deduplicate event IDs (`MAX_SEEN_IDS = 500/1000`), track monotonic `Last-Event-ID` cursors (`?lastEventId=` fallback), handle `resync_required`, detect `navigator.onLine`, and transition honestly to `POLLING FALLBACK` or `CONNECTION UNAVAILABLE`.

## 3. Contract Observations & Minor Gaps

| Area | Status | Notes |
|---|---|---|
| Core API clients (17 service modules) | **Aligned** | Matching `/api/v1/*` routes, typed success/error envelopes |
| `POST /public-stats/refresh` (`PublicStatsPage.tsx`) | **Aligned (Note)** | Now returns `{ refreshed: false, reason: 'COOLDOWN_ACTIVE', retryAfterSeconds }` when debounced; frontend can optionally display a friendly toast/message on cooldown in the UI/UX phase |
| PWA `manifest.webmanifest` & `sw.js` | **Repaired (`LG-AUD-005`)** | Now linked in `frontend/index.html` and registered in production builds in `frontend/src/main.tsx` |
| Patient 7-scope consent UI | **UI gap (P3)** | Backend APIs exist (`0019` pending on `lifeline_ci`); `PatientContactsView` still lacks full 7-scope checkbox controls |
| Dispatcher Referral Token Rotate/Revoke UI | **UI gap (P3)** | Backend endpoints exist (`/referrals/:id/tokens*`); Dispatcher UI modal not yet built |
| Incoming emergency full-screen alert & unified 6-filter bar | **UI gap (P4)** | Deferred cleanly to upcoming UI/UX phase |
