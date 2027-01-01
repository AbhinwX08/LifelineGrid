# LIFELINE GRID — Round 2 Improvement Roadmap

| Track | Priority | Recommendation | Why Needed | Complexity | Acceptance Criteria |
| --- | --- | --- | --- | --- | --- |
| **A. Architecture** | P2 | Reconcile `schema_migrations` row `0035` on live demo PG | Keep migration tracker exact | Low | `SELECT COUNT(*) FROM schema_migrations` == `36` |
| **A. Architecture** | P2 | Split >1,000-line modules (`referral.service.ts`, `clinician.routes.ts`, `DashboardAssistantWidget.tsx`, `DispatcherDarkMapPanel.tsx`) | Improve maintainability & review speed | High | Runtime modules mostly <800 lines with tests green |
| **A. Architecture** | P2 | Debounce `/fleet/relay/scores` snapshot writes on GET | Cut write amplification (`49.30 ms` → `<15 ms`) | Low | Identical fingerprint skips write; read latency `<15 ms` |
| **A. Architecture** | P3 | Generate OpenAPI 3.1 contract from Zod schemas | Authoritative API docs for integrators | Medium | `/api/v1/openapi.json` matches mounted routes |
| **B. Security & Privacy** | P1 (Pilot) | External pen-test, KMS secret rotation, TLS/WAF, DPDP/HIPAA review | Required before real patient data | High | Signed audit report, 0 critical/high findings |
| **B. Security & Privacy** | P2 | Review auth requirement on `POST /api/v1/public-stats/refresh` | Prevent unauthenticated upstream refresh pressure | Low | Either auth-gated or documented public cooldown policy |
| **C. Reliability** | P1 (Pilot) | Execute `backup-postgres.sh` & `restore-verify.sh` drills + PITR | Durable disaster recovery | Medium | Verified clean restore matching checksums & row counts |
| **C. Reliability** | P2 | Wire APM / error-reporting adapter into `ErrorBoundary` & Pino | Production diagnostics | Medium | Zero-PII alert traces visible in monitoring |
| **D. Healthcare Integration** | P1 (Pilot) | Replace simulated GPS, hospital bed feeds, SMS/email, and AI placeholders with vetted sandboxed/live partners | Real-world operational value | High | Contracted providers verified with provenance flags |
| **E. Product & UX** | P2 | Execute dedicated **Intelligent Chatbot, Voice & Command Responsiveness** 60-checkpoint pass | Polish greetings, calm tone, voice fallbacks, latency | Medium | All 6 chatbots re-verified across text & voice |
| **E. Product & UX** | P2 | Execute dedicated **Dashboard Simplification, Information Clarity & Visual Cleanup** 60-checkpoint pass | Simpler English, lower density, unified design tokens | Medium | Reduced hex fragmentation & clearer visual hierarchy |
| **E. Product & UX** | P3 | Self-host `Manrope`, `DM Sans`, `IBM Plex Mono`; remove `d3-scale` & duplicate `motion` | Offline resilience & smaller bundles | Low | Zero external Google Font / `.pbf` 404s |
| **F. Testing** | P2 | Run 6 gated PG/Redis concurrency suites (`RUN_PG_CONCURRENCY_TESTS=1`) in isolated CI | Verify true multi-connection locks & crash recovery | Medium | All 86 backend files green in CI |
| **F. Testing** | P3 | Update 2 stale E2E specs (`three-stage-multitab-launch`, `login-workspace-context`) | Eliminate false Playwright failures | Low | Full E2E matrix green |
