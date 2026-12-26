# 10 — End-to-End Workflow Traceability

**Legend:** `VERIFIED` (connected UI → API → DB in live repo), `REPORTED` (verified earlier in same session), `PARTIAL` (simulated/external dependency absent), `NOT TESTED` (requires external tooling/infra).

| # | Workflow | Frontend Surface(s) | Backend Router / Service | DB Persistence / Reuse | End-to-End Status | Caveats |
|---|---|---|---|---|---|---|
| 1 | Public Landing & Network Stats | `LandingPage.tsx` | `GET /api/v1/public/stats` | Live query across orgs/hospitals/ambulances/missions/referrals | `VERIFIED` | Clearly tagged `SYNTHETIC_DEMO_ENVIRONMENT` |
| 2 | Public Emergency Intake | `EmergencyIntakePage.tsx` | `/api/v1/public` (`publicIntakeRouter`) + `/missions` | `care_missions`, `mission_events` | `VERIFIED` / `REPORTED` | Dedicated `/emergencies` stub still returns `501` |
| 3 | Family Status Lookup | `FamilyStatusPage.tsx` | `/api/v1/public/family`, `/family-referrals` | `referral_requests`, tokens | `VERIFIED` / `REPORTED` | External SMS/email delivery unconfigured |
| 4 | Multi-Role Sign-In & Routing | `LoginPage.tsx`, `WorkspaceSelectorPage.tsx` | `/api/v1/auth` | Sessions, memberships, roles | `VERIFIED` | `LoginPage` ignores `?workspace=` query param (UX only) |
| 5 | Patient Portal & Contacts | `PatientDashboardPage.tsx` | `/api/v1/patients` | Profiles, contacts, missions, hospitals | `VERIFIED` / `REPORTED` | Simulated nearby distances |
| 6 | Eligibility-First Dispatch & Coverage Guard | `DispatcherDashboardPage.tsx` | `/api/v1/allocation`, `/coverage`, `/command-centre` | Recommendations, overrides, audit trail | `VERIFIED` / `REPORTED` | `SIMULATED_HAVERSINE_FALLBACK` ETA |
| 7 | TRUSTNET One-Tap Shift Check-In | `AmbulanceDashboardPage.tsx` | `/api/v1/trustnet`, `/fleet` | Evidence passports, shift check-ins | `VERIFIED` / `REPORTED` | Expiry sweep runs on-demand, not via cron |
| 8 | Hospital Incoming Referrals & Capacity | `HospitalDashboardPage.tsx` | `/api/v1/hospitals`, `/referrals` | Capacity snapshots, referral decisions | `VERIFIED` / `REPORTED` | Live bed hardware feed unconfigured |
| 9 | Shared Clinical Coordination (Crew ↔ Clinician) | `CrewClinicalCoordinationPanel.tsx`, `ClinicianReviewPanel.tsx` | `/api/v1/coordination`, `/clinicians` | Zero new tables; reuses `referral_*`, `mission_*`, `audit_events` | `VERIFIED` / `REPORTED` | Dual `referral:review` / `referral.review` mitigation active |
| 10 | Admin Governance & Audit Export | `AdminDashboardPage.tsx`, `AdminEcosystemViews.tsx` | `/api/v1/admin` (`adminGovernanceRouter`, `adminEcosystemRouter`) | Org verifications, evidence oversight, audit logs | `PARTIAL` | Raw `<a href="/api/v1/admin/audit/export">` fails on split-origin preview |
| 11 | Dedicated Tracking / Routing / Offline Sync / Notifications / Analytics | None (module stubs) | `/tracking`, `/routing`, `/sync`, `/notifications`, `/analytics` | Schema tables exist | `501 NOT_IMPLEMENTED` | Planned module endpoints remain stubbed |
