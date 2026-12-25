# Database Architecture (PostgreSQL 16 + PostGIS / Embedded PGlite)

Lifeline Grid preserves the **Node.js 24 + TypeScript + Express 5 + `pg`** modular monolith stack established in Prompt 01.

## Dual Runtime Adapter (`backend/src/config/database.ts`)

| Engine | Env Setting | Purpose | PostGIS Support |
| :--- | :--- | :--- | :--- |
| **PostgreSQL 16 + PostGIS 3.4** | `DATABASE_ENGINE=postgres` + `DATABASE_URL` | Docker, staging, production, CI | Yes (`0005_postgis_spatial.sql` auto-applied) |
| **Embedded PGlite WASM (`@electric-sql/pglite`, Apache-2.0)** | `DATABASE_ENGINE=pglite` | Zero-Docker local dev (`../infrastructure/pglite-data`) & isolated in-memory tests (`memory://`) | No (canonical `lat`/`lng` + GeoJSON stored; PostGIS skipped honestly) |
| **Disabled** | `DATABASE_ENGINE=none` | Phase 1 foundation-only health checks | No |

> **Why PGlite?** Docker, `psql`, and Homebrew are not installed on the current macOS workspace. Embedded WASM PostgreSQL executes the **exact same PostgreSQL SQL DDL, CHECK constraints, partial UNIQUE indexes, transactions, and append-only triggers** without mocking data in memory arrays.

## Domain Organization (101+ Tables Across 11 Domains)

- **A. Identity & Multi-Tenancy** (`0001`, `0006`): `tenants`, `organizations`, `roles`, `permissions`, `role_permissions`, `users`, `user_roles` (with `jurisdiction_codes`), `organization_memberships` (with `sub_role`), `service_accounts`, `user_sessions` (rotation + replay family + active workspace), `password_reset_tokens`, `user_invitations`, `login_attempts`, `break_glass_access_requests`.
- **B. Patient & Emergency Intake** (`0001`): `patient_profiles` (minimal data — no Aadhaar), `emergency_contacts`, `incident_categories`, `incident_location_records`, `emergency_requests`, `emergency_assessments`.
- **C. Ambulance Fleet Management** (`0001`): `ambulance_operators`, `ambulance_types`, `ambulance_service_zones`, `ambulances`, `ambulance_equipment`, `ambulance_equipment_checks`, `ambulance_crews`, `crew_members`, `crew_shift_records`, `ambulance_status_history`, `ambulance_location_history`.
- **D. TRUSTNET Verification** (`0002`): `evidence_types`, `verification_sources`, `verification_policies`, `resource_evidence`, `verification_records`, `evidence_expiry_records`, `resource_state_history`.
- **E. Care Mission Core** (`0002`): `care_missions`, `mission_participants`, `mission_status_history`, `mission_events` (append-only trigger), `mission_notes`, `mission_documents`, `mission_versions`, `mission_closures`.
- **F. Eligibility-First & Assignments** (`0003`): `eligibility_rule_sets`, `ambulance_recommendations`, `recommendation_candidates`, `eligibility_results`, `eligibility_rule_results`, `assignment_decline_reasons`, `ambulance_assignments` (partial unique exclusivity indexes), `assignment_decisions`, `assignment_override_records`, `coverage_impact_records`.
- **G. Versioned Two-Leg Routes & Traffic** (`0003`): `route_plans`, `route_versions`, `route_legs`, `route_waypoints`, `route_alternatives`, `route_events`, `traffic_observations`, `traffic_priority_requests`, `traffic_priority_responses`.
- **H. Hospitals & Capacity Separation** (`0003`): `hospital_service_zones`, `hospitals`, `hospital_departments`, `hospital_services`, `facility_capabilities`, `facility_capability_evidence`, `facility_operating_hours`, `facility_capacity_records`, `facility_availability_observations`, `hospital_staff`.
- **I. Clinician / Referral Author** (`0004`): `clinician_profiles`, `professional_credentials`, `clinical_authorizations`, `referral_authorship_records`, `referral_review_records`.
- **J. Referral Token & Acceptance Engine** (`0004`): `referral_rejection_reasons`, `referral_requests`, `referral_packets`, `referral_packet_versions`, `referral_tokens` (SHA-256 hash only), `referral_recipients`, `referral_decisions`, `referral_clarifications`, `referral_expiry_records`, `referral_notifications`, `referral_handover_records`.
- **K. Audit, Notifications, Offline Sync & Decline Reviews** (`0004`): `audit_events` (append-only trigger), `notification_records`, `notification_preferences`, `event_delivery_records`, `event_idempotency_records`, `offline_sync_batches`, `offline_sync_events`, `synchronization_conflicts`, `provider_decline_policy_thresholds`, `provider_decline_reviews`.
