# Database Design (19-Entity Architecture)

Target engine: **PostgreSQL 16+** with **PostGIS 3.4+** (`SRID 4326`).
Full DDL migrations and fictional seed fixtures are scheduled for **Prompt 02**.

## Entity Catalog & Relationships

| # | Table | Primary Key | Key Columns & Types | Spatial / Integrity Notes |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `roles` | `id` (UUID) | `code` (UNIQUE enum-like: `PATIENT`, `AMBULANCE_PROVIDER`, `HOSPITAL`, `ADMIN`), `description` | Static seed table |
| 2 | `users` | `id` (UUID) | `email` (UNIQUE citext), `phone`, `password_hash`, `role_id` (FK -> `roles`), `city_codes` (`TEXT[]`), `status`, `created_at`, `updated_at` | `password_hash` stores scrypt format; never returned by API |
| 3 | `patient_profiles` | `id` (UUID) | `user_id` (UNIQUE FK -> `users`), `full_name`, `date_of_birth`, `blood_group`, `emergency_contact_json`, `consent_version`, `affordability_tier` | Sensitive PII — strictly owner/admin/assigned-care scoped |
| 4 | `ambulance_providers` | `id` (UUID) | `owner_user_id` (FK -> `users`), `name`, `city_code`, `license_ref`, `verification_status`, `is_demo` | Supports multi-provider fleets per city |
| 5 | `ambulances` | `id` (UUID) | `provider_id` (FK -> `ambulance_providers`), `call_sign` (UNIQUE per provider), `city_code`, `vehicle_type` (`BLS`, `ALS`, `ICU`, `NEONATAL`), `equipment_tags` (`TEXT[]`), `availability_status`, `last_location` (`GEOGRAPHY(Point, 4326)`), `last_heading_deg`, `is_demo` | GiST index on `last_location` |
| 6 | `ambulance_personnel` | `id` (UUID) | `provider_id` (FK), `user_id` (FK nullable), `full_name`, `certification_role`, `assigned_ambulance_id` (FK nullable), `duty_status` | Crew roster for dispatch eligibility |
| 7 | `hospitals` | `id` (UUID) | `admin_user_id` (FK -> `users`), `name`, `city_code`, `location` (`GEOGRAPHY(Point, 4326)`), `address`, `tier`, `verification_status`, `cost_band`, `is_demo` | GiST index on `location` |
| 8 | `hospital_departments` | `id` (UUID) | `hospital_id` (FK -> `hospitals`), `department_code` (`TRAUMA`, `CARDIAC`, `STROKE`, `PEDIATRIC`, `GENERAL_ER`, `ICU`, `BURN`), `receiving_capable` (`BOOLEAN`), `UNIQUE(hospital_id, department_code)` | Primary clinical suitability lookup |
| 9 | `hospital_capacity` | `id` (UUID) | `department_id` (UNIQUE FK -> `hospital_departments`), `total_beds`, `available_beds`, `available_icu_beds`, `diversion_status`, `updated_by` (FK -> `users`), `updated_at` | `CHECK (available_beds >= 0 AND available_beds <= total_beds)` |
| 10 | `emergency_requests` | `id` (UUID) | `requester_user_id` (FK -> `users`), `patient_profile_id` (FK nullable), `city_code`, `pickup_location` (`GEOGRAPHY(Point, 4326)`), `pickup_address`, `reported_category`, `status`, `data_origin` (`live` \| `simulation`), `created_at`, `updated_at` | GiST index on `pickup_location`; index on `(city_code, status, created_at)` |
| 11 | `emergency_assessments` | `id` (UUID) | `emergency_request_id` (FK -> `emergency_requests`), `assessed_by` (FK -> `users`), `severity_level` (`LOW`, `MODERATE`, `HIGH`, `CRITICAL`), `required_department_code`, `required_ambulance_type`, `notes`, `created_at` | Append-only reassessment trail (latest record is active assessment) |
| 12 | `ambulance_assignments` | `id` (UUID) | `emergency_request_id` (FK), `ambulance_id` (FK), `assigned_by` (FK -> `users` nullable for engine), `assignment_status` (`OFFERED`, `ACCEPTED`, `EN_ROUTE`, `ON_SCENE`, `TRANSPORTING`, `COMPLETED`, `CANCELLED`, `REJECTED`), `allocation_score_json`, `assigned_at`, `completed_at` | **Partial UNIQUE indexes** prevent duplicate active assignments (see invariants below) |
| 13 | `ambulance_locations` | `id` (BIGSERIAL) | `ambulance_id` (FK), `emergency_request_id` (FK nullable), `position` (`GEOGRAPHY(Point, 4326)`), `heading_deg`, `speed_kph`, `data_origin` (`live` \| `simulation`), `recorded_at` | Composite index `(ambulance_id, recorded_at DESC)` + GiST index |
| 14 | `routes` | `id` (UUID) | `emergency_request_id` (FK), `ambulance_assignment_id` (FK nullable), `leg_type` (`TO_PICKUP`, `TO_HOSPITAL`), `geometry` (`GEOMETRY(LineString, 4326)`), `distance_meters`, `duration_seconds`, `traffic_delay_seconds`, `is_selected` (`BOOLEAN`), `provider_mode`, `created_at` | Stores selected route alongside alternatives |
| 15 | `referral_tokens` | `id` (UUID) | `token_code` (UNIQUE high-entropy opaque code), `emergency_request_id` (FK), `status` (`ISSUED`, `ACTIVE`, `ACCEPTED`, `REDEEMED`, `EXPIRED`, `REVOKED`), `expires_at`, `created_at` | Prevents spoofed or reused handover credentials |
| 16 | `hospital_referrals` | `id` (UUID) | `emergency_request_id` (FK), `referral_token_id` (FK -> `referral_tokens`), `hospital_id` (FK -> `hospitals`), `department_id` (FK -> `hospital_departments`), `priority_rank`, `estimated_eta_seconds`, `suitability_score_json`, `status` (`PENDING`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CANCELLED`), `created_at`, `responded_at` | Partial UNIQUE index enforces at most one `ACCEPTED` referral per emergency |
| 17 | `referral_decisions` | `id` (UUID) | `referral_id` (FK -> `hospital_referrals`), `decided_by` (FK -> `users`), `decision` (`ACCEPTED` \| `REJECTED`), `reason_code`, `reason_detail`, `flagged_for_review` (`BOOLEAN`), `decided_at` | Immutable decision log; `CHECK` enforces reason on rejection |
| 18 | `notifications` | `id` (UUID) | `recipient_user_id` (FK -> `users`), `emergency_request_id` (FK nullable), `channel` (`IN_APP`, `WEBSOCKET`), `event_type`, `payload_json`, `read_at`, `created_at` | Index `(recipient_user_id, read_at, created_at DESC)` |
| 19 | `audit_logs` | `id` (BIGSERIAL) | `actor_user_id` (FK nullable), `actor_role`, `action`, `entity_type`, `entity_id`, `request_id`, `metadata_json`, `created_at` | Append-only audit stream (no `UPDATE`/`DELETE` grants in app role) |

## Critical Consistency Invariants

To guarantee an emergency request can never enter inconsistent or duplicate dispatch states:

1. **One active ambulance assignment per emergency**:
   ```sql
   CREATE UNIQUE INDEX uq_one_active_assignment_per_emergency
     ON ambulance_assignments (emergency_request_id)
     WHERE assignment_status IN ('OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ON_SCENE', 'TRANSPORTING');
   ```
2. **One active mission per ambulance**:
   ```sql
   CREATE UNIQUE INDEX uq_one_active_assignment_per_ambulance
     ON ambulance_assignments (ambulance_id)
     WHERE assignment_status IN ('OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ON_SCENE', 'TRANSPORTING');
   ```
3. **At most one accepted hospital referral per emergency**:
   ```sql
   CREATE UNIQUE INDEX uq_one_accepted_referral_per_emergency
     ON hospital_referrals (emergency_request_id)
     WHERE status = 'ACCEPTED';
   ```
4. **Transactional transitions**: All assignment and referral state changes execute inside `BEGIN ... COMMIT` transactions using `SELECT ... FOR UPDATE` row locks.
5. **Rejection accountability**: `CHECK (decision <> 'REJECTED' OR (reason_code IS NOT NULL AND length(trim(reason_code)) > 0))`.
