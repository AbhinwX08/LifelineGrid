# Dataset Validation Report

**Date:** 2026-12-25
**Validator Suite:** `backend/tests/dataset-integrity.test.ts` + `npm run db:reset:tricity` + `npm run db:reset`

## 1. Execution Summary

| Check | Command / Test | Result |
|---|---|---|
| Tricity full DB reset & seed | `npm run db:reset:tricity` | **PASS** (exit `0`) |
| Core DB reset & seed | `npm run db:reset` | **PASS** (exit `0`) |
| Full automated suite | `npm test` (13 files, 58 tests) | **PASS** (`58/58` passed in `17.10s`) |
| Strict idempotency check | `seedTricityDataset(tx)` invoked **twice** in `beforeAll` | **PASS** (exact expected counts, zero duplicate errors) |

## 2. Verified Row Counts (Combined Core + Tricity)

| Table / Metric | Assertion | Status |
|---|---|---|
| `organizations` | `=== 24` | **PASS** |
| `hospitals` | `=== 15` | **PASS** |
| `ambulances` | `=== 36` | **PASS** |
| `ambulance_service_zones` | `=== 6` | **PASS** |
| `care_missions` | `=== 110` | **PASS** |
| `referral_requests` | `=== 92` | **PASS** |
| `family_referral_requests` | `=== 10` | **PASS** |
| `mission_events` | `>= 210` | **PASS** |
| Plaintext `referral_tokens` (`!~ '^[a-f0-9]{64}$'`) | `=== 0` | **PASS** |
| Orphaned `referral_requests.receiving_hospital_id` | `=== 0` | **PASS** |

## 3. Verified Service Readouts & Query Performance

On the Tricity dataset in embedded PGlite WASM:

- `getAdminOverview(...)` → `missions.total = 110`, `resources.registered = 36` (**`2 ms`**)
- `getOperationalAnalytics(...)` → `referrals.sampleSize = 92` (**`6 ms`**)
- `computeDistrictCoverage(...)` → `coverage.length = 6` (**`8 ms`**)
- `searchAuditEvents(..., { limit: 50 })` (**`1 ms`**)

## 4. Safety & Reproducibility Verification

- **Production block:** `seedTricityDataset` throws if `NODE_ENV === 'production'`.
- **No PII:** All names, zones, organizations, and coordinates are synthetic and marked `[DEMO]`.
- **Token hygiene:** 100% of `referral_tokens.token_hash` values match `^[a-f0-9]{64}$`.
- **Clean local DB state:** After Tricity validation, `npm run db:reset` restored `infrastructure/pglite-data/` back to the clean core seed profile.
