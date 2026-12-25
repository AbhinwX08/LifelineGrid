# Testing Strategy

Lifeline Grid follows a layered testing pyramid across backend, database, frontend, and end-to-end flows.

## Phase 1 (Implemented)
- **Backend Unit & HTTP Integration Tests** (`backend/tests/` via Vitest + Supertest):
  - Liveness endpoint (`GET /api/v1/health/live`) returns `200` with standardized envelope and `x-request-id`.
  - Readiness endpoint (`GET /api/v1/health/ready`) accurately reports database state (`not_configured` when `DATABASE_URL` is empty).
  - Unknown routes return structured `404` JSON without leaking stack traces.
  - Validation middleware rejects malformed requests with structured `400` field details.
  - Auth & RBAC middleware fail closed (`401` unauthenticated, `403` wrong role).
  - Password hashing utility (`crypto.scrypt`) verifies matching passwords and rejects mismatches using constant-time comparison.

## Planned (Prompts 02–15)
- **Database Integration Tests**: Migration up/rollback checks, unique active-assignment invariants, PostGIS distance queries (Prompt 02).
- **Auth & Security Tests**: Session lifecycle, token rotation, cross-role isolation, IDOR prevention (Prompt 03).
- **Domain Engine Tests**: Allocation scoring determinism, hospital referral clinical-priority ordering, rejection flagging (Prompts 05–06).
- **Frontend Component & E2E Tests**: Vitest + React Testing Library + Playwright across Patient, Ambulance, Hospital, and Admin portals (Prompts 09–15).
- **Visual & Accessibility Audits**: Responsive viewports (`375px`, `768px`, `1024px`, `1440px`), keyboard navigation, contrast checks, reduced motion.
