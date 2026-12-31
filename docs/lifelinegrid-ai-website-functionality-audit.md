# Lifeline Grid — Actual Website & Six-Dashboard Functionality Audit (Post-Prompt 1.6)

**Date:** 2026-12-31  
**Source of Truth:** Actual live repository, running Express 5 API (`127.0.0.1:4000`), React/Vite frontend (`127.0.0.1:5173`), and PostgreSQL 16.4 + PostGIS 3.4.3 (`lifeline_ci`, `29` migrations).

---

## 1. Six-Dashboard Actual Functionality Inventory

| Dashboard / Route | Assistant | Implemented & Live (Synthetic DB) | Simulated / Fallback | Unconfigured / Future Scope |
|---|---|---|---|---|
| **Patient** (`/patient`) | **MIRA** | Care Mission status (`CM-*`), emergency intake submission, health overview cards, family tracking links (`family_referral_requests`), medical records/history panel, nearby hospitals, MIRA RAG + live own-mission lookup | Vitals labeled `DEMO DATA` / `Outdated` / `MANUAL_ENTRY`; map coordinates synthetic | Real ambulance dispatch, live EHR sync, clinical triage, live ABDM/108 hook |
| **Dispatcher** (`/dispatcher`) | **VECTOR** | Active Care Mission queue, eligibility-first recommendations, human overrides, TRUSTNET 5-state verification drawer (`Verification`), Coverage Guard warnings, Tricity 3D map, live SSE fan-out, VECTOR RAG + live tenant snapshot | Haversine ETA fallback when routing unconfigured; synthetic incidents & fleet positions | Live OSRM routing, live traffic feed, autonomous dispatch (prohibited by policy) |
| **Ambulance Crew** (`/ambulance`) | **RELAY** | One-Tap Shift Check-In (`+2h` validity), assignment acknowledgement, mission-stage updates, operational escalations, crew maintenance panel, 3D Anatomy viewer (reference-only), offline draft rules, RELAY RAG + live fleet aggregate | Simulated map ETA (`ETA unavailable` without routing feed) | Live GPS telemetry, autonomous mission acceptance, voice commands beyond browser STT |
| **Hospital** (`/hospital`) | **HAVEN** | Incoming referral queue (`ACCEPT`/`DECLINE`/`NEEDS_CLARIFICATION`), 3-Tile ER Arrival Strip, hospital campus 3D view, department directory, equipment/roster panel, bed ledger & reconciliation view, TRUSTNET drawer, HAVEN RAG + org-scoped live referral/bed snapshot | Synthetic facility data; `bed_rows = 0` honestly reported as `UNCONFIRMED` | Live HMIS/EHR bed sensors, `haven-avatar.png` portrait upload (pending) |
| **Clinician** (`/clinician`) | **CLARITY** | Clinical Intelligence Workspace (Orbital hub, Referral Packet Folders, Handover Records, Tasks, Specialties/Affiliations/Schedule), 3D Anatomy GLB viewer, vital-data freshness labels, CLARITY RAG + tenant provenance snapshot | Demo vitals clearly marked `DEMO DATA` / `Outdated` | External independent specialist network, live EHR sync, diagnostic/prescribing AI (prohibited) |
| **Admin** (`/admin`) | **SENTINEL** | Command Centre, Unified System Monitoring, Connections Hub, TRUSTNET evidence lifecycle, redacted audit CSV export, RBAC/org governance, Live Simulation Orchestrator (`SYNTHETIC ONLY`), SENTINEL RAG + live ecosystem snapshot | Simulation disabled in production; synthetic demo metrics | External cloud LLM keys, paid cloud TTS, SMS/email webhook activation |

## 2. Documentation vs. Live Implementation Differences

- **Backend stack:** Blueprint recommended Python FastAPI; **actual live backend is Node.js / Express 5 + TypeScript modular monolith**.
- **Clinician Dashboard:** Earlier blueprint (`CLARITY-001`) did not specify a dedicated Clinician page; **live repo implements `/clinician`**.
- **Family Access:** Earlier blueprint (`MIRA-097`) did not specify family access; **live repo implements `family_referral_requests` and `/family-status`**.
- **Organization Management:** Earlier blueprint (`SENTINEL-015`) omitted an org management screen; **live repo implements Admin org & TRUSTNET verification lifecycle views**.
- **External Integrations:** ABDM, e-RaktKosh, live OSRM, live traffic, live EHR/HMIS, and paid cloud LLM/TTS are **NOT IMPLEMENTED / UNCONFIGURED** in this prototype.
