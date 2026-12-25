# Backend Module Convention

Each platform module lives under `backend/src/modules/<module>/` and follows a strict layered structure:

```text
<module>/
├── <module>.routes.ts       # Express router + middleware wiring (auth, RBAC, Zod validation)
├── <module>.controller.ts   # HTTP request/response translation only
├── <module>.service.ts      # Business logic, state transitions, domain invariants
├── <module>.repository.ts   # Parameterized PostgreSQL/PostGIS queries (no business logic)
├── <module>.schemas.ts      # Zod validation schemas for params/query/body
└── <module>.types.ts        # Module-scoped TypeScript interfaces
```

## Phase 1 Status

- **Implemented**: `health/` (liveness, readiness, DB/PostGIS & integration status).
- **Registered & fail-closed stubs**: `auth`, `emergencies`, `patients`, `fleet`, `allocation`, `tracking`, `routing`, `hospitals`, `referrals`, `notifications`, `admin`, `simulation`, `analytics` (wired in `modules/index.ts`, implemented incrementally in Prompts 03–08).
