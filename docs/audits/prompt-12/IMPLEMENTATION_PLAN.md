# Prompt 12 — Implementation Plan

1. **Carry-forward copy polish (P3):** Remove `Scheduled:` prefix in `LandingPage.tsx` and `PortalScaffoldPage.tsx`; update `server.ts` startup log message.
2. **Graceful shutdown & SSE hardening (P2):**
   - Enhance `mission.outbox.ts` with `activeStreamCount` & `shutdown()`.
   - Enhance `mission.routes.ts` SSE stream with `id: ${event.eventId}`, `MAX_SSE_CONNECTIONS`, and idempotent cleanup on both `req.on('close')` and `res.on('close')`.
   - Enhance `server.ts` to terminate SSE streams and idle sockets cleanly during `SIGINT`/`SIGTERM`.
   - Enhance `useMissionSse.ts` with bounded `seenIdsRef`, `online`/`offline` listeners (`CONNECTION UNAVAILABLE`), and clean teardown.
3. **Command Centre staleness UX (P2):**
   - Add live elapsed-age readout + amber `STALE SNAPSHOT` banner (>60s) + clear factual timestamp copy in `TricityCommandCentre.tsx`.
4. **Concurrency, Failure-Recovery & Load Tests (P1):**
   - Create `backend/tests/resilience.test.ts` testing Scenarios A–F (`Promise.all` simultaneous assignment, concurrent hospital acceptance, destination change safety, escalation + transition preservation, intake idempotency, family duplicate safety), notification/routing failure isolation, mid-transaction rollback, and a measured concurrent read baseline (`p50`/`p95`/`p99` clearly labelled PGlite WASM).
5. **Playwright Failure-Recovery & Responsive Checks:**
   - Extend `tests/e2e/lifeline-grid.spec.ts` with offline/error banner, unauthorized route redirect, map fallback resilience, session refresh persistence, and fresh `375`/`768`/`1280`/`1440` screenshots + `axe-core` audit.
6. **Final Verification & Report:**
   - Run `typecheck`, `db:reset`, `db:reset:tricity`, `npm test`, `npm run build`, `npm audit --omit=dev`, and `npx playwright test`.
   - Write `docs/audits/PROMPT_12_FINAL_REPORT.md` and STOP before Prompt 13.
