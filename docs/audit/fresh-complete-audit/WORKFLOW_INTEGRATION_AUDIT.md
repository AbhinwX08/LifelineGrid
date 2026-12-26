# WORKFLOW INTEGRATION AUDIT — End-to-End Workflows 1–9

**Date:** 2026-12-26  
**Execution Environment:** Isolated in-memory PGlite (`memory://`) + Express `5.1.0` `dist/app.js` + live `http://localhost:4000` UI checks.  
**Safety:** Zero mutations executed against `infrastructure/pglite-data/`.

---

## Summary Matrix

| # | Workflow | End-to-End Path Verified | Observed Result | Status | Issue / Note |
|---|---|---|---|---|---|
| **WF-1** | **Patient Emergency Intake** | `POST /public/intake` → DB `care_missions` → Dispatcher `/command-centre/map` → `GET /missions/:id/timeline` | Intake `201` (`CM-2026-SYN-E3FE6D`), `publicStatusToken` issued, map sees mission (`true`), timeline `200` (`1` event). Invalid `:missionId` returned `500` (`FA-003`). | **PASS (minor `FA-003`)** | Add UUID param validation (`FA-003`). |
| **WF-2** | **Ambulance Recommendation** | Fresh mission → `POST /missions/:id/recommendations/evaluate` → eligibility gates + Coverage Guard | Endpoint returned `201` with full 8-gate transparent explanations (`AUTHORIZED_OPERATOR`, `CREW_DUTY_READY`, `EVIDENCE_FRESHNESS`, `REQUIRED_EQUIPMENT`, etc.). **Default seed clock (`SIM_CLOCK` = `2026-12-24`) yielded `0 eligible / 9 excluded` (`FA-005`).** | **PARTIAL (`FA-005`)** | Eligibility engine works faithfully; default seed clock causes stale passports unless `DEMO_CLOCK_MODE=now`. |
| **WF-3** | **Hospital Referral** | Dispatcher `POST /missions/:id/referrals` → Hospital `request-clarification` → `accept` | `create: 201`, `clarify: 200`, `accept: 200` (persisted state transitions, `referral.routes.ts`). | **PASS** | None. |
| **WF-4** | **Ambulance Mission** | Crew login → `GET /fleet/me/workspace` (`MSN-DEMO-001`, `RESOURCE_ASSIGNED`) → `POST /missions/:id/escalations` | `crewWs: 200`, `escalate: 201`. Full UI transitions (`acknowledge`, `transitions`, `arrival`, `handover/initiate`) wired in `CrewBottomRow`. | **PASS** | None. |
| **WF-5** | **TRUSTNET Readiness** | Crew `GET /trustnet/shifts/my-active` → YES `check-in` → NO `report-issue` | `shift: 200`, `checkIn: 201`, `reportIssue: 201`. Evidence timestamps persisted. | **PASS** | Background sweep remains manual (`FA-009`). |
| **WF-6** | **Hospital Trust History** | Hospital `GET /trustnet/hospitals/:hospId/trust-history` (`HOSP-NORTH-02`) | `200`, returns `{ status: "INSUFFICIENT_HISTORY", handoverMatch: { percentage: null, numerator: 0, denominator: 0 } }` — truthful provenance. | **PARTIAL (`FA-006`)** | Only `1` of `92` seeded referrals is `HANDOVER_ACKNOWLEDGED`; Northgate demo card shows `INSUFFICIENT_HISTORY`. |
| **WF-7** | **Family Coordination** | Token → `GET /public/family/status` → `POST /public/family/second-referral` → Dispatcher `GET /family-referrals` | `status: 200`, `2ndRef: 201`, Dispatcher list `200` (`1` request visible). | **PASS** | External SMS/email unavailable (in-app only, expected for demo). |
| **WF-8** | **Clinician Coordination** | Clinician `GET /clinicians/me/overview` → `GET /coordination/missions/:id/packet` → `EventSource /missions/:id/stream` | `clinOv: 200` (`2` packets), `coord: 200`. **SSE stream returned `403 FORBIDDEN` (`FA-002`)**. | **PARTIAL (`FA-002`)** | Clinician SSE stream blocked by mission participant guard (`FA-002`). |
| **WF-9** | **Admin Governance** | Admin login → `GET /admin/organizations` → `GET /admin/audit/export` CSV | `orgs: 200` (`10`), `csv: 200` (`text/csv; charset=utf-8`, `lifeline-audit-redacted.csv`). Org verify & incident resolve wired and verified in `admin-ecosystem.test.ts`. | **PASS** | None. |

---

## Overall Workflow Counts
- **Total Workflows Audited:** **9**
- **PASS:** **6** (`WF-1`, `WF-3`, `WF-4`, `WF-5`, `WF-7`, `WF-9`)
- **PARTIAL:** **3** (`WF-2` seed clock `FA-005`, `WF-6` sparse demo history `FA-006`, `WF-8` clinician SSE `403` `FA-002`)
- **BROKEN:** **0**
