# Backend Suitability Report

**Date:** 2026-12-25
**Current Backend Stack:** Node.js `v24.21.0`, Express `5.1.0`, TypeScript `5.8.3` (strict), Zod `4.0.0`, `pg` `8.16.0` + `@electric-sql/pglite` `0.6.4`, Pino `9.7.0`, Vitest `3.2.0`

## 1. Executive Verdict

**SUITABLE — Retain the current Express 5 + TypeScript modular monolith.** Do **not** migrate to FastAPI, NestJS, or microservices before Prompt 11.

## 2. Evaluation Criteria

| Dimension | Assessment | Evidence |
|---|---|---|
| Domain Integrity & Modularity | **Strong** | Clean separation across `auth`, `missions`, `trustnet`, `allocation`, `referrals`, `family`, `admin`, `notifications`, `health`. Central state machine, atomic transactions, append-only `mission_events`, outbox pattern. |
| Type Safety & Validation | **Strong** | Strict TypeScript (`npm run typecheck` passes 0 errors) + Zod `4` request schemas on API boundaries + single shared language across frontend/backend. |
| Security Architecture | **Strong** | `scrypt` password hashing, `jose` HS256 JWT in `HttpOnly` cookies, CSRF double-submit, Helmet, CORS allowlist, `express-rate-limit`, server-side RBAC/tenant/org/jurisdiction checks, SHA-256 hashed referral tokens, `npm audit --omit=dev` = `0` vulnerabilities. |
| Database Portability | **Good** | Standard parameterized SQL over a thin `DatabaseClient` abstraction works on both embedded `@electric-sql/pglite` (zero-Docker dev/CI) and `pg` (PostgreSQL 16 + PostGIS 3.4). |
| Query Speed (Baseline) | **Strong** | `1–8 ms` on Tricity scale (110 missions, 36 ambulances, 92 referrals, 24 orgs) inside embedded WASM PGlite; native Postgres with PostGIS indexes will handle higher volume with lower overhead. |
| Operational Testability | **Strong** | 13 Vitest suites, **58/58 tests passing** in `17.10s`, zero flaky mocks, real SQL execution in every test. |
| Real-Time Support | **Adequate** | Authenticated SSE backed by mission outbox + automatic polling fallback (`useMissionSse.ts`). Note: multi-instance horizontal scaling later will require Redis Pub/Sub or Postgres `LISTEN/NOTIFY` to fan out SSE across replicas. |
| PostGIS / Spatial Compute | **Pending Infra** | Migrations `0000` & `0005` are authored but untested locally because Postgres/PostGIS isn't installed. Current distance math uses Haversine (`SIMULATED_HAVERSINE_FALLBACK`). |

## 3. Why Not Rewrite (e.g., FastAPI or Microservices)?

1. **Zero rewrite risk:** Rebuilding 114 tables, 9 domain modules, and 58 passing tests into Python/FastAPI would burn weeks with zero product gain for the platform's core invariants (eligibility-first dispatch, TRUSTNET truth states, closed-loop hospital acceptance, auditable handover).
2. **Microservices overhead unwarranted:** The current modular monolith enforces module boundaries cleanly in code and shares a single ACID database transaction boundary (critical for preventing double-allocation and ensuring atomic `resource_state_history` / `audit_events` writes).
3. **Production path is already clean:** Pointing `DATABASE_ENGINE=postgres` and `DATABASE_URL=...` moves the exact same codebase to managed PostgreSQL 16 + PostGIS 3.4 without rewriting business logic.

## 4. Production Hardening Roadmap (Post-Hackathon / Pre-Launch)

1. Provision PostgreSQL 16 + PostGIS 3.4 and run full migration + `0000`/`0005` verification.
2. Add Redis or Postgres `LISTEN/NOTIFY` fan-out for multi-instance SSE deployments.
3. Add HTTP load/stress benchmarks (e.g., k6) under realistic concurrent dispatch & intake spikes.
4. Wire approved SMS/email/push and road-routing providers into the existing neutral adapters.
5. Add OpenTelemetry tracing, structured log shipping, containerization (`Dockerfile`), and automated CI.
