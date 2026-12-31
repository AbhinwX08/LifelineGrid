# Lifeline Grid — AI Database & API Grounding Report (Post-Prompt 1.6)

**Date:** 2026-12-31  
**Database Inspected (Read-Only):** PostgreSQL 16.4 + PostGIS 3.4.3 (`lifeline_ci`)  
**Zero secrets, credentials, or patient-level PII included.**

---

## 1. Verified Live Database Inventory

- **Applied Migrations:** `29` (`0000_init_extensions.sql` through `0028_chatbot_conversations.sql`)
- **Base Tables:** `146`
- **Domain Views:** `2` (`v_care_missions_canonical`, `v_hospital_capacity_reconciliation`) + PostGIS system views (`geography_columns`, `geometry_columns`)
- **AI Conversation Persistence Tables:** `chatbot_conversations`, `chatbot_messages` (migration `0028`, strict `(tenant_id, user_id, assistant_id)` ownership + idempotency unique index)

## 2. Core Entities & Relationships Grounded in AI Answers

| Entity / View | Verified Key Columns | Related To |
|---|---|---|
| `care_missions` | `id`, `tenant_id`, `mission_code`, `current_state`, `created_by_user_id`, `has_active_escalation`, `updated_at` | `emergency_requests`, `mission_versions`, `mission_events`, `referral_requests` |
| `v_care_missions_canonical` *(View)* | `id`, `tenant_id`, `mission_code`, `raw_state`, `canonical_stage`, `is_terminal`, `is_legacy_state`, `current_version_number` | Read-only canonical stage projection over `care_missions` |
| `referral_requests` | `id`, `care_mission_id`, `receiving_hospital_id`, `status`, `capacity_confirmation_state`, `expires_at`, `updated_at` | `care_missions`, `hospitals`, `referral_decisions`, `referral_packets` |
| `hospitals` | `id`, `tenant_id`, `organization_id`, `facility_code`, `name`, `operating_status` | `organizations`, `hospital_bed_ledger`, `referral_requests` |
| `hospital_bed_ledger` | `id`, `tenant_id`, `hospital_id`, `department_id`, `total_beds`, `reserved_beds`, `occupied_beds`, `is_synthetic` | `hospitals`, `hospital_departments` |
| `trustnet_passports` | `id`, `tenant_id`, `organization_id`, `resource_code`, `resource_type`, `verification_status`, `expiry_timestamp` | `organizations`, `evidence_expiry_records` |
| `ambulances` | `id`, `tenant_id`, `operator_id`, `vehicle_code`, `operational_status`, `readiness_state` | `ambulance_assignments`, `ambulance_operators` |
| `organizations` | `id`, `tenant_id`, `org_code`, `organization_type`, `status` | `tenants`, `user_roles`, `hospitals` |
| `audit_events` / `domain_outbox_events` | Immutable audit & transactional SSE fan-out backing | Cross-dashboard sync & accountability |

*(Schema correction caught during live inspection: table name is **`referral_requests`**, not `referrals`!)*

## 3. Role-Scoped Live-Data Queries (`live-context.service.ts`)

| Assistant | Role | SQL Scope Filter | Data Returned |
|---|---|---|---|
| **MIRA** | `PATIENT` | `tenant_id = $1 AND created_by_user_id = $2` | Own latest Care Mission code, canonical/raw stage, timestamp |
| **VECTOR** | `DISPATCHER` | `tenant_id = $1` | Tenant aggregates only (active/total missions, ambulances, verified hospitals, pending referrals) |
| **RELAY** | `AMBULANCE_CREW` | `tenant_id = $1` | Aggregate available/total ambulances (honest pointer to Shift Check-In panel) |
| **HAVEN** | `HOSPITAL` | `tenant_id = $1 AND organization_id = $2` | Linked facility referral counts + honest `bed_rows` check (`0` → `UNCONFIRMED`) |
| **CLARITY** | `CLINICIAN` | `tenant_id = $1` | Aggregate mission/legacy/referral provenance counts + `DEMO DATA` reminder |
| **SENTINEL** | `ADMIN` | `tenant_id = $1` | Migrations count (`29`), orgs, hospitals, ambulances, referrals, chatbot threads |

## 4. API Surface Supporting Chatbots

- `GET /api/v1/chatbots/me` (`requireAuth`)
- `GET /api/v1/chatbots/:assistantId/kb/meta` (`requireAuth`, owner or `ADMIN`)
- `POST /api/v1/chatbots/:assistantId/ask` (`requireAuth`, `requireCsrf`, `40 req/min`)
- `POST /api/v1/chatbots/:assistantId/stream` (`requireAuth`, `requireCsrf`, SSE)
- `GET/DELETE /api/v1/chatbots/:assistantId/conversations[/:conversationId]` (`requireAuth`, strict owner check)
- `GET /api/v1/chatbots/admin/overview` & `GET /admin/monitoring` & `POST /admin/:assistantId/reindex` (`ADMIN` only)

## 5. Safety Considerations

- Strictly **read-only** parameterized queries (`$1`, `$2` — zero string interpolation).
- Zero raw credentials, JWTs, API keys, or cross-user records returned.
- If a DB query fails, returns `null` rather than guessing numbers.
