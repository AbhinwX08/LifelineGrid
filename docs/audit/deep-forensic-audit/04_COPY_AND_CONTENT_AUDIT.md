# 04 — Copy and Content Audit

**Status:** `VERIFIED` via direct inspection of `LandingPage.tsx`, `LoginPage.tsx`, `GET /api/v1/public/stats`, and dashboard reports.

---

## 1. Truthfulness & Synthetic-Data Labeling (`VERIFIED`)

| Surface | Claim / Label Observed | Truthfulness Assessment |
|---|---|---|
| `GET /api/v1/public/stats` | `dataOrigin: "SYNTHETIC_DEMO_ENVIRONMENT"`, `deploymentScope: "TRICITY_REGIONAL_DEMO"`, disclaimer: *"Synthetic demonstration metrics only. Not verified real-world operating statistics."* | **STRONG** — Honest machine- and human-readable disclaimer. |
| `LandingPage.tsx` | Links to live `/api/v1/public/stats` instead of fabricated hardcoded metrics (`86+`/`420+`/`12K+` from visual mockups were intentionally NOT fabricated). | **STRONG** |
| ETA / Routing Labels | `SIMULATED_HAVERSINE_FALLBACK` / `SIMULATED` provenance preserved wherever road routing/traffic is absent. | **STRONG** |
| Clinician `VITALIS CHECK` | Explicitly framed as a deterministic, non-AI record summary (no fabricated LLM claims). | **STRONG** |
| Admin Platform Health | Surfaces honest `Degraded` status when unconfigured providers/services are absent rather than claiming `100% Online`. | **STRONG** |
| `LoginPage.tsx` | Displays demo reference accounts clearly marked `@demo.lifeline.test` and notes *"server-verified memberships and roles"*. | **STRONG** |

---

## 2. Minor Copy / UX Mismatches (`VERIFIED`)

- **Landing → Login context loss:** Clicking any of the 6 role cards on `/` (*Patient*, *Dispatcher*, *Ambulance Crew*, *Hospital*, *Clinician*, *Admin*) navigates to `/login?workspace=<ROLE>`, yet the sign-in heading remains generic (*"Sign in to Lifeline Grid"*) with no acknowledgement of which workspace the user selected.
- **Placeholder/Demo Scope Items:** Legal policy documents, privacy notices, real support contact addresses, and verified customer testimonials are not supplied by the product owner (correctly avoided rather than fabricated).

---

## 3. Terminology Consistency (`VERIFIED`)

- Core domain terms (*Care Mission*, *TRUSTNET Evidence Passport*, *VERIFIED_CURRENT*, *District Coverage Guard*, *Closed-Loop Referral*) are used consistently across API responses and UI.
- **Permission copy drift:** `referral:review` vs `referral.review` appears in error messages (`"Requires referral:review or referral.review permission."` in `clinician.routes.ts:1052` and `clinical-coordination.routes.ts:765,1003`) — honest, though caused by unresolved seed duplication (`AUDIT-ERR-04`).
- **Module catalogue drift:** `/api/v1/modules` lists `17` modules (`11` implemented, `6` planned) and omits the mounted `/coordination` and `/command-centre` routers.
