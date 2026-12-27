# LifelineGrid Documentation Index

> Central documentation hub for LifelineGrid (consolidated during the Master Engineering Audit).
> **Prototype Notice:** LifelineGrid is a synthetic-data emergency coordination prototype — not an operational emergency dispatch service.

## Canonical Engineering Guides

| Document | Purpose |
|---|---|
| [../README.md](../README.md) | Concise repository entry point & quick start |
| [architecture/system-architecture.md](architecture/system-architecture.md) | High-level modular monolith & 7-interface architecture |
| [architecture/frontend-architecture.md](architecture/frontend-architecture.md) | React 19 + Vite 6 + Tailwind v4 workspace architecture |
| [architecture/auth-and-security.md](architecture/auth-and-security.md) | Cookie/JWT auth, RBAC, CSRF, tenant isolation |
| [architecture/database-design.md](architecture/database-design.md) | PostgreSQL 16 + PostGIS 3.4 & PGlite schema design |
| [architecture/allocation-engine.md](architecture/allocation-engine.md) | Eligibility-first ambulance allocation & fallback |
| [architecture/hospital-referral.md](architecture/hospital-referral.md) | Referral lifecycle, care offers, & bed ledger |
| [architecture/tech-stack.md](architecture/tech-stack.md) | Technology stack & versions |
| [api/api-architecture.md](api/api-architecture.md) | REST API conventions & module routing |
| [database/database-architecture.md](database/database-architecture.md) | Database schema, migrations (`0000`–`0019`), & seeding |
| [database/migration-guide.md](database/migration-guide.md) | Migration workflow & rollback scripts |
| [database/seed-scenarios.md](database/seed-scenarios.md) | Core, Tricity, Expanded, & Scale-10x synthetic profiles |
| [realtime/sse-and-polling.md](realtime/sse-and-polling.md) | Transactional outbox, Redis Pub/Sub, SSE, & polling |
| [mission-lifecycle/state-machine.md](mission-lifecycle/state-machine.md) | Canonical Care Mission transition engine |
| [trustnet/trustnet-architecture.md](trustnet/trustnet-architecture.md) | Evidence Passports, freshness, & 5 truth states |
| [deployment/DEPLOYMENT_GUIDE.md](deployment/DEPLOYMENT_GUIDE.md) | Docker Compose, Nginx, & deployment guide |
| [testing/browser-verification.md](testing/browser-verification.md) | Test suites & browser verification strategy |

## Master Engineering Audit Suite (`docs/audit/`)

- [00-executive-audit-summary.md](audit/00-executive-audit-summary.md)
- [01-repository-inventory.md](audit/01-repository-inventory.md)
- [02-backend-deep-audit.md](audit/02-backend-deep-audit.md)
- [03-database-and-data-integrity.md](audit/03-database-and-data-integrity.md)
- [04-security-audit.md](audit/04-security-audit.md)
- [05-testing-and-validation.md](audit/05-testing-and-validation.md)
- [06-reliability-and-failure-matrix.md](audit/06-reliability-and-failure-matrix.md)
- [07-performance-and-scalability.md](audit/07-performance-and-scalability.md)
- [08-frontend-backend-contracts.md](audit/08-frontend-backend-contracts.md)
- [09-documentation-reorganization.md](audit/09-documentation-reorganization.md)
- [10-remediation-register.md](audit/10-remediation-register.md)
- [11-frontend-ui-ux-handoff.md](audit/11-frontend-ui-ux-handoff.md)
- [12-final-engineering-verdict.md](audit/12-final-engineering-verdict.md)

## Consolidated Historical & Operational Reports (`docs/reports/`)

All 25 former root-level operational, pilot, deployment, and dashboard implementation reports have been consolidated into `docs/reports/` to keep the repository root clean while preserving full engineering traceability.

## Module-Local Reference READMEs (intentionally kept adjacent to code/config)

- [../backend/src/modules/README.md](../backend/src/modules/README.md) — Backend module conventions
- [../database/README.md](../database/README.md) — Database directory guide
- [../database/config/postgres.md](../database/config/postgres.md) — PostgreSQL configuration notes
- [../database/seeds/README.md](../database/seeds/README.md) — Seed profile runner notes
- [../design-system/lifeline-grid/MASTER.md](../design-system/lifeline-grid/MASTER.md) — Visual design system master spec
- [../infrastructure/README.md](../infrastructure/README.md) — Infrastructure & Nginx configs
- [../tests/README.md](../tests/README.md) — E2E & frontend test runner notes
