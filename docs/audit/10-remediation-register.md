# 10 — Remediation Register

## 1. Confirmed Defects Repaired in This Audit

| ID | Priority | File(s) | Root Cause | Repair | Verification |
|---|---|---|---|---|---|
| `LG-AUD-001` | P1 (Security/Availability) | `backend/src/modules/external/public-stats.routes.ts` | Anonymous `POST /api/v1/public-stats/refresh` bypassed global cooldown, allowing upstream World Bank/WHO/Open-Meteo quota amplification across IPs | Added server-side 120s cooldown debounce returning `refreshed: false, reason: 'COOLDOWN_ACTIVE'` while preserving public demo UX | `backend/tests/audit-security-hardening.test.ts` |
| `LG-AUD-002` | P1 (Security — CSRF) | `backend/src/modules/routing/routing.routes.ts`, `simulation.routes.ts`, `tracking.routes.ts` | 4 cookie-authenticated mutating endpoints (`POST /routing/calculate`, `POST /simulation/runs`, `POST /simulation/runs/:runId/control`, `POST /tracking/ambulances/:id/location`) lacked `requireCsrf` | Added `requireCsrf` matching platform double-submit CSRF convention | `backend/tests/audit-security-hardening.test.ts` |
| `LG-AUD-003` | P1 (Security/Integrity) | `backend/src/modules/tracking/tracking.routes.ts` | `POST /tracking/ambulances/:id/location` allowed any `AMBULANCE_CREW` in the tenant to overwrite another unit's GPS and accepted older/stale timestamps | Added `crew_members → ambulance_crews` assignment ownership check (`403`) + optional `recordedAt` stale-GPS guard (`409 STALE_LOCATION_UPDATE`) | `backend/tests/audit-security-hardening.test.ts` |
| `LG-AUD-004` | P2 (Privacy/Offline) | `frontend/src/context/AuthContext.tsx` | `clearDraftsForUser()` was never called during logout or session expiry, leaving prior user drafts in `localStorage` on shared devices | Tracked `activeUserIdRef` and cleared outgoing user drafts on both `logout()` and `sessionExpiredHandler` | Typecheck, build, frontend Vitest (`11/11`, `64/64`) |
| `LG-AUD-005` | P2 (PWA Integration) | `frontend/index.html`, `frontend/src/main.tsx` | `manifest.webmanifest` and shell-only `sw.js` existed in `frontend/public/` but were unlinked/unregistered | Linked manifest in `index.html`; registered `/sw.js` safely only in production browser builds | Vite production build (`2,238` modules) |
| `LG-AUD-006` | P3 (Docs Drift) | `README.md`, `docs/README.md`, `docs/reports/` | 25 scattered root-level `.md` reports & outdated migration/test counts in `README.md` | Moved 25 reports to `docs/reports/` via `git mv`, created `docs/README.md`, updated `README.md` counts & links | Automated link verification script |

## 2. Open Non-Blocking Items (Tracked for Next Phases)

| ID | Priority | Classification | Summary |
|---|---|---|---|
| `LG-OPEN-001` | P2 | DB Migration Approval | Migrations `0017`–`0019` exist on disk and pass in isolated PGlite, but remain intentionally unapplied on `lifeline_ci` (`0000`–`0016`) pending explicit approval |
| `LG-OPEN-002` | P2 | Environment / QA | Automated Chrome DevTools MCP browser check blocked (`DevToolsActivePort` ENOENT); `k6` and `psql` CLI absent locally |
| `LG-OPEN-003` | P3 | Tooling | No ESLint / `npm run lint` script configured in root/backend/frontend `package.json` |
| `LG-OPEN-004` | P3 | Offline Schema | `offline-sync.routes.ts` stores conflicts inside `offline_sync_events` (`CONFLICT`) rather than separate `synchronization_conflicts` rows |
| `LG-OPEN-005` | P3 | Background Jobs | `mission-viability.service.ts` lacks a periodic automatic cron scheduler (manual/API trigger only) |
| `LG-OPEN-006` | P4 | UI/UX Phase | Patient 7-scope consent checkboxes, Dispatcher Token Rotate/Revoke UI modal, incoming emergency alert overlay, and unified 6-filter bar |
| `LG-OPEN-007` | P4 | External Providers | Live SMS/email/push/OTP, self-hosted OSRM, licensed traffic, cloud LLM, and cloud STT/TTS/translation remain unconfigured |
