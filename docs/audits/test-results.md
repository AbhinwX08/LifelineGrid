# Non-Destructive Audit Test & Execution Results

Executed on `2026-12-25` against the unmodified repository state:

| Command | Result | Details |
| :--- | :--- | :--- |
| `npm run db:status` | **PASS** | `status: "connected"`, `engine: "pglite"`, `postgisAvailable: false`, `schemaMigrationsCount: 7`, `latencyMs: 18` |
| `npm run typecheck` | **PASS** | Both `backend` (`tsc --noEmit`) and `frontend` (`tsc -b --noEmit`) exited `0` |
| `npm test` | **PASS** | **36/36 passed** across 6 suites in `6.74s` (`health` 3, `security` 6, `auth` 6, `database` 10, `missions` 5, `trustnet` 6) using isolated `memory://` PGlite |
| `npm audit --omit=dev` | **PASS** | `found 0 vulnerabilities` |
| `npm audit` (full w/ dev) | **WARN** | 3 dev-only findings: `vitest` (critical direct), `tinypool` (critical transitive), `@vitest/mocker` (moderate transitive) |
| Live backend smoke (`DATABASE_ENGINE=pglite`) | **PASS** | `/api/v1/health/ready` → `200`, `/api/v1/public/emergency-contacts` → `200`, `/api/v1/auth/me` (unauth) → `401` |
| Live Vite frontend + `/api` proxy smoke | **PASS** | `http://127.0.0.1:5173/` → `200`, proxied `/api/v1/health/ready` → `200` (`latencyMs: 3`) |
| Browser / Chrome DevTools visual QA | **NOT RUN** | `DevToolsActivePort` unavailable on host |
| Live external PostgreSQL + PostGIS | **NOT RUN** | `docker`, `psql`, `postgres`, `brew` not installed on host |
