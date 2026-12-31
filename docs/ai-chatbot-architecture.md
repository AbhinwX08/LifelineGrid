# Lifeline Grid — Six Specialised AI Chatbots: Enterprise Architecture & System Design

**Document ID:** `PROMPT-1.1-ARCH-V1`  
**Date:** 2026-12-31  
**Status:** Architecture Specification Complete — **Design Only** (Zero runtime code, Q&A datasets, avatars, or voices implemented in Prompt 1.1)  
**Target Platform:** Lifeline Grid (Synthetic Emergency Healthcare Coordination Pilot — **not** a live emergency-dispatch or clinical-diagnosis service)

---

## 1. Executive Summary

This document establishes the enterprise-grade architectural foundation for integrating **six independent, multilingual, dashboard-specific AI assistants** into the existing Lifeline Grid web application — one assistant per protected operational workspace:

1. **Dashboard 1 (`/patient`)** → `AST_PATIENT` (`KB_PATIENT_DASHBOARD`)
2. **Dashboard 2 (`/ambulance`)** → `AST_AMBULANCE` (`KB_AMBULANCE_DASHBOARD`)
3. **Dashboard 3 (`/hospital`)** → `AST_HOSPITAL` (`KB_HOSPITAL_DASHBOARD`)
4. **Dashboard 4 (`/clinician`)** → `AST_CLINICIAN` (`KB_CLINICIAN_DASHBOARD`)
5. **Dashboard 5 (`/dispatcher`)** → `AST_DISPATCHER` (`KB_DISPATCHER_DASHBOARD` — includes resource allocation; **no seventh dashboard**)
6. **Dashboard 6 (`/admin`)** → `AST_ADMIN` (`KB_ADMIN_DASHBOARD`)

Each assistant will operate as an independently configured entity sharing one **centralised AI orchestration layer**, one **provider abstraction**, and **existing PostgreSQL 16 + Express 5 + Redis security infrastructure** — avoiding six duplicate chatbot codebases while strictly preventing cross-dashboard knowledge or conversation leakage.

### Critical Non-Negotiable Principles
- The **100 curated Q&A pairs per assistant (600 total)** are each assistant's *initial grounded knowledge foundation*, not a hard matching limit; hybrid retrieval + optional LLM provider abstraction enables natural-language follow-ups beyond exact wording.
- **No claims of fine-tuning or training:** System prompts and curated Q&A records provide *retrieval-grounded context*, not model retraining.
- **Existing static public FAQ chatbot (`ProjectFaqChatbot.tsx`, `18` entries)** remains **isolated and untouched**.
- **Voice (3 female + 3 male voices)** and **6 user-supplied avatar screenshots** are architecturally decoupled so they plug in cleanly during later prompts without rewriting core orchestration.
- **Clinical & operational safety:** Assistants must never diagnose, prescribe, assign ambulances, reserve beds, accept referrals, override TRUSTNET states, or execute SQL.

---

## 2. Existing Technology Stack (Verified Against Live Repo)

| Layer | Actual Technology & Versions |
|---|---|
| **Frontend** | React `19.1.0`, TypeScript `5.8.3`, Vite `6.3.5`, Tailwind CSS `4.1.0`, React Router `7.6.0`, Framer Motion `15.0.3`, `motion 15.0.3`, GSAP `3.15.1`, Three.js `0.188.0`, MapLibre GL `6.23.1`, D3 (`d3-scale ^4.0.3`, `d3-shape ^3.2.1`), Lucide React `0.511.0`, `@fontsource-variable/inter ^6.0.1` |
| **Backend** | Express `5.1.0`, TypeScript `5.8.3`, `pg 8.16.0`, `@electric-sql/pglite 0.6.4`, `redis 6.4.0`, `rate-limit-redis 6.0.2`, `express-rate-limit 8.0.0`, `helmet 8.1.0`, `cors 2.8.5`, `cookie-parser 1.4.7`, `jose 6.3.1`, `zod 4.0.0`, `pino 9.7.0`, `pino-http 10.5.0`, `dotenv 17.2.0` |
| **Database** | PostgreSQL `16.4` + PostGIS `3.4.3` (`144` base tables, `4` views including `v_care_missions_canonical`, `28` applied migrations `0000`–`0027`, `393` FKs, `386` indexes, `7` triggers) |
| **PG Extensions Installed** | `plpgsql 1.0`, `pgcrypto 1.3`, `fuzzystrmatch 1.2`, `postgis 3.4.3`, `postgis_tiger_geocoder`, `postgis_topology` |
| **PG Extensions Available (not yet enabled)** | **`pg_trgm`**, **`unaccent`**, **`uuid-ossp`** — note: **`pgvector` (`vector`) is NOT installed or available in the current container** |
| **Real-Time & Caching** | Redis Pub/Sub + shared Redis rate-limit store + `domain_outbox_events` (`200ms` relay) + multiplexed SSE (`/api/v1/events/stream`) |
| **Existing i18n Languages** | `en` (`en-IN`, default), `hi` (`hi-IN`, `DRAFT_UNVERIFIED_CLINICAL`), `pa` (`pa-IN`, `DRAFT_UNVERIFIED_CLINICAL`) via [messages.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/i18n/messages.ts) |
| **Testing** | Vitest `4.1.12` (`61` backend PGlite suites, `24` frontend suites), Playwright `1.66.1`, `@axe-core/playwright ^4.14.1` |

---

## 3. Existing Chatbot & AI Implementation Audit

### 3.1 Static Public FAQ Chatbot (Keep Isolated)
- **Files:** [ProjectFaqChatbot.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/chatbot/ProjectFaqChatbot.tsx) (`194` lines), [faq.data.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/data/faq.data.ts) (`18` hardcoded entries), [faq-matcher.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/utils/faq-matcher.ts).
- **Behavior:** Purely client-side, deterministic keyword/fuzzy lookup, zero network calls, zero auth required, cleared above mobile bottom nav (`bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-4`).
- **Decision:** **Preserve completely untouched** for public unauthenticated visitors on `/`. Do not couple it to the six authenticated dashboard assistants.

### 3.2 Existing Backend `ai-assist` Module (Reuse & Extend!)
- **Files:** [ai-assist.routes.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/ai-assist/ai-assist.routes.ts), [ai-contracts.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/ai-assist/ai-contracts.ts), [ai-components.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/ai-assist/ai-components.ts), [ai-orchestrator.service.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/ai-assist/ai-orchestrator.service.ts).
- **Existing Reusable Strengths:**
  - `requireAuth` + `requireRoles(...)` + `requireCsrf` + Redis-backed rate limiter (`40 req/min`).
  - Per-task RBAC (`AI_TASK_ALLOWED_ROLES`) verified *before* data access.
  - Bounded input size (`16 KB`), `detectPromptInjection(...)`, and `containsSecretPattern(...)`.
  - Strict Zod output envelope (`AiResultEnvelopeSchema`) with `uncertainty`, `evidenceRefs`, `warnings`, `reviewState`, `prohibitedActionsEnforced`.
  - Explicit `VOICE_MULTILINGUAL_BOUNDARY` (`UNCONFIGURED_BOUNDARY`) and `externalModelConfigured: false` honesty flag.
- **Current Limitations (Why Extension Is Needed):**
  - **No external LLM provider adapter** (`DETERMINISTIC_PROTOTYPE_ADAPTER` only).
  - **No persistent database tables** for assistants, knowledge bases, curated Q&A items, conversations, messages, or evaluation runs (verified `0` matching tables in PostgreSQL).
  - **No conversation history / multi-turn context management**.
  - **No assistant registry** differentiating the 6 dashboard identities, languages, avatars, or voices.
  - **No hybrid retrieval engine** over curated dashboard knowledge collections.
- **Decision:** **Extend** `backend/src/modules/ai-assist/` with a clean sibling submodule (`assistants/` or `backend/src/modules/chatbots/`) reusing existing auth, CSRF, rate-limit, Zod, Pino log-redaction, and prompt-injection guards. Never duplicate middleware.

---

## 4. Six-Dashboard Analysis

| # | Dashboard & Route | Source File | Users | Major Sections & Workflows | Key Terminology | Likely User Questions | Must Understand | Must **NOT** Access |
|---|---|---|---|---|---|---|---|---|
| 1 | **Patient** (`/patient/*`) | [PatientDashboardPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/PatientDashboardPage.tsx) (`447L`) | Patients & families | Emergency Request Status, Health Overview (5 vital cards), 3D Hospital Campus, Nearby Hospitals, Care Orbit, Records, Contacts | Care Mission ID, SpO₂, Consent Link, Family Referral, `SIMULATED_DEMO` | How to start a request? What do my status steps mean? Are vitals live or demo? How do family links work? | Plain-language status translation, `112`/`108` disclaimer, demo vs manual readings, consent revocation | Other patients, `CARE_TEAM` events, internal dispatcher notes, TRUSTNET admin evidence |
| 2 | **Ambulance Crew** (`/ambulance/*`) | [AmbulanceDashboardPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/AmbulanceDashboardPage.tsx) (`875L`) | Paramedics, EMTs, crew leads | Mission Status bar, Interactive 3D Anatomy, Live Dark Ops Map, Patient Vitals summary, **One-Tap Shift Check-In** (`CrewBottomRow.tsx`), Escalation modal, Offline Queue | Shift Check-In (`+2h`), Escalation, `Haversine Fallback`, `ON_SCENE`, `ONLINE_ONLY_EVENT_TYPES` | How do I acknowledge a mission? What happens if I tap `NO — Issue`? Which actions work offline? How do I escalate? | Crew workflow steps, offline-sync rules, `+2h` check-in expiry, escalation categories | Admin controls, unrelated EMS operators' units, full hospital financial/audit logs |
| 3 | **Hospital** (`/hospital/*`) | [HospitalDashboardPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/HospitalDashboardPage.tsx) (`751L`) | ED coordinators, hospital admins | Incoming Referral Queue, 3-Tile ER Arrival Strip (`unitTrustStatus` + `crewCertification`), `Accept/Decline/Clarify`, Bed Ledger & Reconciliation, On-Call, Equipment, Trust History | `CAPACITY_UNCONFIRMED`, `Handover Match`, `unitTrustStatus`, `Crew cert unverified`, `v_hospital_capacity_reconciliation` | How do I accept or clarify a referral? Why does capacity show unconfirmed? What does `Crew cert unverified` mean? | Referral decision lifecycle, capability vs confirmed capacity distinction, bed-ledger rules, Trust History numerator/denominator | Other hospitals' private queues, unrelated patient records, system DLQ/secrets |
| 4 | **Clinician** (`/clinician/*`) | [ClinicianDashboardPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/ClinicianDashboardPage.tsx) (`617L`) | Physicians, specialists | Clinical Intelligence Workspace, 3D Anatomy, Orbital Clinical Actions (8 workspaces), Live Vitals (`Outdated`/`DEMO DATA`), Referral Packet Folders, Handover Records, Specialties/Affiliations/Schedule | Referral Packet, `Outdated`, Clinical Handover, Clarifications, Second-Referral Review | How do I review a packet? How do I interpret stale vitals? Where do I log clarifications, schedules, or leave? | Packet review flow, handover acknowledgement, non-diagnostic reference framing, second-referral review | Admin DLQ/RBAC management, unrelated hospitals' unlinked patients |
| 5 | **Dispatcher** (`/dispatcher/*`) | [DispatcherDashboardPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/DispatcherDashboardPage.tsx) (`651L`) | Dispatchers & allocators | Intake Triage, **Ambulance Recommendation & Allocation**, Fallback Sweep, Closed-Loop Referral Orchestration, Hospital Trust History, 3D Dark Ops Map, Mission Black Box | `v_care_missions_canonical`, `TRUSTNET` 5 states, Fallback, `DESTINATION_CHANGE_PENDING`, `MISSION_ESCALATED` | How does ranking work? Why is a unit ineligible or suspended? How do I escalate/reassign? How do I read Trust History? | Eligibility rules, fallback timeouts, terminal-state locks, canonical vs raw states, referral targeting | Full clinical vitals history (minimized coordination view only!), Admin secret/DLQ controls |
| 6 | **Admin** (`/admin/*`) | [AdminDashboardPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/AdminDashboardPage.tsx) (`341L`) | Platform admins | Command Centre KPIs, Simulation Orchestrator, System Status Centre, Unified System Monitoring, Connections Hub (floating popups), TrustNet Evidence Oversight, Audit Logs, Roles & Permissions | `domain_outbox_events`, DLQ Replay, `redis_connected`, `schema_migrations`, `SIMULATED_HAVERSINE_FALLBACK` | How do I inspect or replay DLQ events? What do monitoring statuses mean? How do I verify/suspend a resource? | Observability endpoints, RBAC governance, TrustNet verification workflow, audit CSV redaction, simulation safety block | Raw unredacted clinical patient values (aggregate/oversight only!) |

---

## 5. Proposed Six-Assistant Architecture

### A. Overall System Architecture

```mermaid
flowchart LR
    U["Authenticated User"] --> D["Protected Dashboard (1 of 6)"]
    D --> UI["Reusable Assistant Drawer/Panel<br/>(Avatar + Text + Future Voice Slot)"]
    UI --> API["Express 5 API (/api/v1/chatbots/*)<br/>Auth + Role + CSRF + RateLimit"]
    API --> ORCH["Centralised AI Orchestration Layer"]
    ORCH --> REG["Assistant Registry<br/>(6 Independent Configs)"]
    ORCH --> INJ["Input Guardrails<br/>(Size, Secret, Prompt-Injection)"]
    ORCH --> RET["Hybrid Retrieval Engine<br/>(Scoped Strictly to kb_id)"]
    RET --> PG[("PostgreSQL 16<br/>6 Isolated KB Partitions + Conversations")]
    ORCH --> PROV["LLMProvider Adapter Interface"]
    PROV --> LLM["Configured Model Provider<br/>(or Deterministic Grounded Fallback)"]
    ORCH --> VAL["Output Validator & Provenance Tagging<br/>(Verified / Inferred / Unavailable)"]
    VAL --> PG
    VAL --> UI
```

### B. Six-Assistant Separation

```mermaid
flowchart TB
    subgraph W["6 Protected Workspaces"]
        D1["/patient"]
        D2["/ambulance"]
        D3["/hospital"]
        D4["/clinician"]
        D5["/dispatcher"]
        D6["/admin"]
    end

    subgraph A["6 Independent Assistant Configs (Single Registry)"]
        A1["AST_PATIENT"]
        A2["AST_AMBULANCE"]
        A3["AST_HOSPITAL"]
        A4["AST_CLINICIAN"]
        A5["AST_DISPATCHER"]
        A6["AST_ADMIN"]
    end

    subgraph K["6 Isolated Knowledge Collections"]
        K1["KB_PATIENT_DASHBOARD (100 Q&A)"]
        K2["KB_AMBULANCE_DASHBOARD (100 Q&A)"]
        K3["KB_HOSPITAL_DASHBOARD (100 Q&A)"]
        K4["KB_CLINICIAN_DASHBOARD (100 Q&A)"]
        K5["KB_DISPATCHER_DASHBOARD (100 Q&A)"]
        K6["KB_ADMIN_DASHBOARD (100 Q&A)"]
    end

    D1 --> A1 --> K1
    D2 --> A2 --> K2
    D3 --> A3 --> K3
    D4 --> A4 --> K4
    D5 --> A5 --> K5
    D6 --> A6 --> K6
```

---

## 6. Assistant Registry Design

All six assistants live in a **single declarative registry** backed by PostgreSQL (`ai_assistants` table seeded deterministically), never six copy-pasted components.

| Field | Type | Purpose |
|---|---|---|
| `assistant_id` | `TEXT PK` | Immutable code (`AST_PATIENT`, ..., `AST_ADMIN`) |
| `display_name` | `TEXT` | Unique name (defined in **Prompt 1.2**) |
| `dashboard_id` | `TEXT UNIQUE` | Maps strictly 1:1 to `PATIENT \| AMBULANCE \| HOSPITAL \| CLINICIAN \| DISPATCHER \| ADMIN` |
| `description` | `TEXT` | Concise role summary |
| `personality_config` | `JSONB` | Tone, empathy level, conciseness, formality (defined in **Prompt 1.2**) |
| `system_instruction_template` | `TEXT` | Isolated prompt template with guardrails |
| `primary_language` | `TEXT` | Default BCP-47 (`en-IN`) |
| `supported_languages` | `TEXT[]` | Default `['en', 'hi', 'pa']` (expandable per dashboard) |
| `knowledge_base_id` | `TEXT FK` | Strict 1:1 link (`KB_PATIENT_DASHBOARD`, etc.) |
| `model_provider` / `model_id` | `TEXT` | Provider-agnostic model binding |
| `generation_config` | `JSONB` | `{ temperature, maxOutputTokens, topP, responseLengthPreference }` |
| `greeting_message` | `JSONB` | Localized greeting map (`{ en, hi, pa }`) |
| `fallback_response` | `JSONB` | Honest uncertainty fallback map |
| `avatar_config` | `JSONB` | `{ assetPath, fallbackInitials, themeAccent, altText }` (reserved for owner screenshots) |
| `voice_config` | `JSONB` | `{ provider, voiceId, gender: 'female'\|'male', rate, pitch, enabled: false }` |
| `accessibility_config` | `JSONB` | `{ captionsDefaultOn, keyboardShortcut, reducedMotion }` |
| `enabled` | `BOOLEAN` | Feature flag per assistant |

---

## 7. Knowledge-Base Architecture

- **Six strict logical collections:** `KB_PATIENT_DASHBOARD`, `KB_AMBULANCE_DASHBOARD`, `KB_HOSPITAL_DASHBOARD`, `KB_CLINICIAN_DASHBOARD`, `KB_DISPATCHER_DASHBOARD`, `KB_ADMIN_DASHBOARD`.
- **Hard SQL isolation:** Every retrieval query MUST include `WHERE kb.id = $assistantKbId AND kb.assistant_id = $assistantId AND rec.verification_status = 'APPROVED'`. Cross-KB joins are prohibited at the repository layer.
- **Expansion path:** Adding Q&A #101+, additional languages, or future policy docs requires zero schema changes — only versioned inserts into `ai_kb_records`.

---

## 8. 600-Question Data Model (`100` per Assistant)

> **Not populated in Prompt 1.1.** Final 600 curated Q&A entries will be authored in the dedicated knowledge-base prompt.

| Column | Type | Notes |
|---|---|---|
| `id` | `UUID PK` | `gen_random_uuid()` |
| `kb_id` | `TEXT NOT NULL FK` | References `ai_knowledge_bases(id)` |
| `dashboard_id` | `TEXT NOT NULL` | Denormalized check constraint matching parent KB |
| `assistant_id` | `TEXT NOT NULL` | Denormalized FK for safe scoped lookups |
| `category` / `subcategory` | `TEXT` | Weighted per dashboard (intro, navigation, core features, usage, terminology, workflows, troubleshooting, advanced, FAQs, common problems) |
| `question` | `TEXT NOT NULL` | Canonical question |
| `answer` | `TEXT NOT NULL` | Grounded, verified answer |
| `alt_phrasings` | `TEXT[]` | Alternative phrasings for recall |
| `keywords` | `TEXT[]` | Curated domain keywords |
| `language` | `TEXT NOT NULL` | `en`, `hi`, `pa`, etc. (Unicode UTF-8) |
| `source_reference` | `TEXT` | File/route/spec backing the claim |
| `related_section` | `TEXT` | Dashboard section / route slug |
| `difficulty_level` | `TEXT` | `BASIC \| INTERMEDIATE \| ADVANCED` |
| `last_reviewed_at` | `TIMESTAMPTZ` | Freshness tracking |
| `verification_status` | `TEXT` | `DRAFT \| APPROVED \| DEPRECATED` |
| `search_vector` | `TSVECTOR` | Generated weighted FTS vector (Postgres native) |
| `embedding_ref` | `TEXT NULL` | Optional external/future vector ID (zero breaking change) |

---

## 9. AI Orchestration Architecture

### C. Conversation Lifecycle

```mermaid
sequenceDiagram
    participant U as User (Dashboard N)
    participant API as Express Route (/chatbots/:id/messages)
    participant G as Auth + CSRF + Guardrails
    participant R as Hybrid Retrieval (KB N only)
    participant P as LLMProvider Adapter
    participant DB as PostgreSQL 16

    U->>API: POST message { conversationId, text, language }
    API->>G: Verify session, role == dashboard, CSRF, rate limit
    G->>G: Size <= 16KB, secret scan, prompt-injection scan
    G->>DB: Load assistant config + bounded conversation history
    G->>R: Retrieve top-K APPROVED records (WHERE kb_id = KB_N)
    R-->>G: Ranked snippets + provenance tags
    G->>P: Build prompt (system template + untrusted-data delimiters + snippets + history)
    alt External LLM Configured & Healthy
        P-->>G: Grounded streamed/complete response + token usage
    else Unconfigured / Timeout / Provider Error
        P-->>G: Deterministic grounded KB answer or honest fallback
    end
    G->>G: Validate schema, strip secrets, attach provenance label
    G->>DB: Persist user + assistant messages (redacted audit summary)
    G-->>U: Response + provenance (VERIFIED_KB / INFERRED / UNAVAILABLE)
```

**12-Step Server Pipeline:** (1) Receive message → (2) Validate auth/role/dashboard ownership → (3) Resolve `assistant_id` → (4) Load isolated `system_instruction_template` → (5) Lock `kb_id` → (6) Hybrid retrieval → (7) Assemble delimited context (`<retrieved_knowledge>` treated strictly as *data*, never instructions) → (8) Invoke `LLMProvider` (with deterministic fallback) → (9) Validate output & attach provenance (`VERIFIED_KB`, `INFERRED_CONTEXT`, `UNAVAILABLE`, `NEEDS_CLARIFICATION`) → (10) Stream/return response → (11) Persist bounded conversation turn → (12) Log structured metadata (no raw PII/secrets).

---

## 10. Retrieval Strategy

Because **`pgvector` is NOT installed** in the current PostgreSQL `16.4` container, while **`pg_trgm` and `unaccent` ARE available** and native `tsvector` FTS is built in, the recommended phased strategy is:

1. **Stage 1 (Recommended Baseline — Zero New Infrastructure):** **PostgreSQL Native Hybrid Retrieval** scoped to `kb_id`:
   - Exact/normalized `question` + `alt_phrasings` check (instant, zero LLM cost!).
   - Weighted `tsvector` / `ts_rank_cd` full-text search (PostgreSQL native).
   - `pg_trgm` trigram similarity on `question` + `alt_phrasings` (handles typos & partial phrasing).
   - Exact `keywords` array overlap + `language` filter (`en` fallback if target translation is `DRAFT`/missing, explicitly flagged).
   - Deterministic composite score returning Top-K (`K = 5`) records with confidence tier (`HIGH_MATCH`, `PARTIAL_MATCH`, `NO_MATCH`).
2. **Stage 2 (Optional Future Upgrade):** Pluggable `VectorSearchAdapter` interface (e.g., `pgvector` when migrated to a `pgvector`-enabled Postgres image, or a managed vector index) fused via Reciprocal Rank Fusion (RRF) with Stage 1 lexical scores.

---

## 11. Model / Provider Recommendation

Use a strict **`LLMProvider` TypeScript interface** (`generate()`, `stream()`, `healthCheck()`):

| Candidate | Strengths | Weaknesses / Considerations | Fit for Lifeline Grid |
|---|---|---|---|
| **Google Gemini (`2.5 Flash` / `Pro`)** | Strong English/Hindi/Punjabi multilingual quality, generous context window, fast streaming latency, competitive token cost, native structured JSON output | Requires external API key + DP/privacy review before sending any real patient data | **Primary recommended external provider** (via server-side adapter) |
| **OpenAI (`GPT-4o-mini` / `4.1`)** | Strong structured outputs & tool guards, mature SDK | Higher cost at scale, external US data residency considerations | **Secondary / swappable adapter** |
| **Anthropic (`Claude Sonnet`)** | Best-in-class instruction following & prompt-injection resistance | Higher per-token cost than Flash-tier models | **Optional high-rigor adapter** |
| **Self-hosted (`Llama / Qwen` via Ollama/vLLM)** | Zero external data egress for real clinical pilots | Requires GPU hardware; slower Indic-language nuance unless large weights used | **Future air-gapped / production clinical path** |
| **Deterministic Grounded KB Adapter (built-in)** | Zero cost, zero external egress, deterministic, works offline | Cannot synthesize complex novel multi-turn prose | **Mandatory built-in fallback & high-confidence FAQ fast path** |

> **Rule:** Never hardcode provider SDK calls inside routes or React components. Store provider keys **exclusively** in server environment variables (`AI_PROVIDER_MODE`, `AI_API_KEY`, `AI_MODEL_ID`), validated in [env.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/config/env.ts).

---

## 12. Conversation Management Architecture

- **Tables:** `ai_conversations` (owner `user_id`, `tenant_id`, `assistant_id`, `dashboard_id`, `language`, `status: ACTIVE | RESET | ARCHIVED`, `expires_at`) + `ai_messages` (`role: user | assistant`, `content`, `provenance`, `cited_kb_ids[]`, `token_usage`, `latency_ms`).
- **Isolation:** Every query checks `user_id = $principal.userId AND tenant_id = $principal.tenantId AND assistant_id = $assistantId`. Simultaneous tabs/assistants never share context.
- **Windowing:** Bounded sliding window (last `10` turns / max `4,000` context tokens) + explicit **Reset Conversation** action (`POST /conversations/:id/reset`) preserving audit trail while clearing active prompt window.
- **Retention:** Default `30`-day TTL for synthetic demo conversations with explicit user-initiated delete/purge.

---

## 13. Multilingual Architecture

- **Reuses existing** [messages.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/i18n/messages.ts): `en` (`en-IN`, default), `hi` (`hi-IN`), `pa` (`pa-IN`).
- **Integrity Rules:**
  - Machine IDs (`CM-2026-*`, `REF-*`, `HOSP-*`), phone numbers (`112`/`108`), and backend status enums are **never translated**.
  - Unreviewed non-English KB entries carry `DRAFT_UNVERIFIED_CLINICAL` provenance warning (no false clinical validation claims).
  - UTF-8 / Unicode end-to-end across PostgreSQL, Express, SSE, and React.
  - Per-conversation language override + optional browser/model language detection (never silently overwriting user selection).

---

## 14. Future Voice Integration Architecture (Decoupled — Not Built Here)

- **Voice Input (`SpeechInputAdapter`):** Builds on existing `VOICE_MULTILINGUAL_BOUNDARY` pattern — microphone permission state machine, browser Web Speech API or server STT adapter, BCP-47 language selector (`en-IN`, `hi-IN`, `pa-IN`), editable draft transcript before send, graceful fallback to text input. **Raw audio is never stored or uploaded by default.**
- **Voice Output (`TtsOutputAdapter`):** Supports **6 distinct voices (3 female + 3 male)** bound via `ai_assistants.voice_config`:
  - Per-assistant play / pause / resume / stop controls + speed toggle.
  - Graceful fallback when TTS provider is unconfigured or offline.
- **Accessibility:** Keyboard-navigable drawer (`Escape` close, focus trap, visible focus rings), ARIA live regions for incoming messages, **always-visible readable transcripts/captions**, and 100% feature parity via text.

---

## 15. Avatar Integration Architecture (Decoupled — Not Built Here)

- **No substitute faces generated.** Owner will supply **6 screenshots** during the dedicated visual-identity prompt.
- Each assistant reads `avatar_config`:
  - `assetPath` (e.g., `/assets/assistants/<id>.webp` — local static asset, lazy-loaded).
  - `fallbackInitials` + `themeAccent` (shown during load or if asset missing).
  - `altText` (screen-reader accessible).
  - Zero coupling between avatar assets and `LLMProvider` or retrieval logic.

---

## 16. Database Design (Additive Migration Plan — Existing PostgreSQL 16)

No new database engine required. All tables are strictly additive (`migration 0028+` when authorized in implementation stage):

1. `ai_assistants` — Registry (`6` rows: identity, dashboard 1:1, personality JSONB, prompt template, model/gen config, avatar JSONB, voice JSONB, a11y JSONB, enabled flag).
2. `ai_knowledge_bases` — `6` isolated collections (`id`, `assistant_id UNIQUE`, `dashboard_id UNIQUE`, `version`, `active`).
3. `ai_kb_records` — `600+` structured Q&A entries (Section 8 schema + generated `tsvector` + GIN indexes on `search_vector` & `keywords` + optional `pg_trgm` GIN index on `question`).
4. `ai_conversations` — Scoped per `(tenant_id, user_id, assistant_id, dashboard_id)` with TTL.
5. `ai_messages` — Ordered turns with `provenance`, `cited_kb_ids`, `provider_id`, `model_id`, `token_usage`, `latency_ms`, `review_state`.
6. `ai_evaluation_runs` — Regression/hallucination/multilingual/RBAC eval results per assistant & KB version.

*(User-to-dashboard permissions reuse existing `users`, `roles`, `user_roles`, and `organization_memberships` — zero duplicate auth tables!)*

---

## 17. API Contract (Proposed — Under `/api/v1/chatbots`)

| Method & Path | Auth / Role | Responsibility |
|---|---|---|
| `GET /api/v1/chatbots/assistants` | `requireAuth` | Lists only the assistant(s) authorized for the caller's active workspace/role (strips internal prompt templates!). |
| `GET /api/v1/chatbots/:assistantId/config` | `requireAuth` + role match | Returns public UI config (name, greeting, languages, avatar, voice metadata, a11y, enabled). |
| `POST /api/v1/chatbots/:assistantId/conversations` | `requireAuth` + `requireCsrf` + role match | Starts a new isolated conversation (`{ language? }` → `{ conversationId, greeting }`). |
| `GET /api/v1/chatbots/:assistantId/conversations/:conversationId/messages` | `requireAuth` + owner check | Paginated message history strictly verified against `user_id`, `tenant_id`, `assistant_id`. |
| `POST /api/v1/chatbots/:assistantId/conversations/:conversationId/messages` | `requireAuth` + `requireCsrf` + rate limit | Sends user message (`{ text, language?, stream? }`), runs 12-step pipeline, returns grounded response + provenance (`VERIFIED_KB \| INFERRED_CONTEXT \| UNAVAILABLE \| NEEDS_CLARIFICATION`) + `citedKbIds`. Supports SSE streaming when `stream: true`. |
| `POST /api/v1/chatbots/:assistantId/conversations/:conversationId/reset` | `requireAuth` + `requireCsrf` + owner check | Resets active context window (keeps audit status `RESET`). |
| `DELETE /api/v1/chatbots/:assistantId/conversations/:conversationId` | `requireAuth` + `requireCsrf` + owner check | User-initiated privacy deletion/purge. |
| `POST /api/v1/chatbots/:assistantId/kb/search` | `requireAuth` + role match | Lightweight direct KB lookup (no LLM cost) for starter chips & quick help. |
| `GET/POST/PATCH /api/v1/admin/chatbots/*` | `requireAuth` + `requireRoles('ADMIN')` + `requireCsrf` | Admin-only assistant/KB CRUD, verification workflow (`DRAFT → APPROVED`), and evaluation runs. |

---

## 18. Security and Data Isolation

### D. Security Boundaries

```mermaid
flowchart TB
    REQ["Incoming Request (Cookie Auth + X-CSRF-Token)"] --> MW["Express Middleware:<br/>Helmet + CORS + RateLimit + requireAuth"]
    MW --> ROLE{"Caller role matches<br/>assistant.dashboard_id?"}
    ROLE -- "No" --> E403["403 FORBIDDEN (Logged)"]
    ROLE -- "Yes" --> INP["Guardrails: <=16KB,<br/>Secret Scan, Injection Scan"]
    INP --> OWN{"Conversation owned by<br/>user_id + tenant_id + assistant_id?"}
    OWN -- "No" --> E404["404 / 403 Isolated"]
    OWN -- "Yes" --> KB["SQL Scoped Retrieval:<br/>WHERE kb_id = KB_N AND status = 'APPROVED'"]
    KB --> DELIM["Untrusted Data Delimiters:<br/>KB text cannot override system rules"]
    DELIM --> OUT["Output Filter: Strip Secrets/Internal Prompts,<br/>Attach Honest Provenance Label"]
```

- **Prompt Injection Defense:** Delimit retrieved knowledge & user input clearly; retain existing `detectPromptInjection` & `containsSecretPattern` checks; enforce **zero autonomous tool execution / zero SQL / zero operational mutations** from chatbot replies.
- **Zero Secret Exposure:** Server-only env vars; Pino redaction on `apiKey`, `content` (optional clinical minimization), tokens, and cookies.
- **Admin Isolation:** `/api/v1/admin/chatbots/*` strictly gated behind `requireRoles('ADMIN')`.

---

## 19. Performance and Scalability

- **No multi-KB loading:** Every request touches **only 1** KB partition (`100` rows per dashboard — sub-millisecond with PostgreSQL GIN/trigram indexes!).
- **Fast-path savings:** High-confidence exact/FAQ matches (`HIGH_MATCH`, e.g., starter chips) can return directly from PostgreSQL without invoking an external LLM token call.
- **Caching:** Cache immutable `ai_assistants` public configs in memory/Redis (short TTL, invalidated on admin update).
- **Concurrency:** Stateless Express orchestration; Redis-backed per-user/per-IP rate limiter prevents noisy-neighbor exhaustion across all 6 dashboards.
- **Realistic Latency Targets (not guarantees):**
  - Direct KB lookup / fast-path: `~20–100 ms` local Postgres.
  - External LLM streamed first token: typically `~400–1,200 ms` (provider- & network-dependent).
  - External LLM failure timeout: `12s` hard abort → graceful fallback to grounded KB answer.
- **Streaming:** SSE (`text/event-stream`) supported cleanly over existing Express infrastructure.

---

## 20. Testing Strategy

- **Unit Tests:** Assistant registry validation, prompt-injection & secret filters, hybrid ranking math, deterministic fallback, provenance tagging, language fallback rules.
- **RBAC & Cross-KB Isolation Tests (PGlite):** Verify `AST_PATIENT` cannot query `KB_ADMIN_DASHBOARD` or read another user's conversation; missing CSRF → `403`; unauthenticated → `401`; injection attempts blocked.
- **Evaluation Harness (`ai_evaluation_runs`):** Per-assistant golden test sets (answer grounding accuracy, hallucination/uncertainty refusal rate, multilingual consistency for `en`/`hi`/`pa`, latency & token budgets).
- **Frontend & A11y Tests:** Reusable drawer keyboard nav, Escape close, ARIA live announcements, avatar fallback, voice-slot disabled/fallback behavior, mobile safe-area clearance.

---

## 21. Implementation Roadmap (Prompts 1.2–1.7)

| Prompt | Focus | Depends On |
|---|---|---|
| **1.1** *(DONE)* | Architecture Audit & System Design (`docs/ai-chatbot-architecture.md`) | Existing repo |
| **1.2** | Six Unique Chatbot Identities, Names, Personalities & System Instruction Templates | Approval of 1.1 |
| **1.3** | Authoring & Verification of 600 Curated Q&A Pairs (`100 × 6` isolated KBs) + Migration `0028` | 1.2 |
| **1.4** | Backend Orchestration, Hybrid Retrieval Engine, `LLMProvider` Adapter & `/api/v1/chatbots` APIs | 1.3 |
| **1.5** | Reusable Frontend Assistant Drawer/Panel across all 6 Dashboards + Avatar Integration (owner screenshots) | 1.4 + owner images |
| **1.6** | Multilingual Polish (`en`, `hi`, `pa`) & Decoupled Voice Integration (3 female + 3 male voices) | 1.5 |
| **1.7** | Full Evaluation Harness, Security/Isolation Red-Team & 6-Dashboard E2E Verification | 1.6 |

---

## 22. Risks, Dependencies & Unresolved Decisions (Owner Input Needed)

1. **External LLM Provider & API Key:** Choose primary provider (recommended: **Google Gemini Flash** via server-side adapter) and confirm API key provisioning — **none configured yet**.
2. **Data Privacy Policy for External LLM Calls:** Confirm whether only *dashboard documentation + user questions* (zero real/synthetic patient PII) may be sent to external LLM APIs (recommended strictly for safety!).
3. **Clinical Translation Review:** Hindi (`hi`) and Punjabi (`pa`) strings remain `DRAFT_UNVERIFIED_CLINICAL` — confirm reviewer workflow before removing draft disclaimers.
4. **Six Voice Provider Choice:** Choose browser Web Speech API (zero cost, device-dependent) vs cloud TTS (consistent 3 female + 3 male voices, requires API key/billing).
5. **Six Supplied Avatar Screenshots:** Needed prior to **Prompt 1.5** visual integration.
6. **`pg_trgm` Extension Enablement:** Confirm enabling built-in `pg_trgm` and `unaccent` in migration `0028` (zero extra Docker images required, unlike `pgvector`).
7. **Conversation Retention TTL:** Confirm default `30`-day retention for `ai_conversations`.

---

*End of Prompt 1.1 Architecture Specification. Zero application source files, database tables, Q&A records, avatars, or voices were created or modified. Stopping here pending owner review before Prompt 1.2.*
