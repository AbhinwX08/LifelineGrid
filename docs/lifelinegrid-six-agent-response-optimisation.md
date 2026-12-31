# Lifeline Grid — Six-Agent Response Optimisation Report (Post-Prompt 1.6)

**Date:** 2026-12-31

---

## 1. Problems Identified & Fixed

| Problem | Root Cause | Improvement Made |
|---|---|---|
| Outdated blueprint tech claims surfaced on judge questions (`SENTINEL-077` recommending FastAPI) | Layer B datasets reflected the Nov 2026 blueprint only | Added Layer A `shared-project.kb.json` (`SHARED-002`, `SHARED-003`, `SHARED-008`, `SHARED-011`) grounded directly in the live Express 5 + PG 16.4 + PostGIS 3.4.3 repo |
| Live-count questions (`"What is my current Care Mission status?"`, `"How many pending referrals?"`) fell back to static generic text | No read-only DB grounding path existed | Implemented `live-context.service.ts` with `LIVE_DATA_QUERY` intent detection and role/tenant-scoped read-only SQL snapshots tagged `LIVE DB SNAPSHOT` |
| Exact-match tie-break collision (`HAVEN-017` *accept* beat `HAVEN-018` *decline*) | Score capped at `1.0` prior to sorting (fixed in Prompt 1.6) | Explicit `exactQuestionMatch` priority + uncapped `rawScore` sorting → **`600/600` (100%) Rank-1** |
| Verbose boilerplate or robotic phrasing | Generic filler risk in multi-turn replies | Answer-first concise Layer A entries (2–4 sentences), `sanitizeGeneratedOutput()` strips `"As an AI language model"`, exact 1:1 spoken/written parity preserved |

## 2. Before-and-After Examples (Verified via Automated Tests)

| Question | Before (Blueprint KB Only) | After (Post-Prompt 1.6 Two-Layer + Live DB) |
|---|---|---|
| *"What technology stack does the live Lifeline Grid implementation use?"* | Returned blueprint recommendation (`Python FastAPI modular monolith`) | **`SHARED-002`:** Names React 18, Vite 6, TypeScript, Node.js, **Express 5**, **PostgreSQL 16.4 + PostGIS 3.4.3 (`29` migrations, `146` base tables, `2` domain views)**, Redis Pub/Sub, SSE outbox relay |
| *"Is Lifeline Grid integrated with ABDM, e-RaktKosh, or live OSRM traffic?"* | Partial / generic blueprint uncertainty | **`SHARED-003`:** *"No. None of ABDM, e-RaktKosh, live OSRM routing, live traffic feeds, live EHR/HMIS bed sensors, SMS gateways, or external paid LLMs are connected in this prototype."* |
| *"What is my current Care Mission status?"* (Patient) | Static workflow explanation only | **`LIVE-DB`:** Returns caller's exact `mission_code`, `canonical_stage`, `raw_state`, timestamp, and `*Source: live synthetic database.*` |
| *"How many pending referrals do we have right now?"* (Hospital) | Static referral queue description only | **`LIVE-DB`:** Returns exact org-scoped `pending`, `accepted`, `declined` counts + honest `UNCONFIRMED` note when `bed_rows = 0` |

## 3. Personality, Voice & Avatar Preservation

- All 6 established names, personalities, accent themes, `5` attached portraits (`HAVEN` `HV` fallback), and `6` distinct voice identities (`Tara`, `Rishi`, `Karen`, `Daniel`, `Moira`, `Aman`) remain unchanged.
- Both `LIVE_DATA_QUERY` and Layer A/B responses produce **one single final answer** shared identically between the chat UI and Voice Mode TTS.
