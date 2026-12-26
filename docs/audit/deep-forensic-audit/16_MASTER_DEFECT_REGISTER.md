# 16 — Master Defect Register

Strictly separated by verification category and severity. **No P0 or P1 live-security/data-loss defects were confirmed in the audited code.**

---

## 1. Confirmed Defects (`VERIFIED`)

| ID | Sev | Area | Summary | Exact Evidence |
|---|---|---|---|---|
| `DF-01` | **P2** | Frontend / Admin | Raw `<a href="/api/v1/admin/audit/export">` fails on Vite `preview` (`:4173`) or split-origin deploy without a reverse proxy (`vite.config.ts` lacks `preview.proxy`). | `AdminEcosystemViews.tsx:434`, `AdminGovernancePanel.tsx:223`, `vite.config.ts:18-21` |
| `DF-02` | **P2** | Frontend / UX | `LoginPage.tsx` ignores `?workspace=` query parameter linked by all 6 role cards on `LandingPage.tsx`. | `LandingPage.tsx:90,100,110,120,130,141`; `LoginPage.tsx` (no `useSearchParams`) |
| `DF-03` | **P2** | Dead Code | Unused lazy import `WorkspaceShellPage` in `AppRouter.tsx` + orphaned `AdminGovernancePanel`, `PortalScaffoldPage`, `MapViewportPlaceholder`, `PortalLayout`, `AppHeader`, `AppFooter`. | `AppRouter.tsx:30-31`, `WorkspaceShellPage.tsx:15,269` |
| `DF-04` | **P2** | Security / RBAC | Dual permission naming (`referral:review` vs `referral.review`) across seeds; defended in runtime routes, hardcoded colon-only in dead `WorkspaceShellPage`. (`AUDIT-ERR-04`) | `seed-core.ts:79,122`, `seed-auth-extras.ts:49,97`, `WorkspaceShellPage.tsx:244-245` |
| `DF-05` | **P2** | Backend / Scaling | In-memory `express-rate-limit` stores reset on restart and are unshared across multiple replicas. | `app.ts:54`, `mission.routes.ts:493`, `family-referral.routes.ts:27` |
| `DF-06` | **P2** | Backend / Scaling | Single-instance `EventEmitter` SSE (`missionOutboxBus`, `trustnetEventBus`) cannot broadcast across horizontal replicas. | `mission.outbox.ts:14,52`, `trustnet.service.ts:16` |
| `DF-07` | **P2** | Backend / Ops | No scheduled background worker for TRUSTNET/referral expiry sweeps (runs on-demand during reads). | `admin-governance.service.ts:676`, `referral.service.ts:150`, `trustnet.service.ts:344` |
| `DF-08` | **P2** | Testing | Zero frontend unit tests (`frontend/` has no Vitest/RTL suite). | `find frontend -name "*.test.*" -o -name "*.spec.*"` = `0` |
| `DF-09` | **P2** | Database | Missing down-migrations `0000_down.sql` and `0005_down.sql` (`14` up vs `12` down). | `database/migrations/down/` |
| `DF-10` | **P2** | API Catalogue | `/coordination` and `/command-centre` mounted in `v1.ts` are omitted from `PLATFORM_MODULES` (`/api/v1/modules`). | `backend/src/routes/v1.ts:54-55`, `backend/src/modules/index.ts` |
| `DF-11` | **P3** | Frontend / UX | Expected pre-login `401` console error from `AuthContext` probing `/auth/me` before authentication. | Observed during session verification |
| `DF-12` | **P3** | Git / Release | `62` uncommitted working-tree entries (`11` modified + `51` untracked); GitHub `main` (`0ef53ba`) lacks all 7 redesigned dashboards & new modules. | `git status --short` |
| `DF-13` | **P3** | Observability | React `ErrorBoundary` logs only to `console.error`; no external APM/Sentry sink wired. | `frontend/src/components/ui/ErrorBoundary.tsx:26-28` |

---

## 2. Incomplete / Planned Endpoints (`VERIFIED`)

- `6` module paths remain `501 NOT_IMPLEMENTED` catch-all stubs: `/emergencies`, `/tracking`, `/routing`, `/sync`, `/notifications`, `/analytics` (down from `10` prior stubs).

---

## 3. External Blockers & Environment Limitations

- **External Blockers (`12`):** SMS/email/push delivery, live road routing & traffic, live GPS/AVL, map tile server, weather API, live vitals hardware, `VITALIS` AI provider, EHR/ABDM ledger, PACS/LIS attachments, APM/Sentry monitoring, owner-supplied legal policies & contact SMTP.
- **Environment Limitations (`NOT TESTED`):** `docker`, `psql`/`postgres`, `pg_dump`/`pg_restore`, `redis-server`, `nginx`, `k6` are missing on the audit host.

---

## 4. Accepted Design Limitations

- Interactive dashboards use static 3D-rendered backdrops / 2D vector maps with explicit synthetic/demo disclaimers rather than live WebGL city scenes.
- `VITALIS CHECK` is intentionally deterministic/non-AI.

---

## 5. Previously Reported Defects — NOW RESOLVED (`VERIFIED`)

- **`AUDIT-ERR-01`** (missing interactive clinician packet review UI) → **RESOLVED** (`ClinicianReviewPanel.tsx` + `clinician.routes.ts` + `clinical-coordination.routes.ts`).
- **`AUDIT-ERR-03`** (sidebar items did not switch views) → **RESOLVED** across all 6 dedicated dashboards (Patient, Dispatcher, Hospital, Clinician 11 views, Ambulance 8 views, Admin 19 views).
- **`patients`, `hospitals`, `clinicians`, `fleet` `501` stubs** → **RESOLVED** (all 4 implemented with dedicated routes & backend tests).

---

## 6. Suspected / Unverified Risks (`NOT TESTED` / `UNKNOWN`)

- GitHub Actions CI run status for current uncommitted work (`UNKNOWN`).
- Native PostgreSQL 16 concurrency/locking & PostGIS query plans (`NOT TESTED`).
- DAST / penetration test over deployed TLS + Nginx (`NOT TESTED`).
