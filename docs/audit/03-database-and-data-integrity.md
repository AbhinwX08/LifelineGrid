# 03 — Database and Data Integrity

## 1. Live vs. Disk Migration State (Read-Only Verified)

| Environment | Engine | Status | Migrations Applied | Pending on Disk |
|---|---|---|---|---|
| Local Docker (`lifeline-postgis-ci-local`, `127.0.0.1:55432/lifeline_ci`) | PostgreSQL 16 + PostGIS 3.4 | Connected (`17ms` latency) | **17** (`0000`–`0016`) | **3** (`0017`, `0018`, `0019`) — intentionally unapplied per change-control rules |
| Isolated Test DB (`memory://`) | `@electric-sql/pglite` | Connected per test suite | **18** PGlite-compatible (`0001`–`0004`, `0006`–`0019`) | `0000`/`0005` skipped on PGlite (PostGIS-only) |

## 2. Migration Inventory (`database/migrations/`)

- `0000_init_extensions.sql` — `pgcrypto`, `postgis` (PostgreSQL only)
- `0001_identity_patient_fleet.sql` — Identity, RBAC, patients, fleet
- `0002_trustnet_and_missions.sql` — TRUSTNET & Care Missions
- `0003_eligibility_routing_facilities.sql` — Allocation, routing, hospitals
- `0004_clinicians_referrals_audit_sync.sql` — Clinicians, referrals, audit, offline sync
- `0005_postgis_spatial.sql` — WGS-84 spatial columns & GiST indexes (PostgreSQL only)
- `0006_auth_workspaces_and_invitations.sql` — Multi-workspace auth & invitations
- `0007_care_mission_orchestrator.sql` — Orchestrator lifecycle extensions
- `0008_trustnet_passport_and_shifts.sql` — Evidence Passports & shift check-ins
- `0009_recommendation_engine_and_coverage.sql` — Recommendation logs & District Coverage Guard
- `0010_referral_orchestration_extensions.sql` — Closed-loop referral orchestration
- `0011_mission_lifecycle_and_handover.sql` — Handover, escalation, ETA provenance
- `0012_family_coordination_and_readiness.sql` — Family tokens & second-referral workflow
- `0013_admin_governance_and_incidents.sql` — Admin governance & incidents
- `0014_normalize_referral_review_permission.sql` — `referral.review` normalization
- `0015_domain_outbox_and_realtime.sql` — Transactional domain outbox & replay sequences
- `0016_public_stats_vitals_sim.sql` — Public stats, weather cache, vitals simulation
- `0017_hospital_bed_ledger.sql` — Authoritative bed ledger & reservations *(pending on `lifeline_ci`)*
- `0018_referral_care_offers.sql` — Care offers & extended referral lifecycle *(pending on `lifeline_ci`)*
- `0019_patient_contact_consent.sql` — 7-scope patient consent & notification preferences *(pending on `lifeline_ci`)*

**Rollback coverage:** **20/20** matching rollback scripts exist in `database/migrations/down/0000_down.sql`–`0019_down.sql`.

## 3. Data Integrity & Safety Confirmation

- **No destructive operations** were executed on `lifeline_ci` or any existing database volume.
- **No synthetic dataset files were regenerated, replaced, or modified.**
- Scale-10x idempotency & relational invariants verified via `backend/tests/scale10x-dataset.test.ts` (PASS).
- Services referencing `0017`–`0019` tables include graceful availability checks (`isBedLedgerTableAvailable`, consent table `503` guard) so they degrade honestly when `lifeline_ci` is still at `0016`.
