# Fallback, Mock & Simulation Audit — LifelineGrid

**Audit Date:** 2026-12-28 (IST)

## Fallback & Simulation Register

| Feature | Primary Implementation | Current Fallback / Simulation | Trigger | User-Visible? | Risk | Recommendation |
|---|---|---|---|---|---|---|
| Patient Vitals Telemetry | Persisted DB observations (`patient_vitals_observations`) | `vitals-simulator.ts` (`45s` interval, Redis leader lock) writes `SIMULATED_DEMO` records | Prototype mode (no real wearable feed) | Yes (`SIMULATED DEMO DATA` badges) | Low | Keep; never label as real clinical monitoring |
| Routing / Traffic / ETA | Live routing/traffic provider API | Unconfigured (`routingProvider: "unconfigured"`, `trafficProvider: "unconfigured"`); simulated/unavailable ETAs | Missing external provider keys | Yes (`SIM` / `ETA unavailable`) | Low | Keep truthful labels; integrate real provider in production |
| Event Distribution (SSE) | Redis Pub/Sub cross-instance distribution | Local in-memory fallback + `30s` HTTP polling fallback | Redis unavailable / SSE drop | Yes (`Polling` / connection indicator) | Low | Retain — good SRE resilience |
| Rate Limiting | Shared Redis store | In-memory store fallback when `REDIS_URL` absent | Missing `REDIS_URL` | Via `/health/ready` | Low | Retain for local dev; require Redis in multi-node prod |
| Hospital ClothGallery | WebGL2 cloth physics canvas | Plain scrollable horizontal gallery (`plain` state) | No WebGL2 / context lost | Transparently usable | Low | Retain — verified fallback |
| Hospital Photographs | PDF-extracted images in `/assets/hospitals/*.jpg` | Deterministic neutral SVG placeholder (`Image pending`) | Unmapped `facilityCode` | Yes | Low | Retain; all 18 current hospitals mapped |
| Notification Channels | In-app persisted notifications | Email / SMS / Push marked `UNAVAILABLE` | External gateways unconfigured | Yes (collapsible panel) | Low | Retain truthful channel status |
| Notification Read State | Local `localStorage` keyed by `user.id` | Client-side tracking only | No backend `PATCH .../read` endpoint | Yes (unread count updates immediately) | Medium | Add backend read-state persistence (P2) |
| EHR / ABDM / Medications / Appointments | External integration | Explicitly marked *"not connected"* | Integration out of prototype scope | Yes | Low | Retain honest disclosure |

## Summary
- **No silent fake-success catch blocks** were detected in the audited services.
- All synthetic, simulated, unavailable, and unconfigured integrations remain explicitly disclosed via source badges or truthful empty/unavailable copy.
