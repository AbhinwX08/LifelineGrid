# Lifeline Grid — Issue 3 API Integration Validation (Prompt 3.4)

**Date:** 2026-12-31  
**Live Endpoints Verified:** `http://127.0.0.1:4000/api/v1` (direct) and `http://127.0.0.1:5173/api/v1` (Vite proxy).

---

## 1. Connectivity & Contract Checks

- **Direct backend readiness (`/api/v1/health/ready`):** `200 OK`, PostgreSQL 16.4 + PostGIS 3.4.3 (`29` migrations applied), Redis shared rate-limit store connected, Redis Pub/Sub publisher + subscriber connected for cross-instance SSE.
- **Frontend proxy readiness (`http://127.0.0.1:5173/api/v1/health/ready`):** `200 OK` (`4 ms` DB latency).
- **Frontend HTML shell (`http://127.0.0.1:5173/`):** `200 OK`.
- **Unauthenticated protection (`GET /api/v1/missions` via proxy):** `401 Unauthorized`.
- **Cross-role isolation & CSRF:** `24/26` routers enforce router-level `requireAuth`, `128/128` real mutating endpoints enforce `requireCsrf`, universal `Cache-Control: no-store` & `Pragma: no-cache` active on all non-public routes, and `X-Request-Id` exposed via CORS.

## 2. Database & Domain Consistency

- `command-centre.service.ts` pre-aggregated `LEFT JOIN` subqueries (`fc_agg`, `rr_agg`, `me_agg`) return identical semantics without per-row correlated subqueries.
- All Care Mission, TRUSTNET 5-state freshness, Referral Handshake (`referral_requests`), and Coverage Guard responses preserve provenance and honesty (`UNCONFIRMED` capacity, `SIMULATED_HAVERSINE_FALLBACK` ETA).
