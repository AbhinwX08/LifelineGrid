# LIFELINE GRID — BACKUP & DISASTER RECOVERY

**Phase:** Prompt 15  
**Date:** 2026-12-25  
**Status:** Scripts & runbook **IMPLEMENTED, NOT VERIFIED** against live PostgreSQL (`pg_dump`/`pg_restore`/`psql` unavailable on this local host).

---

## 1. Recovery Objectives (Proposed Targets — Validate in Staging)

| Tier | RPO (Max Data Loss) | RTO (Max Recovery Time) | Primary Mechanism |
|---|---|---|---|
| **Staging** | 24 hours | 2 hours | Daily encrypted `pg_dump -Fc` logical snapshot |
| **Controlled Pilot** | ≤ 5 minutes | ≤ 30 minutes | Managed PostgreSQL PITR (continuous WAL archiving) + Multi-AZ failover + daily logical dump |

> These are **engineering targets**, not measured SLAs. Actual RPO/RTO must be proven via a timed restore drill before pilot sign-off.

## 2. Tooling Provided

| Script | Purpose | Status |
|---|---|---|
| [backup-postgres.sh](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/scripts/backup-postgres.sh) | Runs `pg_dump --format=custom --no-owner --no-acl`, writes `.sha256` manifest, sets `umask 077`, optional `RETENTION_DAYS` pruning (default `14`). | `bash -n` & `--help` **VERIFIED**; live Postgres execution **BLOCKED** locally |
| [restore-verify.sh](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/scripts/restore-verify.sh) | Verifies SHA-256 checksum, blocks `prod`/`primary` URLs without explicit override, runs `pg_restore --clean --if-exists --exit-on-error`, verifies core row counts & PostGIS extension. | `bash -n` & `--help` **VERIFIED**; live Postgres execution **BLOCKED** locally |

## 3. Backup Schedule (Staging / Pilot)

1. **Continuous (Pilot):** Managed PostgreSQL WAL archiving / PITR enabled (7–35 days retention, encrypted at rest with KMS).
2. **Daily (`02:00 UTC`):** Automated CronJob / CI job running:
   ```bash
   DATABASE_URL="$BACKUP_RO_DATABASE_URL" RETENTION_DAYS=14 \
     ./scripts/backup-postgres.sh /var/backups/lifeline
   ```
   Upload `.dump` + `.dump.sha256` immediately to immutable, encrypted object storage (cross-region replication for pilot).
3. **Pre-Migration:** Mandatory manual snapshot before every schema migration deploy window.
4. **Weekly Restore Drill:** Automated staging job executes `restore-verify.sh` against a fresh disposable PostgreSQL 16 + PostGIS 3.4 instance and records elapsed duration.

## 4. Disaster Recovery Scenarios

| Scenario | Immediate Action | Recovery Steps |
|---|---|---|
| **Single API container crash** | Container orchestrator restarts unhealthy container (`/api/v1/health/live` fails). | Stateless API resumes; frontend auto-reconnects SSE or falls back to polling. |
| **Bad application release** | Roll back container image tag to prior known-good digest. | Keep schema migrations backward-compatible where possible; only run `down/*.sql` if explicitly verified on clone first. |
| **Corrupt/accidental DB mutation** | Stop write traffic immediately (scale API to 0 or maintenance page). | Restore PITR to point immediately prior to incident in a **new** database instance, validate via integrity queries, swap connection string, smoke test. |
| **Primary DB node/zone loss** | Managed Multi-AZ promotes standby automatically. | App pool reconnects; verify `/api/v1/health/ready` reports `connected` + `postgisAvailable: true`. |
| **JWT signing secret compromise** | Rotate `AUTH_JWT_SECRET` in secret manager and restart API pods. | All existing access JWTs immediately invalidated; revoke active rows in `user_sessions` if needed. |
| **External provider outage** | No manual intervention required for core workflow. | System degrades truthfully (`IN_APP` active, `SIMULATED_HAVERSINE_FALLBACK` for ETA). |

## 5. Pre-Pilot Drill Checklist

- [ ] Execute `backup-postgres.sh` against live staging Postgres 16 + PostGIS 3.4.
- [ ] Verify archive encryption and off-host replication.
- [ ] Execute `restore-verify.sh` against a disposable clone and record actual restore time vs RTO target.
- [ ] Test one PITR restore to a specific UTC timestamp.
- [ ] Verify PostGIS geometry columns and GiST indexes survive restore intact.
