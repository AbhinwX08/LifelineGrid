# API Architecture

All HTTP endpoints are versioned under `/api/v1` (configurable via `API_PREFIX`).

## Standardized Response Envelopes

### Success Response
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-24T14:20:00.000Z",
    "version": "v1"
  }
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request body.",
    "details": [{ "field": "severity", "message": "Invalid option" }]
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-24T14:20:00.000Z",
    "version": "v1"
  }
}
```

## Endpoint Blueprint

| Module | Base Path | Status | Key Planned Endpoints |
| :--- | :--- | :--- | :--- |
| Health | `/api/v1/health` | **Implemented** | `GET /live`, `GET /ready`, `GET /` |
| Modules | `/api/v1/modules` | **Implemented** | `GET /` (module catalog) |
| Auth | `/api/v1/auth` | Prompt 03 | `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me` |
| Emergencies | `/api/v1/emergencies` | Prompt 04 | `POST /`, `GET /`, `GET /:id`, `POST /:id/assessments`, `PATCH /:id/status` |
| Patients | `/api/v1/patients` | Prompt 04 | `GET /me/profile`, `PUT /me/profile`, `GET /:id` (restricted) |
| Fleet | `/api/v1/fleet` | Prompt 04 | `GET /providers`, `GET /ambulances`, `POST /ambulances`, `PATCH /ambulances/:id/status` |
| Allocation | `/api/v1/allocation` | Prompt 05 | `POST /emergencies/:id/score`, `POST /emergencies/:id/assign` |
| Hospitals | `/api/v1/hospitals` | Prompt 04 | `GET /`, `GET /:id`, `GET /:id/departments`, `PUT /:id/departments/:deptId/capacity` |
| Referrals | `/api/v1/referrals` | Prompt 06 | `POST /emergencies/:id/recommend`, `POST /`, `POST /:id/accept`, `POST /:id/reject`, `POST /tokens/:code/redeem` |
| Tracking | `/api/v1/tracking` | Prompt 07 | `POST /locations`, `GET /ambulances/:id/trail`, `GET /active` |
| Routing | `/api/v1/routing` | Prompt 07 | `POST /calculate`, `GET /emergencies/:id/routes` |
| Notifications | `/api/v1/notifications` | Prompt 08 | `GET /`, `PATCH /:id/read` |
| Admin | `/api/v1/admin` | Prompt 04 | `GET /overview`, `GET /audit-logs`, `GET /referral-flags` |
| Simulation | `/api/v1/simulation` | Prompt 07 | `POST /scenarios/start`, `POST /scenarios/:id/stop`, `GET /scenarios` |
| Analytics | `/api/v1/analytics` | Prompt 08 | `GET /response-times`, `GET /fleet-utilization`, `GET /referrals` |

## HTTP Status Conventions

- `200 OK` / `201 Created`: Valid read/mutation response.
- `400 Bad Request`: Zod validation failure (`VALIDATION_ERROR`) or malformed JSON (`INVALID_JSON`).
- `401 Unauthorized`: Missing or invalid credentials (`UNAUTHORIZED`).
- `403 Forbidden`: Authenticated user lacks role/ownership scope (`FORBIDDEN`).
- `404 Not Found`: Unknown route or resource (`NOT_FOUND`).
- `409 Conflict`: Duplicate active assignment or invalid lifecycle transition (`CONFLICT`).
- `429 Too Many Requests`: Rate limiter triggered.
- `501 Not Implemented`: Scaffolded planned module endpoint (`NOT_IMPLEMENTED`).
- `503 Service Unavailable`: Configured database is unreachable during readiness probe.
