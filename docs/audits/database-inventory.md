# Database Inventory (Audit Snapshot)

- **Active Local Engine**: Embedded PostgreSQL (`@electric-sql/pglite 0.6.4`, Apache-2.0) persisted at `infrastructure/pglite-data/`.
- **Production / Docker Target**: PostgreSQL 16 + PostGIS 3.4 (`pg` pool via `DATABASE_URL`).
- **Migrations Applied Locally**: `0001`, `0002`, `0003`, `0004`, `0006`, `0007`, `0008` (**7** tracked in `schema_migrations`). Skipped on PGlite: `0000_init_extensions.sql`, `0005_postgis_spatial.sql`.
- **Total Domain Tables**: **109** (`CREATE TABLE` across `0001`–`0008`) + `schema_migrations` = **110 tables**.

| Migration | Domain | Table Count | Key Tables | Active Data Status |
| :--- | :--- | :---: | :--- | :--- |
| `0001` | A. Identity & Tenant | 10 | `tenants`, `organizations`, `roles`, `permissions`, `role_permissions`, `users`, `user_roles`, `organization_memberships`, `service_accounts`, `user_sessions` | Actively used (`service_accounts` schema-only) |
| `0001` | B. Patient & Intake | 6 | `patient_profiles`, `emergency_contacts`, `incident_categories`, `incident_location_records`, `emergency_requests`, `emergency_assessments` | Actively used |
| `0001` | C. Ambulance Fleet | 11 | `ambulance_operators`, `ambulance_types`, `ambulance_service_zones`, `ambulances`, `ambulance_equipment`, `ambulance_equipment_checks`, `ambulance_crews`, `crew_members`, `crew_shift_records`, `ambulance_status_history`, `ambulance_location_history` | Actively used (4 vehicles missing crew/shift rows) |
| `0002` | D. TRUSTNET Core | 7 | `evidence_types`, `verification_sources`, `verification_policies`, `resource_evidence`, `verification_records`, `evidence_expiry_records`, `resource_state_history` | Actively used |
| `0002` | E. Care Mission Core | 8 | `care_missions`, `mission_participants`, `mission_status_history`, `mission_events` *(append-only)*, `mission_notes`, `mission_documents`, `mission_versions`, `mission_closures` | Actively used (`notes`/`documents`/`versions` schema-only) |
| `0003` | H. Hospitals & Capacity | 10 | `hospital_service_zones`, `hospitals`, `hospital_departments`, `hospital_services`, `facility_capabilities`, `facility_capability_evidence`, `facility_operating_hours`, `facility_capacity_records`, `facility_availability_observations`, `hospital_staff` | Actively used |
| `0003` | F. Eligibility & Assignments | 10 | `eligibility_rule_sets`, `ambulance_recommendations`, `recommendation_candidates`, `eligibility_results`, `eligibility_rule_results`, `assignment_decline_reasons`, `ambulance_assignments` *(exclusive unique indexes)*, `assignment_decisions`, `assignment_override_records`, `coverage_impact_records` | Seeded; Prompt 06 API pending |
| `0003` | G. Routes & Traffic | 9 | `route_plans`, `route_versions`, `route_legs`, `route_waypoints`, `route_alternatives`, `route_events`, `traffic_observations`, `traffic_priority_requests`, `traffic_priority_responses` | Seeded; Prompt 07 API pending |
| `0004` | I. Clinicians | 3 | `clinician_profiles`, `professional_credentials`, `clinical_authorizations` | Actively used |
| `0004` | J. Referrals & Tokens | 13 | `referral_rejection_reasons`, `referral_requests`, `referral_packets`, `referral_packet_versions`, `referral_authorship_records`, `referral_review_records`, `referral_tokens` *(SHA-256 hash)*, `referral_recipients`, `referral_decisions`, `referral_clarifications`, `referral_expiry_records`, `referral_notifications`, `referral_handover_records` | Seeded; Prompt 08 API pending |
| `0004` | K. Audit, Sync & Declines | 10 | `audit_events` *(append-only)*, `notification_records`, `notification_preferences`, `event_delivery_records`, `event_idempotency_records`, `offline_sync_batches`, `offline_sync_events`, `synchronization_conflicts`, `provider_decline_policy_thresholds`, `provider_decline_reviews` | Actively used |
| `0006` | Auth Extensions | 4 | `password_reset_tokens`, `user_invitations`, `login_attempts`, `break_glass_access_requests` | `login_attempts` active; others ready |
| `0007` | Mission Orchestrator | 5 | `mission_exceptions`, `mission_duplicate_signals`, `mission_outbox_events`, `mission_public_access_tokens`, `emergency_contact_configs` | Actively used |
| `0008` | TRUSTNET Extensions | 3 | `trustnet_passports`, `shift_readiness_checks`, `operational_issues` | Actively used |

## Key Schema Risks Found

1. **Naming inconsistency**: `trustnet_passports.verification_status` uses `'SUSPENDED'`, while `resource_evidence.verification_state`, `resource_state_history.new_state`, and `ambulances.readiness_state` use `'SUSPENDED_OUT_OF_SERVICE'`.
2. **Missing polygon data**: `ambulance_service_zones.boundary_geojson` and `hospital_service_zones.boundary_geojson` are `NULL` across all 3 seeded zones.
3. **Partial fleet coverage**: `AMB-H2`, `AMB-H3`, `AMB-M4`, and `AMB-M5` have no `ambulance_crews` or `crew_shift_records`.
4. **Cascade check**: `shift_readiness_checks` uses `ON DELETE CASCADE` on `crew_shift_records` and `ambulances` — fine for dev resets, but in production consider `ON DELETE RESTRICT` to preserve historical shift verification records.
5. **PostGIS untested live**: `0005_postgis_spatial.sql` has not been executed against a real PostGIS server.
