# LIFELINE GRID — PILOT SCOPE

**Phase:** Prompt 16 (Controlled Pilot Simulation & Operational Validation)  
**Date:** 2026-12-25  
**Operating Area (Synthetic):** Tricity Cluster (Chandigarh, Mohali, Panchkula + legacy demo-metro zones)  
**Data Classification:** **100% Synthetic / Demonstration Data** (zero real patients, zero real emergency dispatch calls)

---

## 1. Included in Supervised Synthetic Pilot Scope

- **Public Website & Intake:** Reference-inspired public website (`/`), rapid emergency intake (`/intake`), token-protected family mission status (`/family-status`), authentication (`/login`), and style guide (`/style-guide`).
- **All Six Role-Based Workspaces:**
  1. `PATIENT` (`/patient`) — own Care Missions, quick intake link, family status link, `112`/`108` call strip.
  2. `DISPATCHER` (`/dispatcher`) — Tricity Command Centre, 2D operations map, Fleet Readiness & Coverage Guard charts, Eligibility-first recommendations, human-authorized assignment, referrals, escalations.
  3. `AMBULANCE` (`/ambulance`) — mobile-first assigned mission actions, one-tap shift readiness check-in (`TRUSTNET`), escalation, handover submission.
  4. `HOSPITAL` (`/hospital`) — incoming referral queue, explicit accept/decline/clarification actions, capacity confirmation, handover acknowledgement.
  5. `CLINICIAN` (`/clinician`) — scoped referral packet review & verification provenance boundary.
  6. `ADMIN` (`/admin`) — organization governance, TRUSTNET oversight, append-only audit search/export, analytics, operational incidents, service health.
- **Core Backend Intelligence & Integrity:** Care Mission state machine, TRUSTNET 5-state truth model, mandatory eligibility before ranking, District Coverage Guard, closed-loop referrals, CSRF double-submit protection, RBAC/tenant isolation, graceful SSE drain + polling fallback.

## 2. Explicitly Excluded from Pilot Scope

- Connecting to live **112** / **108** national or state emergency dispatch networks.
- Dispatching real ambulances or admitting real patients based on Lifeline Grid outputs.
- Automated clinical diagnosis, triage scoring, or autonomous ambulance dispatch (all assignment/referral decisions remain human-authorized).
- Real SMS, email, or push notifications to real patients or family contacts.
- Live road-traffic routing or real-time vehicle GPS ingestion.
- Handling real Protected Health Information (PHI) or real personally identifiable records.

## 3. Integration & Data Provenance Status

| Capability | Pilot State | Truthful UI Label |
|---|---|---|
| Core Relational DB & Auth | **GENUINELY OPERATIONAL** (isolated PGlite locally; Postgres 16 + PostGIS 3.4 target in staging) | `SYNTHETIC DEMO DATA` |
| In-App Notifications | **GENUINELY OPERATIONAL** | `IN_APP` active |
| External SMS / Email / Push | **UNCONFIGURED / DISABLED** | `NOT_CONFIGURED` / `UNAVAILABLE` |
| Road Routing & Traffic | **SIMULATED** | `SIMULATED_HAVERSINE_FALLBACK` / `SIMULATED ETA` |
| Vehicle GPS Locations | **SIMULATED** | `SIMULATED_LOCATION` |
| Map Tiles | Offline 2D SVG coordinate canvas + List View (optional MapLibre via env) | Offline fallback active |
| Scheduled Expiry Sweeps | On-demand during reads (no standalone cron daemon) | `UNKNOWN` in Admin Service Health |

## 4. Human-Approval Boundaries

Every consequential operational decision requires explicit action by an authenticated, authorized human role:
- Ambulance assignment & Coverage Guard overrides → `DISPATCHER`
- Shift readiness verification & mission escalation → `AMBULANCE_CREW` / Supervisor
- Hospital acceptance, decline, clarification, capacity confirmation, and handover ack → `HOSPITAL`
- Referral packet review → `CLINICIAN`
- Organization verification / suspension → `ADMIN`

## 5. Pre-Conditions Before Expanding Beyond Synthetic Exercises

1. Execute PostgreSQL 16 + PostGIS 3.4 migrations (`0000`, `0005`) and rollback verification in staging/CI.
2. Build and smoke-test hardened Docker images (`runtime-backend`, `runtime-frontend`) and Nginx SSE config.
3. Run live `backup-postgres.sh` / `restore-verify.sh` drills and HTTP load tests (`k6` / Artillery).
4. Complete third-party penetration testing and obtain formal institutional/clinical/regulatory approvals.
