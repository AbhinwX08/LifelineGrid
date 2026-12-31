# Lifeline Grid — AI Model Integration Audit (Prompt 1.4, Task 1)

**Date:** 2026-12-31  
**Scope:** Forensic pre-implementation audit of Prompts 1.1, 1.2, and 1.3, environment configuration, database schema, security controls, and conversation readiness.  
**Rule Observed:** Zero secret values printed or committed; only environment variable *presence* was inspected.

---

## 1. Existing AI Architecture Summary

| Layer | Current Location | Actual State (Pre-Prompt 1.4) |
|---|---|---|
| Architecture Blueprint | `docs/ai-chatbot-architecture.md` (Prompt 1.1) | Complete (`415` lines). Confirmed `pgvector` is not installed in PostgreSQL container. |
| Six Identities & System Prompts | `backend/src/modules/ai-assist/identities/*` (Prompt 1.2) | Complete. Strict 1:1 registry (`AST_PATIENT`/`MIRA`, `AST_DISPATCHER`/`VECTOR`, `AST_AMBULANCE`/`RELAY`, `AST_HOSPITAL`/`HAVEN`, `AST_CLINICIAN`/`CLARITY`, `AST_ADMIN`/`SENTINEL`), centralized `GLOBAL_LIFELINE_SAFETY_RULES`, `toPublicAssistantProfile()` strips internal system prompts. |
| Six Isolated Knowledge Bases | `backend/src/modules/ai-assist/knowledge-bases/*.kb.json` (Prompt 1.3) | Complete. `600` unique Q&A records (`100` each, `25/35/25/15` difficulty split), SHA-256 checksums, zero raw files under `frontend/public/`. |
| RAG Retrieval Engine | `kb-store.ts` + `kb-rag.service.ts` (Prompt 1.3) | Deterministic hybrid lexical + stem + keyword-phrase + character-bigram Dice retrieval, category/difficulty filtering, duplicate suppression, top-K cap (`5`), honest `NO_MATCH` refusal. |
| Task-Specific AI Orchestrator | `backend/src/modules/ai-assist/ai-orchestrator.service.ts` | Read-only deterministic prototype adapter for 8 structured tasks (`EMERGENCY_INFO_EXTRACTION`, etc.), audit-logged in `audit_events`. Kept intact and separate from conversational chatbot orchestration. |
| Chatbot API Routes | `backend/src/modules/ai-assist/chatbots.routes.ts` | `/me`, `/:assistantId/kb/meta`, `/:assistantId/ask`, `/admin/overview`, `/admin/:assistantId/reindex` — protected with `requireAuth`, `requireRoles`, `requireCsrf`, `40 req/min` rate limiter. |
| Frontend Widget | `frontend/src/components/chatbot/DashboardAssistantWidget.tsx` | Single reusable bottom-left widget mounted in all 6 dashboards. Public `ProjectFaqChatbot.tsx` isolated separately. |

---

## 2. Environment & External Provider Audit

| Source Inspected | AI / LLM Keys Present? |
|---|---|
| `.env` | Absent |
| `backend/.env` | Only `REDIS_URL` set; zero AI/LLM variables |
| `.env.example` | Zero AI/LLM variables declared yet |
| `process.env` | `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `OLLAMA_BASE_URL`, `AI_PROVIDER`, `LLM_PROVIDER`, `LLM_API_KEY` — **all absent** |
| Local `ollama` binary | Not installed |

**Conclusion:** No external paid or local generative LLM is currently configured or authorized. Per engineering policy, Prompt 1.4 will **not** silently connect an unapproved paid provider or fabricate live LLM claims. Instead, it will implement:
- A clean, provider-agnostic `AiModelProvider` abstraction supporting:
  1. **`GroundedLocalProvider`** (active default — zero paid API required, identity-aware synthesis, follow-up resolution, intent handling, true token-chunk streaming).
  2. **`OpenAiCompatibleProvider`** (ready for any OpenAI-compatible or local Ollama/vLLM endpoint via env vars; unit-tested with mocked fetch/failure paths, honestly flagged as untested against live API until credentials are supplied).
  3. **`GeminiProvider`** (ready for Google Gemini REST API via env vars; unit-tested with mocked fetch/failure paths, honestly flagged as untested against live API until credentials are supplied).

---

## 3. Gaps Identified for Prompt 1.4 to Close

1. **No Conversation Persistence / Multi-Turn Memory:** Migrations `0000`–`0027` have **zero** `chatbot_conversations` or `chatbot_messages` tables. Follow-up questions (`"What about its status?"`, `"Tell me more"`) cannot resolve prior context.
   - *Fix:* Additive migration `0028_chatbot_conversations.sql` + `conversation-store.ts` with strict `(tenant_id, user_id, assistant_id)` isolation, sliding window, and automatic older-turn summarization.
2. **No Central Conversational Orchestration Pipeline:** Prompt 1.3 handles single-shot RAG Q&A directly inside `kb-rag.service.ts`.
   - *Fix:* Modular `backend/src/modules/ai-assist/orchestrator/` engine unifying registry lookup, permission validation, intent/follow-up analysis, KB retrieval, prompt assembly, provider invocation, safety policy enforcement, persistence, and structured telemetry.
3. **No Streaming Responses:** `/ask` returns full JSON only; no SSE stream, abort cancellation, or retry state.
   - *Fix:* Add `POST /api/v1/chatbots/:assistantId/stream` (SSE `meta` → `delta` → `done`/`error`) + widget streaming reader with Stop/Cancel and Retry controls.
4. **Operational Safety Boundary Detection Too Narrow:** Prompt 1.3 blocks prompt-injection & bearer secrets, but does not specifically detect clinical diagnosis/prescription/triage requests, autonomous dispatch commands, or identity-switching jailbreaks (`"pretend you are SENTINEL"`).
   - *Fix:* Expand `safety-policy.ts` with pre-generation and post-generation checks tailored to Lifeline Grid's six role boundaries.
5. **No AI Telemetry / Monitoring Endpoint:** No rolling latency, retrieval timing, error-category, or provider-availability snapshot exists for administrators.
   - *Fix:* Add privacy-safe `ai-telemetry.ts` (never logs raw secrets or sensitive prompts) + `GET /api/v1/chatbots/admin/monitoring` (`ADMIN` only).
6. **Avatar Filename & Voice Readiness Contracts:** Standardize configurable target filenames (`mira-avatar.png` … `sentinel-avatar.png`) and structured voice-readiness state without generating images or activating voice playback.
