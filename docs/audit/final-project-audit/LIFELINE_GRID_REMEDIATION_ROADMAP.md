# LIFELINE GRID — PRIORITIZED REMEDIATION ROADMAP

**Audit Date:** 2026-12-25 (ordered by dependency & risk, not prompt number)

---

## P0 — Critical Blockers
*None confirmed open inside the current synthetic sandbox.* (`DEF-P16-01`, `02`, `03`, `05`, `SEED-CLOCK-01`, Prompt 06A `SEC-01`, and production env fail-fast checks are resolved and verified.)

## P1 — High (Required Before Formal Pilot Approval Review / Level D)

| Task | Finding / Inc ID | Affected Files / Env | Acceptance Criteria | Complexity |
|---|---|---|---|---|
| 1. Execute native PostgreSQL 16 + PostGIS 3.4 migrations & rollback | `INC-01` | `.github/workflows/ci.yml`, `0000`, `0005` | CI `postgis-migrations` green; GiST indexes verified via `EXPLAIN ANALYZE` | Small |
| 2. Build & smoke-test Docker images + Nginx TLS/SSE | `INC-02` | `Dockerfile`, `docker-compose.yml`, `lifeline-grid.conf` | Both targets build; `/health/ready` returns `ready`; SSE streams unbuffered | Medium |
| 3. Run live backup & timed restore drill | `INC-03` | `scripts/backup-postgres.sh`, `restore-verify.sh` | Checksum passes, restore succeeds on clone, measured RPO/RTO recorded | Small |
| 4. Run `k6` HTTP load tests on staging Postgres | `INC-14` | Staging env | Documented `p95`/`p99` & zero double-allocations under realistic concurrency | Medium |
| 5. Build interactive `ClinicianReviewPanel` | `AUDIT-ERR-01` / `INC-04` | `frontend/src/components/clinician/`, `WorkspaceShellPage.tsx` | Clinicians review/decide packets directly in `/clinician` with E2E coverage | Medium |
| 6. Complete third-party penetration test & formal approvals | `INC-15`, `INC-17` | External security & stakeholder governance | All High/Critical findings closed; institutional sign-offs archived | Large (External) |

## P2 — Medium (Operational Hardening & Maintainability)

| Task | Finding / Inc ID | Affected Files | Acceptance Criteria | Complexity |
|---|---|---|---|---|
| 7. Split & tune rate limits (strict auth/intake vs NAT-safe authenticated budget) | `AUDIT-ERR-05` / `SEC-AUD-02` | `backend/src/app.ts` | Auth/intake stay strict; busy shared-NAT dispatchers don't hit `429` | Small |
| 8. Unify dual permission naming (`:` vs `.`) | `AUDIT-ERR-04` / `SEC-AUD-01` | `seed-core.ts`, `seed-auth-extras.ts`, `WorkspaceShellPage.tsx` | Single canonical permission convention across DB & UI | Medium |
| 9. Wire sidebar `activeNavId` to focused sub-views | `AUDIT-ERR-03` / `INC-05` | `WorkspaceShellPage.tsx` | Clicking sidebar nav items displays the matching section/tab | Medium |
| 10. Reconcile 9 `501` `PLATFORM_MODULES` catalog entries | `AUDIT-ERR-02` / `INC-06` | `backend/src/modules/index.ts` | `/api/v1/modules` accurately reflects active endpoints | Small |
| 11. Add scheduled expiry-sweep worker + APM/alert sink | `AUDIT-ERR-06`, `INC-08`, `INC-16` | Backend worker + observability config | `background_sweeps` reports `HEALTHY`; alerts fire on synthetic failure | Medium |
| 12. Add Redis / `LISTEN/NOTIFY` for multi-instance SSE | `INC-09` | `mission.outbox.ts` | Events fan out cleanly across `>=2` API replicas | Medium |
| 13. Connect approved SMS/email/push, routing, and telemetry providers | `INC-10`, `INC-11`, `INC-12` | `notification-provider.ts`, `routing-provider.ts` | Signed webhooks & live ETA verified; fallbacks stay truthful | Large (External) |

## P3 — Low (Polish & Optional Enhancements)

| Task | Finding / Inc ID | Affected Files | Acceptance Criteria | Complexity |
|---|---|---|---|---|
| 14. Remove 5 unused legacy frontend files | `AUDIT-ERR-07` / `INC-18` | `PortalScaffoldPage`, `MapViewportPlaceholder`, `PortalLayout`, `AppHeader`, `AppFooter` | Clean dead-code removal with build/tests green | Small |
| 15. Fix mobile `375px` header alignment & table count phrasing | `AUDIT-ERR-08`, `AUDIT-ERR-09` | `WorkspaceShellPage.tsx`, docs | `text-left sm:text-right`; docs consistently state `114 domain + schema_migrations (115 total)` | Small |
| 16. Bundle `@fontsource/*` for air-gapped typography | `AUDIT-ERR-10` | `frontend/package.json`, `index.html` | Fonts load offline without Google CDN | Small |
| 17. Optional vector map tiles & 3D map mode | `INC-13` | `TricityOperationsMap.tsx` | Approved `VITE_MAP_STYLE_URL` configured if online tiles desired | Medium–Large |
