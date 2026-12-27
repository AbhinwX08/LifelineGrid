# LifelineGrid — Verified Command Reference

All commands below were verified against `/Users/abhinavupadhyay/Documents/LIFELINE_GRID` on 2026-12-27.

---

## 1. Environment & Dependencies

| Purpose | Working directory | Command | Expected result |
|---|---|---|---|
| Verify env configuration | repo root | `npm run check:env` | Reports environment readiness |
| Production dependency security audit | repo root | `npm audit --omit=dev` | `found 0 vulnerabilities` |

---

## 2. Running Local Services

| Purpose | Working directory | Command | Expected result |
|---|---|---|---|
| Start frontend dev server | repo root | `npm run dev:frontend` | Vite listening on `http://127.0.0.1:5173/` |
| Backend dev server (Postgres + Redis) | repo root | `DATABASE_ENGINE=postgres DATABASE_URL='postgresql://lifeline:<password>@127.0.0.1:55432/lifeline_ci' REDIS_URL='redis://127.0.0.1:6379' HOST=127.0.0.1 PORT=4000 CORS_ORIGINS='http://localhost:5173,http://127.0.0.1:5173' DEMO_CLOCK_MODE=now RATE_LIMIT_MAX_REQUESTS=1000 npm run dev:backend` | API listening on `http://127.0.0.1:4000/api/v1` |
| Seed clock note | seed scripts | `DEMO_CLOCK_MODE=now` or `DEMO_CLOCK_MODE=fixed` only affects **seed-time** (`backend/src/db/seed-ids.ts`), not runtime eligibility checks. Use crew check-in for fresh shifts at runtime. | Preserves real freshness enforcement |

> Replace `<password>` with your local container password from `backend/.env`. Never commit `.env` files or credentials.

---

## 3. Health & Service Checks

| Purpose | Command | Expected result |
|---|---|---|
| Backend liveness | `curl -sS http://127.0.0.1:4000/api/v1/health/live` | `HTTP 200`, `"status":"ok"` |
| Backend readiness (DB + Redis + Pub/Sub) | `curl -sS http://127.0.0.1:4000/api/v1/health/ready` | `HTTP 200`, `"status":"ready"`, `postgisAvailable: true` |
| Frontend check | `curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:5173/` | `200` |
| Redis ping | `redis-cli ping` | `PONG` |

---

## 4. Type Checking, Build & Tests

| Purpose | Working directory | Command | Verified result (2026-12-27) |
|---|---|---|---|
| Full typecheck (backend + frontend) | repo root | `npm run typecheck` | PASS (0 errors) |
| Full production build | repo root | `npm run build` | PASS (frontend `2.99s`) |
| Backend Vitest suite | repo root | `npm --workspace=backend run test` | `51/51` files, `197` passed, `1` skipped |
| Frontend Vitest suite | repo root | `./node_modules/.bin/vitest run tests/frontend/` | `11/11` files, `64` passed |

---

## 5. Read-Only Database Inspection

| Purpose | Command | Safety note |
|---|---|---|
| List applied migrations | `docker exec lifeline-postgis-ci-local psql -U lifeline -d lifeline_ci -Atc "SELECT version, applied_at FROM schema_migrations ORDER BY version;"` | Read-only (`20` applied: `0000`–`0019`) |
| Apply pending migrations (authorized DB only) | `DATABASE_ENGINE=postgres DATABASE_URL='postgresql://lifeline:<password>@127.0.0.1:55432/lifeline_ci' npm run db:migrate:postgres` | Always run `pg_dump` backup first |
| Redis rate-limit targeted test | `npm --workspace=backend run test -- tests/rate-limit-redis.test.ts` | `7/7` passed, `0` warnings |
| Browser automation (uses installed Chrome) | Launch Playwright `chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })` | Isolated profile; no global Chrome changes |
| Inspect crew shift timestamp window | `docker exec lifeline-postgis-ci-local psql -U lifeline -d lifeline_ci -c "SELECT COUNT(*), MIN(shift_start), MAX(shift_end), MAX(next_checkin_due) FROM crew_shift_records;"` | Read-only |
| Check synthetic missions | `docker exec lifeline-postgis-ci-local psql -U lifeline -d lifeline_ci -c "SELECT mission_code, current_state, created_at FROM care_missions WHERE mission_code LIKE 'CM-2026-SYN-%' ORDER BY created_at DESC;"` | Read-only |

> **Safety warning:** Do **not** run `db:reset`, `DROP`, `TRUNCATE`, or apply `0017`–`0019` on `lifeline_ci` without explicit approval.

---

## 6. Safe Git Checkpointing

| Purpose | Command |
|---|---|
| Inspect status & branch | `git status --short && git branch --show-current` |
| Inspect whitespace / patch issues | `git diff --check` |
| Check ahead/behind remote | `git fetch origin && git rev-list --left-right --count HEAD...origin/main` |
| Stage, commit & push | `git add <explicit-paths> && git commit -m "<message>" && git push origin main` |
