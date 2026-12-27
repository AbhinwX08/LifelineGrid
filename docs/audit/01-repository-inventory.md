# 01 — Repository Inventory

- **Repository Root:** `/Users/abhinavupadhyay/Documents/LIFELINE_GRID`
- **Branch / Baseline Commit:** `main` @ `5f973eb` (`chore(checkpoint): save verified LifelineGrid Prompts 3-16 implementation`), synced with `origin/main`
- **Working Tree at Baseline:** Clean (zero uncommitted modifications before this audit)

## 1. File & Line-of-Code Summary

| Category | File Count | Lines of Code | Notes |
|---|---:|---:|---|
| Total project-owned files | 3,789 | — | Excludes `node_modules`, `.git`, `dist`, `playwright-report`, `test-results`, `backups` |
| Backend TypeScript (`backend/src/**/*.ts`) | 105 | 41,411 | Express 5 modular monolith |
| Frontend TypeScript/TSX (`frontend/src/**/*.{ts,tsx}`) | 152 | 34,207 | React 19 + Vite 6 + Tailwind CSS v4 |
| SQL Migrations & Rollbacks (`*.sql`) | 40 | 3,350 | 20 up (`0000`–`0019`) + 20 down scripts |
| Test Suites (`*.test.*`, `*.spec.*`) | 69 | 14,752 | Backend Vitest (50 baseline → 51 post-repair), Frontend Vitest (11), Playwright E2E (8) |
| Markdown Docs (`*.md`, `*.mdx`) | 189 | — | 25 stray root-level reports moved to `docs/reports/`; only `README.md` kept at root |

## 2. Explicit Exclusions

The following generated/third-party directories were excluded from line-by-line manual review:
- `node_modules/`, `backend/node_modules/`, `frontend/node_modules/` (covered via `npm audit --omit=dev` → **0 vulnerabilities**)
- `dist/`, `backend/dist/`, `frontend/dist/` (verified reproducible via `npm run build`)
- `.git/`, `playwright-report/`, `test-results/`, `backups/`
- Binary/media assets and PGlite runtime WAL segments

## 3. Technology Stack & Tooling

- **Runtime:** Node.js `>=22.0.0`, npm `>=10.0.0` (workspaces: `backend`, `frontend`)
- **Backend:** Express 5, TypeScript, Zod, Pino (`pino-http`), `jose`, `pg`, `@electric-sql/pglite`, `helmet`, `cors`, `express-rate-limit`, Redis client (`redis`)
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router, Lucide Icons, `maplibre-gl`
- **Databases:** PostgreSQL 16 + PostGIS 3.4 (Docker `lifeline-postgis-ci-local` on `127.0.0.1:55432`, 17 migrations applied `0000`–`0016`) and embedded `@electric-sql/pglite` for isolated tests
- **Cache / Pub/Sub:** Redis `8.12.2` (`127.0.0.1:6379`) — shared rate-limit store + Pub/Sub SSE distribution
- **Testing:** Vitest `3.2.7`, Supertest, Playwright `1.66.1`, `@axe-core/playwright` `4.14.1`
- **Lint Script:** **Not configured** in root, `backend`, or `frontend` `package.json` (tracked in remediation register as P3 hygiene item).
