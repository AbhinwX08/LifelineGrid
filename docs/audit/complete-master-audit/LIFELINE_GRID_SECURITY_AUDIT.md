# LIFELINE_GRID_SECURITY_AUDIT

**Type:** Defensive code-level audit (external DAST / penetration testing `NOT TESTED`).

## 1. Strong Security Controls Confirmed (`VERIFIED`)

- **Zero Client Storage Leaks:** `0` `localStorage` / `sessionStorage` usages across `frontend/src/` — zero patient records or tokens cached in browser storage.
- **Zero Dangerous DOM Sinks:** `0` `dangerouslySetInnerHTML`, `innerHTML`, or `eval(` calls across `frontend/src/`.
- **Session & CSRF:** HttpOnly cookies + CSRF token verification on mutations; server-verified roles and memberships.
- **API Authorization:** All role routes (including `6` `501` stubs and new `GET /api/v1/command-centre/trends`) enforce `requireAuth` + `requireRoles(...)` + tenant scoping.
- **Privacy by Design:** Zero patient identifiers on `FrostedClinicalFolder` / `HospitalReferralFolder` covers; zero patient PII in `PeakChart` trends or `SkateDeckRail` showcase.
- **Secret Hygiene:** Zero hardcoded secrets/API keys discovered in `src/`.

## 2. Security Findings (`VERIFIED`)

| ID | Sev | Finding | Recommended Correction |
|---|---|---|---|
| `LG-001` | **P2** | Raw `<a href="/api/v1/admin/audit/export">` bypasses `http-client` API base-URL & CSRF conventions and fails on split-origin preview. | Replace with authenticated fetch-to-Blob download via `http-client`. |
| `LG-004` | **P2** | Dual permission naming (`referral:review` vs `referral.review`) across seeds complicates least-privilege audits. | Normalize to `referral:review` with idempotent migration. |
| `LG-005` | **P2** | In-memory `express-rate-limit` resets on restart & is unshared across replicas. | Add optional Redis store adapter. |
| `LG-007` | **P2** | On-demand-only TRUSTNET/referral expiry sweeps (no scheduled background daemon). | Add optional graceful-shutdown interval sweeper. |
| `LG-011` | **P3** | Pre-login `/auth/me` probe emits expected `401` console error on `/login`. | Handle unauthenticated probe quietly or gate cleanly. |
