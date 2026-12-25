# TRUSTNET Evidence Passport & Shift Verification

TRUSTNET is an **evidence-backed operational truth system** — not an AI score, star rating, or clinical guarantee.

## Five Canonical Truth States

1. **`VERIFIED_CURRENT`** — Verified via accepted evidence inside its validity window.
2. **`REPORTED`** — Claim submitted by an identified source, awaiting verification.
3. **`STALE`** — Prior verification crossed its freshness expiry window (does not mean failed).
4. **`UNKNOWN`** — Insufficient evidence to establish current truth (does not mean unavailable).
5. **`SUSPENDED`** — Authorized operational/safety restriction; cannot self-refresh via crew check-in.

### Dual-Layer State Mapping (Prompt 06A `trustnet.states.ts`)

| TRUSTNET Truth State (`trustnet_passports`) | Operational Readiness State (`resource_evidence` / `resource_state_history` / `ambulances`) | Blocks Dispatch Eligibility? |
| :--- | :--- | :---: |
| `VERIFIED_CURRENT` | `VERIFIED_CURRENT` | No |
| `REPORTED` | `REPORTED` | Yes |
| `STALE` | `STALE` | Yes |
| `UNKNOWN` | `UNKNOWN` | Yes |
| `SUSPENDED` | `SUSPENDED_OUT_OF_SERVICE` | Yes |

## Freshness Policies (Separate Per Evidence Type)

| Evidence Type | Default Policy |
| :--- | :--- |
| `CREW_DUTY` (One-Tap Shift Check-In) | **120 minutes (2 hours)** configurable (`TRUSTNET_SHIFT_VALIDITY_MINUTES`) |
| `VEHICLE_READINESS` | 240 minutes (4 hours) |
| `EQUIPMENT_CHECKLIST` | 720 minutes (12 hours) |
| `VEHICLE_DOCUMENT` | 43,200 minutes (30 days) |
| `HOSPITAL_CAPABILITY` | 10,080 minutes (7 days) |
| `FACILITY_AVAILABILITY` | 30 minutes |

## One-Tap Shift Check-In Demo Flow

1. Run `npm run db:reset && DATABASE_ENGINE=pglite npm run dev:backend` and `npm run dev:frontend`.
2. Sign in at `/login` as `crew.c3@demo.lifeline.test` (`LifelineDemo!2026`).
3. On `/ambulance`, locate the **Shift Check · TRUSTNET** card (`Is AMB-C3 stocked and ready?`).
4. Click **`YES — 1 TAP`** → records server-timestamped acknowledgement valid for 2 hours, logs audit event, updates passport to `VERIFIED_CURRENT`.
5. Click **`NO — REPORT ISSUE`** → pick category & severity (`MINOR` sets `REPORTED` without auto-suspending; `CRITICAL_SAFETY` applies immediate `SUSPENDED` restriction).
6. Sign in as `dispatch.maya@demo.lifeline.test` on `/dispatcher` to inspect updated **TRUSTNET Evidence Passports** with provenance and reasons.

## Hospital Trust History (Raw Facts Only)

Calculated strictly from `referral_handover_records` and `referral_requests`:
- Displays numerator, denominator, percentage, unexplained re-referrals, and `calculationMethod`.
- Displays **`INSUFFICIENT HISTORY`** honestly when completed handovers = `0` (never invents percentages).
