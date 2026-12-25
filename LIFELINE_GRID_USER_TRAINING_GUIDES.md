# LIFELINE GRID — USER TRAINING GUIDES (ALL SIX ROLES)

**Phase:** Prompt 16 (Supervised Synthetic Pilot Exercises)  
**Important:** All pilot exercises use **synthetic data only**. Lifeline Grid **complements** and does **not** replace `112` or `108`. For any real emergency, call `112` immediately.

---

## 1. Patient / Emergency Caller Guide (`/intake`, `/family-status`, `/patient`)
- **Purpose:** Submit a short emergency coordination request and monitor permitted status updates.
- **Common Tasks:** Submit request on `/intake` (no account forced); save your mission code and read-only status token; check updates on `/family-status` or sign in to `/patient`.
- **Key Notices:** `112` / `108` buttons remain visible for real emergencies.
- **If an Action Fails:** Re-submit safely (duplicate prevention prevents double missions); contact `112` directly for any real emergency.

## 2. Dispatcher Guide (`/dispatcher`)
- **Purpose:** Coordinate Care Missions, review eligibility-first ambulance recommendations, monitor District Coverage Guard, and initiate hospital referrals.
- **Common Tasks:** Review Tricity Command Centre KPIs & map (`List View` available); inspect why excluded units were filtered out (never bypass `SUSPENDED` units); select eligible unit and confirm assignment; send hospital referral; monitor escalations and mission timeline.
- **Provenance Rules:** `SIMULATED LOCATION` and `SIMULATED ETA` are **not** live GPS/traffic feeds. `Updated X ago` turning to `STALE SNAPSHOT` after 60s means refresh before deciding.
- **Authority:** You—not the software—authorize every ambulance assignment and referral.

## 3. Ambulance Crew Guide (`/ambulance`)
- **Purpose:** Mobile-first readiness check-in, mission acceptance, status progression, escalation, and handover submission.
- **Common Tasks:** Complete **One-Tap Shift Check-In (`TRUSTNET`)** (`2h` validity window); review assigned mission & destination; tap **Acknowledge Mission**; escalate blockers via **Escalate**; submit handover on arrival.
- **Key Badges:** `POLLING FALLBACK` means live stream is using 30s polling (safe to continue; tap **Refresh** if urgent). `Capacity: UNCONFIRMED` means receiving hospital has not yet confirmed bed capacity.

## 4. Hospital Guide (`/hospital`)
- **Purpose:** Manage incoming Care Mission referrals and acknowledge patient handover.
- **Common Tasks:** Open incoming referrals queue; review mission needs, ETA provenance, and crew TRUSTNET status; explicitly choose **Accept**, **Decline** (structured reason required), or **Request Clarification**; confirm handover upon ambulance arrival.
- **Critical Rule:** Only explicit **Accept** marks a referral accepted. Pending, clarification, or unknown capacity must never be treated as accepted. If two staff click concurrently, only the first valid transition commits (`409` shown to the second—refresh immediately).

## 5. Clinician Guide (`/clinician`)
- **Purpose:** Scoped review and versioning of referral packets inside authorized organizational boundaries.
- **Key Statuses:** `VERIFIED CURRENT`, `PENDING`, `EXPIRED`, `UNABLE TO VERIFY`, `NOT ELIGIBLE`.
- **Boundary:** Lifeline Grid does **not** perform automated diagnosis or prescribe treatment.

## 6. Administrator Guide (`/admin`)
- **Purpose:** Platform governance, organization verification, TRUSTNET oversight, append-only audit search/export, operational incidents, and service health monitoring.
- **Common Tasks:** Verify/suspend organizations; inspect `Service Health & Providers` (expect `NOT_CONFIGURED` for unconfigured SMS/email/push and routing, `UNKNOWN` for scheduled expiry sweeps); log/track operational incidents.
- **Integrity Rule:** Audit logs and mission events are **append-only**; administrators cannot silently alter historical records.

---

## Manual Fallback & Incident Reporting (Supervised Exercises)
- **If Lifeline Grid is Unavailable:** Pause the synthetic exercise, switch to the exercise coordinator's pre-approved radio/phone backup sheet, and log the outage time.
- **Reporting Issues:** File an entry in Admin **Operational Incidents** (or exercise feedback sheet) with: role, page URL, mission code, timestamp, expected vs actual result, and screenshot.
