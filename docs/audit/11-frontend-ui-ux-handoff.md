# 11 — Frontend & UI/UX Handoff

> Ready for the upcoming frontend/UI/UX development phase — no broad visual redesign was performed during this engineering audit.

## 1. Reliable Foundation Ready to Build On

- **HTTP Client (`frontend/src/services/http-client.ts`):** First-party cookies, CSRF header injection, single-flight `401` refresh, validated blob export downloads (`apiGetBlob`).
- **Auth & SSE Lifecycle (`AuthContext.tsx`, `missionSseManager.ts`, `workspaceSseManager.ts`):** Ref-counted multiplexed SSE streams, monotonic `Last-Event-ID` catch-up, honest `POLLING FALLBACK` states, and automatic draft cleanup on logout/expiry (`LG-AUD-004`).
- **Build & Code Splitting:** Route-level lazy chunks (`2,238` modules in `6.71s`). Note: `maplibre-gl` chunk is `1,045.55 kB` (`278.32 kB` gzip) — already split out of the initial entry bundle (`index-*.js` is `134.64 kB`).
- **Shared Truthfulness Components:** `StatusTruthBadge.tsx`, `MissionTimeline.tsx`, `ConnectivityBanner.tsx`, `FrostedClinicalFolder.tsx`, `TrustnetPassportPanel.tsx`, `ProjectFaqChatbot.tsx` (strictly deterministic & hardcoded).

## 2. Recommended Work Order for the Upcoming UI/UX Phase

### Category B — Before Major Visual Redesign
1. Decide & approve applying migrations `0017`–`0019` to `lifeline_ci` so bed ledger (`0017`), care offers (`0018`), and 7-scope consent (`0019`) are live in local PostgreSQL mode.
2. Add a friendly cooldown feedback banner in `PublicStatsPage.tsx` when `POST /public-stats/refresh` returns `{ refreshed: false, reason: 'COOLDOWN_ACTIVE', retryAfterSeconds }`.
3. Add ESLint (`npm run lint`) with React Hooks & TypeScript rules.

### Category C — During Frontend/UI/UX Phase
1. Wire **7-scope consent checkboxes** into `PatientContactsView`.
2. Build **Referral Token History / Rotate / Revoke modal** in Dispatcher referral view (backend endpoints ready at `/api/v1/referrals/:id/tokens*`).
3. Build **incoming emergency full-screen alert overlay** and **unified 6-filter + severity subfilter bar**.
4. Review `hi`/`pa` translations (`DRAFT_UNVERIFIED_CLINICAL`) with qualified reviewers before claiming clinical accuracy.
5. Re-enable Chrome DevTools / Playwright live browser visual QA across `1440px`, `1024px`, `768px`, and `375px` viewports.

### Category D — Future Capabilities (Out of Scope Now)
- External SMS/email/push/OTP delivery, self-hosted OSRM, live traffic feeds, cloud STT/TTS/translation, and any future separately approved AI roadmap.
