# 05 — Testing and Validation

## 1. Test Inventory

- **Backend Vitest (`backend/tests/*.test.ts`):** **51** files (**198** total tests, including newly added `audit-security-hardening.test.ts` covering `LG-AUD-001`..`003`)
- **Frontend Vitest (`tests/frontend/*.test.ts`):** **11** files (**64** tests)
- **Playwright E2E (`tests/e2e/*.spec.ts`):** **8** specs (`admin-audit-export`, `frosted-clinical-folder`, `lifeline-grid`, `lifeline-interactive-components`, `login-workspace-context`, `master-components`, `pilot-uat`, `workspace-login-matrix`)
- **Shell Script Syntax Checks:** `scripts/backup-postgres.sh`, `scripts/restore-verify.sh`
- **Load Testing (`k6`):** **Not installed** locally (`k6:absent`)
- **Lint (`npm run lint`):** **Not configured** in `package.json`

## 2. Final Execution Results Matrix

| Suite / Command | Discovered | Executed | Passed | Failed | Skipped | Blocked | Duration | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `npm run typecheck` | 2 workspaces | 2 | 2 | 0 | 0 | 0 | ~8s | `backend` + `frontend` exit `0` |
| `npm run build` | 2 workspaces | 2 | 2 | 0 | 0 | 0 | ~26s | `2,238` Vite modules (`6.71s`) |
| Backend Vitest (`DEMO_CLOCK_MODE=fixed`) | 51 files / 198 | 198 | **197** | **0** | 1 | 0 | 56.25s | 1 skip in `redis-pubsub.test.ts` when `REDIS_URL` unset |
| Real-Redis Vitest (`REDIS_URL=redis://127.0.0.1:6379`, isolated prefix) | 2 files / 15 | 15 | **15** | **0** | **0** | 0 | 5.85s | `redis-pubsub` (`8/8`) + `rate-limit-redis` (`7/7`) |
| Frontend Vitest (`tests/frontend/`) | 11 files / 64 | 64 | **64** | **0** | 0 | 0 | 1.60s | All passed |
| `bash -n scripts/*.sh` | 2 scripts | 2 | 2 | 0 | 0 | 0 | <1s | `BASH_OK` |
| `npm audit --omit=dev` | full tree | full | 0 vulns | 0 | 0 | 0 | ~2s | Clean |
| `git diff --check` | changed files | all | clean | 0 | 0 | 0 | <1s | Zero whitespace/conflict errors |
| Playwright E2E / Chrome MCP | 8 specs | 0 | 0 | 0 | 0 | **8** | — | Blocked locally: Chrome `DevToolsActivePort` ENOENT |
| `k6` Load Tests | — | 0 | 0 | 0 | 0 | blocked | — | `k6` not installed locally |

## 3. Notable Observation During Real-Redis Full-Suite Run

Running all 51 backend test files concurrently *against* a single live Redis prefix triggered **real cross-worker `429 RATE_LIMITED` responses** (113 failures / 85 passed), confirming that LG-005 Redis rate limiting truly shares counters across separate Node processes. Re-running the real-Redis suite with an isolated `RATE_LIMIT_KEY_PREFIX='lifeline-grid-audit-redis'` passed **`15/15`** cleanly, and the full 51-file PGlite suite passed **`197 passed | 1 skipped`** (`0` failures).
