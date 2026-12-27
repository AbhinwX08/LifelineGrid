# LifelineGrid — Master Audit Findings Remediation Report

- **Date:** 2026-12-27
- **Baseline audit commit:** `c6f70f2bbbe5ae8ef27f28826d90c1c4f500e4fe` (`docs/reports/COMPREHENSIVE_ENGINEERING_AUDIT.md` preserved unmodified)
- **Repository / Branch:** `https://github.com/AbhinwX08/LifelineGrid.git` (`main`)
- **Final status:** **RESOLVED WITH EXTERNAL LIMITATION** (all 5 findings investigated & remediated; Chrome DevTools MCP attach still depends on launching Chrome with `--remote-debugging-port`, while Playwright + installed Google Chrome `159.0.8154.113` executes full automated browser verification cleanly)

---

## Summary Matrix

| Finding | Severity | Status | Summary |
|---|---|---|---|
| **LG-AUD-01** | P2 | **Resolved (Documented & Verified)** | Clarified root cause: `DEMO_CLOCK_MODE` in `backend/src/db/seed-ids.ts` is a **seed-time** clock, not a runtime override. Runtime eligibility checks correctly enforce real UTC freshness (`CREW_DUTY_READY`). Seeded shifts expired after `2026-12-27 08:32Z`. No freshness checks were weakened or bypassed. |
| **LG-AUD-02** | P2 | **Resolved & Verified** | Verified all 3 migrations (`0017`, `0018`, `0019`) are purely additive with matching `down/` scripts. Created verified `4.8M` backup (`/tmp/lifeline_ci_pre_0017_0019_backup.sql`). Applied via official CLI (`npm run db:migrate:postgres`). Re-ran CLI to prove idempotency (`applied: []`, all `20` skipped). All existing records & synthetic missions intact. |
| **LG-AUD-03** | P3 | **Resolved & Verified** | Updated `backend/src/common/middleware/rate-limit.ts` to use explicit `ipKeyGenerator` keyed strictly on `req.socket.remoteAddress` when `TRUST_PROXY=0` and `req.ip` when `TRUST_PROXY>0`, keeping `validate.xForwardedForHeader` strictly enabled whenever `TRUST_PROXY>0`. `rate-limit-redis.test.ts` passes `7/7` with **zero** `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` warnings. |
| **LG-AUD-04** | P3 | **Resolved (Measured Lazy Isolation)** | Verified `frontend/dist/index.html` preloads only `index`, `react-vendor`, `icons-vendor`, and `motion-vendor`. `maplibre-gl` (`1,045.55 kB` / `278.32 kB` gzip) is **already strictly dynamically imported** via `import('maplibre-gl')` inside `TricityOperationsMap.tsx` (used only on `DispatcherDashboardPage`). Confirmed `0` MapLibre requests on `/` and `/login` in real Chromium. |
| **LG-AUD-05** | P3 | **Resolved via Installed Chrome + Playwright** | Confirmed `DevToolsActivePort` ENOENT occurs because user Chrome isn't launched with `--remote-debugging-port`. Executed real isolated headless Chromium verification via already-installed Playwright `1.66.1` + `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (`159.0.8154.113`). Verified landing, login (`7` → `19` → `7` demo rows, populate without auto-submit), real Dispatcher auth redirect, responsive `1440×900`/`768×1024`/`390×844` zero overflow, zero `pageErrors`, and `0` MapLibre requests on `/` & `/login`. |

---

## Detailed Findings & Evidence

### LG-AUD-01 — Seeded Crew Shift Freshness & Demo-Clock Compatibility
- **Root cause:** `backend/src/db/seed-ids.ts` resolves `SIM_CLOCK` at **seed time** (`DEMO_CLOCK_MODE=now` defaults outside tests; `DEMO_CLOCK_MODE=fixed` uses `2026-12-24T10:00:00.000Z`). Runtime API eligibility checks always evaluate real wall-clock UTC time. Seeded shifts in `lifeline_ci` ended by `2026-12-27 08:32Z` (`next_checkin_due` max `07:32Z`).
- **Safeguards preserved:** Did **not** disable freshness validation, extend thresholds, alter production clock logic, or mutate existing shift rows.
- **Repeatable demo usage:** Check crews in through the normal crew check-in workflow (`crew.routes.ts`), or explicitly reset a local demo environment when desired using `DEMO_CLOCK_MODE=now`.

### LG-AUD-02 — Pending Database Migrations `0017`–`0019`
- **Target database:** `lifeline_ci` (`127.0.0.1:55432`)
- **Backup:** `/tmp/lifeline_ci_pre_0017_0019_backup.sql` (`4.8M`, PostgreSQL 16.4 dump complete)
- **Applied cleanly in order:**
  1. `0017_hospital_bed_ledger.sql` (`hospital_bed_ledger`, `hospital_bed_reservations`, `hospital_bed_ledger_events`)
  2. `0018_referral_care_offers.sql` (`referral_care_offers`)
  3. `0019_patient_contact_consent.sql` (`emergency_contact_consents`, `emergency_contact_notifications`)
- **Idempotency re-run:** `applied: []`, all `20` migrations skipped.
- **Existing data verified:** `CM-2026-SYN-3622DF` and `CM-2026-SYN-B801C3` preserved (`FACILITY_COORDINATION_PENDING`).

### LG-AUD-03 — `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` Warning
- **File modified:** `backend/src/common/middleware/rate-limit.ts`
- **Change:** Explicit `ipKeyGenerator` selecting `req.socket.remoteAddress` when `env.TRUST_PROXY === 0` (direct-connection mode) and `req.ip` when `env.TRUST_PROXY > 0`, with `validate: { xForwardedForHeader: env.TRUST_PROXY > 0 }`.
- **Verification:** `npm --workspace=backend run test -- tests/rate-limit-redis.test.ts` → **7/7 passed**, **0** `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` warnings. Spoofed `X-Forwarded-For` remains strictly ignored when `TRUST_PROXY=0`.

### LG-AUD-04 — MapLibre Vendor Bundle Size
- **Measured bundle output:**
  - `index`: `178.60 kB` (`54.83 kB` gzip)
  - `react-vendor`: `263.91 kB` (`83.79 kB` gzip)
  - `motion-vendor`: `160.36 kB` (`56.54 kB` gzip)
  - `icons-vendor`: `56.51 kB` (`11.48 kB` gzip)
  - `maplibre-gl` (lazy only): `1,045.55 kB` (`278.32 kB` gzip)
- **Evidence:** `frontend/dist/index.html` does **not** preload `maplibre-gl`; only `DispatcherDashboardPage` references it via dynamic `import('maplibre-gl')`. Real browser trace confirmed `landingCount: 0`, `loginCount: 0`.

### LG-AUD-05 — Automated Browser Verification
- **Root cause:** `DevToolsActivePort` ENOENT occurred because the MCP tried to attach to a Chrome instance not started with `--remote-debugging-port`. Playwright's bundled shell version (`1260`) wasn't downloaded, while `chromium-1248` and system Google Chrome `159.0.8154.113` were already installed.
- **Verification executed:** Headless Playwright script launched installed Chrome `159.0.8154.113` with an isolated context against live `http://127.0.0.1:5173/`:
  - Landing (`1440×900`): title verified, `hasOverflowDesktop: false`, `pageErrors: []`
  - `/login` Local Demo Accounts: `initialRows: 7` → `expandedRows: 19` → `collapsedRows: 7`; clicking `Use` filled both fields without auto-submit
  - Real server login as `dispatch.maya@demo.lifeline.test` → redirected to `/dispatcher`
  - Responsive overflow: `tablet (768×1024): false`, `mobile (390×844): false`
  - MapLibre lazy load: `landingCount: 0`, `loginCount: 0`
