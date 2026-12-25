# System Architecture

Lifeline Grid is designed as a **backend-first modular monolith** supporting multi-city expansion from day one, while seeding and demonstrating a single city (`demo-metro`) in the initial prototype.

## The 15 Core Platform Modules

| Code | Module | Responsibility | Prompt | Phase 1 Status |
| :--- | :--- | :--- | :--- | :--- |
| A | `auth` | User identity, sessions, token rotation, RBAC enforcement | Prompt 03 | Scaffolded (501 stub) |
| B | `emergencies` | Emergency request intake, triage assessment, lifecycle state machine | Prompt 04 | Scaffolded (401/501 stub) |
| C | `patients` | Consent-gated patient profiles and emergency contacts | Prompt 04 | Scaffolded (401/501 stub) |
| D | `fleet` | Ambulance providers, vehicles, equipment tiers, crew records | Prompt 04 | Scaffolded (401/501 stub) |
| E | `allocation` | Eligibility filtering + multi-factor ambulance scoring engine | Prompt 05 | Scaffolded (401/501 stub) |
| F | `tracking` | GPS ingestion (simulated vs live), movement history, current position | Prompt 07 | Scaffolded (401/501 stub) |
| G | `routing` | Road route calculation, alternative routes, traffic overlay adapter | Prompt 07 | Scaffolded (401/501 stub) |
| H | `hospitals` | Hospital directory, city coverage, verified contact metadata | Prompt 04 | Scaffolded (401/501 stub) |
| I | `hospitals` (capacity) | Departments, receiving capabilities, beds/ICU/ER availability | Prompt 04 | Scaffolded (401/501 stub) |
| J | `referrals` (tokens) | Unique cryptographically random referral token lifecycle | Prompt 06 | Scaffolded (401/501 stub) |
| K | `referrals` (decisions) | Hospital accept/reject workflow, mandatory reasons, review flags | Prompt 06 | Scaffolded (401/501 stub) |
| L | `notifications` | Durable in-app notifications + real-time WebSocket dispatch | Prompt 08 | Scaffolded (401/501 stub) |
| M | `admin` | Network oversight, audit log viewer, rejection review queue | Prompt 04 | Scaffolded (401/501 stub) |
| N | `simulation` | Single-city demo scenario driver (`data_origin = 'simulation'`) | Prompt 07 | Scaffolded (401/501 stub) |
| O | `analytics` | Response-time metrics, fleet utilization, referral outcome reporting | Prompt 08 | Scaffolded (401/501 stub) |
| — | `health` | Liveness, readiness, DB/PostGIS status, integration mode reporting | Prompt 01 | **Implemented** |

## Layered Backend Request Pipeline

```text
HTTP Request
  -> requestIdMiddleware (correlation ID)
  -> pinoHttp (structured access log, redacted secrets)
  -> helmet (security headers)
  -> cors (explicit allowlist)
  -> rateLimit (abuse mitigation; skips /health probes)
  -> express.json (1MB limit)
  -> /api/v1/<module> router
       -> requireAuth (fail-closed)
       -> requireRoles(...) (server-side RBAC)
       -> validateRequest(zodSchemas)
       -> controller (HTTP adapter)
       -> service (business rules & transactions)
       -> repository (parameterized SQL / PostGIS)
  -> notFoundHandler (404 envelope)
  -> errorHandler (centralized JSON envelope, no stack leaks)
```

## Multi-City Extensibility Design

- Every operational record (`ambulances`, `hospitals`, `emergency_requests`, `routes`) carries a `city_code` scope.
- Coordinates use canonical WGS 84 (`SRID 4326`), ensuring city-agnostic spatial queries.
- Initial demo fixtures target `demo-metro`, allowing future cities to onboard via configuration and seed data rather than schema migrations.

## Prototype vs Future Production

| Concern | Initial Prototype | Future Production |
| :--- | :--- | :--- |
| Geographic scope | Single fictional city (`demo-metro`) | Multi-city service polygons & regional failover |
| Ambulance GPS | Clearly labelled simulation engine | Authenticated vehicle telemetry gateway (MQTT/HTTPS) |
| Traffic data | Simulated congestion overlay or unconfigured | Licensed real-time traffic feed behind adapter interface |
| Hospital capacity | Manual/demo fixture updates | HL7/FHIR or HMS integration feeds |
| Deployment | Local dev / single container demo | HA PostgreSQL/PostGIS, horizontal stateless API, Redis pub/sub for Socket.IO |
| Medical triage | Non-diagnostic severity category input | Clinically validated protocols overseen by licensed medical directors |
