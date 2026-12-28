# API & Integration Audit — LifelineGrid

**Audit Date:** 2026-12-28 (IST)  
**Backend Router Entry:** `backend/src/routes/v1.ts`  
**Total Route Modules:** `24` (`*.routes.ts` under `backend/src/modules/`)  
**Total Route Registrations:** `229`

## 1. Mounted Route Groups (`/api/v1`)
- `/health`, `/events` (SSE), `/public-stats`, `/routing`, `/tracking`, `/simulation`, `/modules`
- `/auth`, `/organizations`, `/workspaces`, `/users`
- `/patients`, `/vitals`
- `/admin/hospitals`, `/admin` (auth, governance, ecosystem)
- `/clinicians`, `/command-centre`, `/coordination`, `/fleet`
- `/missions`, `/missions/:missionId/recommendations`, `/missions/:missionId/assignments`, `/missions/:missionId/hospitals`, `/missions/:missionId/referrals`, `/missions/:missionId/accepted-hospital`, `/missions/:missionId/referral-timeline`, `/missions/:missionId/viability`
- `/allocation`, `/viability`, `/ai-assist`, `/offline-sync`
- `/public/family`, `/public`, `/family-referrals`, `/trustnet`, `/coverage`, `/hospitals`, `/referrals`

## 2. Live Integration Verification (via Vite Proxy `127.0.0.1:5173`)

| Endpoint | Role / Auth | HTTP Status | Result |
|---|---|---|---|
| `GET /api/v1/health/ready` | Public | `200` | PASS (DB + PostGIS + Redis Pub/Sub + Rate Limiter healthy) |
| `POST /api/v1/auth/login` (all 7 demo accounts) | Public | `200` | PASS (HttpOnly cookies issued) |
| `GET /api/v1/patients/me/profile` | Patient | `200` | PASS |
| `GET /api/v1/patients/nearby-hospitals` | Patient | `200` | PASS (18 hospitals returned) |
| `GET /api/v1/vitals/me/latest` | Patient | `200` | PASS |
| `GET /api/v1/referrals/notifications/me` | Patient | `200` | PASS |
| `GET /api/v1/command-centre/overview` | Dispatcher | `200` | PASS |
| `GET /api/v1/auth/me` | Multi-role | `200` | PASS |
| `GET /api/v1/patients/me/profile` | Unauthenticated | `401` | PASS |
| `GET /api/v1/admin/analytics` | Patient | `403` | PASS |

## 3. Live 6-Dashboard Frontend Network Check
- Verified via headless Chromium across `/patient`, `/dispatcher`, `/ambulance`, `/hospital`, `/clinician`, and `/admin`: **`0` unexpected `>=400` API responses (`failedApi: []`)** on every dashboard.

## 4. Contract Gaps Identified
- **Missing endpoint (P2):** Patient notification mark-as-read mutation endpoint (`PATCH /api/v1/referrals/notifications/:id/read`) — currently handled client-side in `localStorage`.
