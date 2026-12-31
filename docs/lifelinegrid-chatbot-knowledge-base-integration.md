# Lifeline Grid — Six Chatbot Knowledge Base Integration Report (Prompt 1.3)

**Status:** COMPLETE & VERIFIED  
**Date:** 2026-12-31  
**Scope:** Import, validation, isolated server-side storage, deterministic hybrid RAG retrieval, authenticated role-isolated APIs, reusable six-dashboard assistant widget, automated tests, and live Chrome verification.

---

## 1. Supplied Dataset Inspection & Exact Mapping

All six supplied JSON datasets and matching PDF documents (from `user_uploaded/`) were inspected, validated, cross-checked against Page 1 of each corresponding PDF, and copied privately to `backend/src/modules/ai-assist/knowledge-bases/`.

**Zero raw knowledge-base JSON files are placed under `frontend/public/` or bundled into client assets.**

| Supplied JSON | Matching PDF | Pages | Private Server File | Assistant ID | Chatbot | Dashboard | Records | Size (Bytes) | SHA-256 (first 12) | ID Range |
|---|---|---:|---|---|---|---|---:|---:|---|---|
| `Dashboard_1.json` | `Dashboard_1.pdf` | 15 | `mira.kb.json` | `AST_PATIENT` | **MIRA** | Patient (`/patient`) | 100 | 74,318 | `85bdfd472521` | `MIRA-001`–`MIRA-100` |
| `Dashboard_2.json` | `Dashboard_2.pdf` | 14 | `vector.kb.json` | `AST_DISPATCHER` | **VECTOR** | Dispatcher (`/dispatcher`) | 100 | 69,526 | `12c6851b9c5d` | `VECTOR-001`–`VECTOR-100` |
| `Dashboard_3.json` | `Dashboard_3.pdf` | 13 | `relay.kb.json` | `AST_AMBULANCE` | **RELAY** | Ambulance Crew (`/ambulance`) | 100 | 65,867 | `942877ee9fc1` | `RELAY-001`–`RELAY-100` |
| `Dashboard_4.json` | `Dashboard_4.pdf` | 14 | `haven.kb.json` | `AST_HOSPITAL` | **HAVEN** | Hospital (`/hospital`) | 100 | 66,676 | `351a05382586` | `HAVEN-001`–`HAVEN-100` |
| `Dashboard_5.json` | `Dashboard_5.pdf` | 13 | `clarity.kb.json` | `AST_CLINICIAN` | **CLARITY** | Clinician (`/clinician`) | 100 | 68,232 | `190a123e3475` | `CLARITY-001`–`CLARITY-100` |
| `Dashboard_6.json` | `Dashboard_6.pdf` | 13 | `sentinel.kb.json` | `AST_ADMIN` | **SENTINEL** | Admin (`/admin`) | 100 | 64,047 | `78ae0c2f98d0` | `SENTINEL-001`–`SENTINEL-100` |
| **Total** | **6 PDFs** | **82** | **6 isolated files** | — | **6 assistants** | **6 dashboards** | **600** | **408,666** | — | — |

### Dataset Integrity Checks
- **Total records imported:** `600` (`100` per assistant)
- **Duplicate IDs:** `0` globally and per file
- **Duplicate normalized questions:** `0` per file
- **Missing required fields:** `0` (`id`, `chatbot`, `dashboard`, `category`, `subcategory`, `difficulty`, `question`, `answer`, `relevant_feature`, `source`, `safety_note`, `keywords`)
- **Difficulty distribution (every KB):** `25` Basic · `35` Intermediate · `25` Advanced · `15` Scenario (`100` total)
- **PDF ↔ JSON verification:** Every PDF Page 1 title, dashboard label, chatbot name, personality line, and `100 questions and answers` count matches its paired JSON file. *(Note: no `pdftotext`/Python PDF parser binary was installed locally, so full body-text diffing beyond Page 1 was performed structurally via `read_file` rather than automated PDF text extraction.)*
- **Public FAQ separation:** `frontend/src/components/chatbot/ProjectFaqChatbot.tsx` and `frontend/src/data/faq.data.ts` (public landing page) remain completely separate and unmodified.

### Category Distributions
- **MIRA (13 categories):** Platform basics (7), Care Mission (6), Location (5), Using the dashboard (6), Status updates (11), Privacy (8), Limits (8), Behind the scenes (10), Current status (6), Privacy and security (5), Data reliability (5), Ecosystem (8), Situations (15)
- **VECTOR (12 categories):** Dashboard basics (8), Care Mission (6), TRUSTNET (11), Matching (11), Assignment (5), Referral (7), Coverage Guard (4), Events and audit (10), Resilience (7), Analytics (5), Governance and integration (11), Situations (15)
- **RELAY (12 categories):** Dashboard basics (9), Assignments (7), Journey stages (9), Readiness (11), Connectivity (8), Changes and history (7), Security and privacy (5), Performance (5), Data responsibility (5), Care Mission for crews (6), Update reliability (13), Situations (15)
- **HAVEN (13 categories):** Dashboard basics (9), Referral queue (7), Responding (10), Timelines and escalation (6), Handover (5), Capability (10), Connectivity and history (7), Privacy and permissions (6), Analytics and future (6), Mission context (7), Integration and records (7), Governance (5), Situations (15)
- **CLARITY (13 categories):** Role basics (9), Care Mission information (9), Timelines (6), Referral and handover (8), Provenance and freshness (9), Notifications and coordination (5), Privacy and access (6), Clinical governance (8), Audit and evaluation (8), Connectivity and limits (5), Coordination records (5), Ecosystem and evidence (7), Situations (15)
- **SENTINEL (12 categories):** Dashboard basics (9), Partner and registry records (8), Verification (10), Access control (8), Security (9), Integrations (13), Data quality and analytics (9), Privacy (5), Governance and roadmap (5), Platform operations (4), Oversight (5), Situations (15)

### Full SHA-256 Checksums
- `mira.kb.json`: `85bdfd472521163a0078caceaa36ba8e82e8507e06e35826171c6f15bb43b6f8`
- `vector.kb.json`: `12c6851b9c5d95dad899e03d3664ee537c7acc413bf198fc7b6d38c8e39c68e3`
- `relay.kb.json`: `942877ee9fc1f21f425113bb446e91b7ed72765d2e84a83d58f9adb4219b5138`
- `haven.kb.json`: `351a05382586203206417097b2e7543f6cc6b6b8c52cc7e5cce8ca4c109dedf2`
- `clarity.kb.json`: `190a123e3475d14c5ed5d029ad5c60868b4f86e2eedb468183f72c48ca20ab31`
- `sentinel.kb.json`: `78ae0c2f98d0a829a02fedeece38ce90098216f1ed0c6c985bf7b062c506ed8b`

---

## 2. Blueprint vs. Live Repository Notes (Preserved Faithfully)

Per instructions, supplied answers were **preserved verbatim without silent rewriting**. The following supplied entries accurately reflect the original project blueprint (checked 13 Nov 2026) where the current prototype repository has evolved:

| Record ID | Supplied Blueprint Statement | Actual Live Repository State |
|---|---|---|
| `MIRA-097` | States the blueprint does not specify family access. | Live repo implements `family_referral_links` and `/family-status`. |
| `VECTOR-079` | States the blueprint recommends PostgreSQL + PostGIS. | Live repo actively runs PostgreSQL 16.4 + PostGIS 3.4.3 (`28` migrations). |
| `RELAY-080` | States voice commands are not specified. | Matches current app: voice icon is intentionally disabled pending Prompt 1.6. |
| `CLARITY-001` | States the blueprint does not define a Clinician Dashboard page. | Live repo implements `/clinician` Intelligence Workspace. |
| `SENTINEL-015` | States the blueprint does not specify an organization management screen. | Live repo implements Admin Organization & TrustNet verification lifecycle views. |
| `SENTINEL-077` | Recommends a Python FastAPI modular monolith. | Live repo uses a Node.js / Express 5 + TypeScript modular monolith. |

---

## 3. Architecture & Storage Rationale

```
Authenticated Dashboard (1 of 6)
  │  GET /api/v1/chatbots/me
  │  POST /api/v1/chatbots/:assistantId/ask  (+ X-CSRF-Token)
  ▼
chatbotsRouter  (requireAuth · requireRoles · requireCsrf · rate limit 40/min)
  │
  ├── Assistant Registry (Prompt 1.2) — toPublicAssistantProfile() strips systemPromptBlueprint
  │
  └── Isolated KB Store & Hybrid RAG Engine (backend/src/modules/ai-assist/knowledge-bases/)
        ├── kb.schema.ts       (Zod schema preserving all 12 source fields)
        ├── kb-store.ts        (6 strictly partitioned caches + SHA-256 checksum + reindex)
        └── kb-rag.service.ts  (lexical + stem + keyword phrase + bigram Dice scoring)
              │
              ├── MIRA     → mira.kb.json     (KB_PATIENT_DASHBOARD)
              ├── VECTOR   → vector.kb.json   (KB_DISPATCHER_DASHBOARD)
              ├── RELAY    → relay.kb.json    (KB_AMBULANCE_DASHBOARD)
              ├── HAVEN    → haven.kb.json    (KB_HOSPITAL_DASHBOARD)
              ├── CLARITY  → clarity.kb.json  (KB_CLINICIAN_DASHBOARD)
              └── SENTINEL → sentinel.kb.json (KB_ADMIN_DASHBOARD)
```

### Why Private Server-Side JSON + Deterministic Hybrid RAG?
1. **No paid/external LLM configured:** `pgvector` is not installed in the PostgreSQL container (confirmed in Prompt 1.1). Deterministic hybrid retrieval (exact match + substring phrase + token/stem overlap across question/keywords/body + explicit keyword phrase bonus + character-bigram Dice similarity) delivers grounded, repeatable, sub-millisecond answers with zero hallucination and zero external API keys.
2. **Strict schema & database preservation:** Keeps database migrations cleanly at `28` with zero risk to existing `473` Care Mission records. Works identically on PostgreSQL 16 and in-memory PGlite test runs.
3. **Production-build safe pathing:** `kb-store.ts` checks `CHATBOT_KB_DIR`, then the local directory, then falls back cleanly to `../../../../src/modules/ai-assist/knowledge-bases` when running compiled `dist/server.js`.
4. **Prompt 1.4 ready:** `registerOptionalLlmSynthesisHook()` provides a clean seam to plug in an approved external LLM synthesis provider later without altering isolation, APIs, or UI components.

---

## 4. API Endpoints & Security Isolation

Mounted at `/api/v1/chatbots` in `backend/src/routes/v1.ts`:

| Method & Path | Auth / Guards | Behaviour |
|---|---|---|
| `GET /api/v1/chatbots/me` | `requireAuth`, role rate-limit (`40/min`) | Returns caller's authorized `PublicAssistantProfile` (no `systemPromptBlueprint`) + KB metadata (`version`, `recordCount`, `categories`, `difficultyCounts`, `checksumShort`). |
| `GET /api/v1/chatbots/:assistantId/kb/meta` | `requireAuth`, owner role OR `ADMIN` | Returns metadata only (never dumps raw Q&A records). Rejects cross-dashboard callers with `403`. |
| `POST /api/v1/chatbots/:assistantId/ask` | `requireAuth`, `requireCsrf`, exact role match, Zod | Runs strictly isolated RAG query inside ONE KB. Blocks prompt-injection & secret/JWT patterns (`400`). Refuses unrelated queries honestly (`grounded: false`, `uncertainty: 'NO_MATCH'`, `citations: []`). |
| `GET /api/v1/chatbots/admin/overview` | `requireAuth`, `ADMIN` only | Summary of all 6 KB versions, counts (`600`), category counts, and checksums. |
| `POST /api/v1/chatbots/admin/:assistantId/reindex` | `requireAuth`, `ADMIN` only, `requireCsrf` | Re-loads, Zod-validates, checks duplicates/isolation, and refreshes SHA-256 checksum & index in memory. |

---

## 5. Frontend Widget Integration

A **single reusable component** (`frontend/src/components/chatbot/DashboardAssistantWidget.tsx`) backed by `frontend/src/services/chatbots.service.ts` is mounted in all six authenticated dashboard pages:
- `PatientDashboardPage.tsx` (`MIRA`, teal `#00a99d`, circle `MR`)
- `DispatcherDashboardPage.tsx` (`VECTOR`, cyan `#27e8f2`, rounded-square `VC`)
- `AmbulanceDashboardPage.tsx` (`RELAY`, sky `#38bdf8`, rounded-square `RL`)
- `HospitalDashboardPage.tsx` (`HAVEN`, emerald `#10b981`, circle `HV`)
- `ClinicianDashboardPage.tsx` (`CLARITY`, indigo `#6366f1`, circle `CL`)
- `AdminDashboardPage.tsx` (`SENTINEL`, amber `#f59e0b`, rounded-square `SN`)

Key UX & safety behaviours:
- Loads identity/metadata strictly from `/api/v1/chatbots/me` (never hardcodes Q&A data or mixes roles).
- Positioned **bottom-left** (`left-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-4 lg:left-4`) so it never collides with right-side floating `Verification` pills (`HospitalTrustnetFloatingBubble`, `TrustnetVerificationDrawer`) or center `ClinicianMissionStatusBubble`.
- Includes language toggle (`EN` / `HI` / `PA`) with honest English-indexed KB notice when non-English is selected.
- Includes optional category filter, starter question chips, expandable citation pills (`id · source · feature · safetyNote · matchScore`), confidence badges, safety notes, honest refusal state, Reset button, `Escape` close, and `motion-reduce:transition-none`.
- **Voice button intentionally disabled** (`MicOff`, awaiting Prompt 1.6).
- **Avatar uses initials placeholder** (awaiting owner-supplied screenshots in Prompt 1.5).

---

## 6. How to Update & Re-Index a Knowledge Base

1. Edit the corresponding private JSON file under `backend/src/modules/ai-assist/knowledge-bases/<bot>.kb.json` (preserving all 12 required fields, exact `chatbot`/`dashboard` labels, and ID prefix).
2. Optionally bump `datasetVersion` in `KB_FILE_SPECS` inside `kb-store.ts`.
3. Trigger validation and hot reload as `ADMIN`:
   - `POST /api/v1/chatbots/admin/<ASSISTANT_ID>/reindex` (with session cookie + `X-CSRF-Token`).
   - Invalid JSON, wrong chatbot/dashboard values, missing fields, duplicate IDs, or duplicate normalized questions fail loudly during validation without corrupting the active cached index.
4. Re-run `backend/tests/prompt13-chatbot-rag.test.ts` to verify counts and isolation.

---

## 7. Verification Results (Executed Live in This Session)

| Check | Command / Tool | Result |
|---|---|---|
| Prompt 1.3 KB/RAG/Isolation suite | `DATABASE_ENGINE=pglite npm --workspace=backend exec -- vitest run tests/prompt13-chatbot-rag.test.ts` | **7 / 7 passed** (`2816ms`) |
| Prompt 1.2 Identity & AI Architecture suites | `tests/prompt12-chatbot-identities.test.ts`, `tests/prompt12-ai-architecture.test.ts` | **8 / 8 passed** (`15/15` combined backend AI suite total) |
| Full Frontend Vitest suite | `./node_modules/.bin/vitest run tests/frontend/` | **24 / 24 files · 128 / 128 passed** (`1.15s`) |
| Workspace TypeScript typecheck | `npm run typecheck` | **Passed (exit 0)** (after adding `if (!updated)` guard in `chatbots.routes.ts`) |
| Full Production Build | `npm run build` | **Passed (exit 0)** (backend `tsc` + frontend Vite `4.21s`) |
| Whitespace / patch hygiene | `git diff --check` | **Passed (exit 0)** |
| Live 6-Dashboard Chrome Verification | Playwright headless Google Chrome (`verify_chatbots_live.mjs`) against `http://127.0.0.1:5173` | **6 / 6 passed** (`overflowX: false`, `dialogVisible: true`, `hasCitationText: true`, `hasVoiceDisabled: true`, `pageErrors: []`, `failedChatbotReqs: []`) |
| Live Visual Screenshot Inspection | Chrome `1440×900` captures (`MIRA`, `VECTOR`, `SENTINEL`) | Clean dark glass aesthetic, clear accent differentiation, zero collision with right-side `Verification 32` bubble or patient `CM-2026-SYN-CEDA7B` status card |

---

## 8. Remaining Limitations (Planned Future Prompts)

- **No external generative LLM connected** (`externalModelConfigured: false`) — synthesis uses deterministic grounded retrieval + identity framing until Prompt 1.4.
- **No owner-supplied avatar face images yet** (`assetPath: null`) — initials placeholders remain until Prompt 1.5.
- **No voice input/output playback** (`voiceConfig.enabled: false`) — disabled icon placeholder remains until Prompt 1.6.
- **Non-English Q&A bodies:** Welcome messages support EN/HI/PA drafts, while the 600 KB Q&A records are currently indexed in English (`en-IN`) with an explicit UI notice.
- **PDF body-text diffing:** Verified Page 1 metadata across all 6 PDFs via `read_file`; full automated page-by-page PDF body diffing was not run because no CLI PDF text extractor (`pdftotext`/`pypdf`) is installed in the local environment.

---

## 9. Files Created & Modified in Prompt 1.3

### Created
- `backend/src/modules/ai-assist/knowledge-bases/mira.kb.json`
- `backend/src/modules/ai-assist/knowledge-bases/vector.kb.json`
- `backend/src/modules/ai-assist/knowledge-bases/relay.kb.json`
- `backend/src/modules/ai-assist/knowledge-bases/haven.kb.json`
- `backend/src/modules/ai-assist/knowledge-bases/clarity.kb.json`
- `backend/src/modules/ai-assist/knowledge-bases/sentinel.kb.json`
- `backend/src/modules/ai-assist/knowledge-bases/kb.schema.ts`
- `backend/src/modules/ai-assist/knowledge-bases/kb-store.ts`
- `backend/src/modules/ai-assist/knowledge-bases/kb-rag.service.ts`
- `backend/src/modules/ai-assist/knowledge-bases/index.ts`
- `backend/src/modules/ai-assist/chatbots.routes.ts`
- `backend/tests/prompt13-chatbot-rag.test.ts`
- `frontend/src/services/chatbots.service.ts`
- `frontend/src/components/chatbot/DashboardAssistantWidget.tsx`
- `docs/lifelinegrid-chatbot-knowledge-base-integration.md`

### Modified
- `backend/src/routes/v1.ts` *(mounted `/chatbots` router)*
- `frontend/src/pages/PatientDashboardPage.tsx` *(mounted `<DashboardAssistantWidget />`)*
- `frontend/src/pages/DispatcherDashboardPage.tsx` *(mounted `<DashboardAssistantWidget />`)*
- `frontend/src/pages/AmbulanceDashboardPage.tsx` *(mounted `<DashboardAssistantWidget />`)*
- `frontend/src/pages/HospitalDashboardPage.tsx` *(mounted `<DashboardAssistantWidget />`)*
- `frontend/src/pages/ClinicianDashboardPage.tsx` *(mounted `<DashboardAssistantWidget />`)*
- `frontend/src/pages/AdminDashboardPage.tsx` *(mounted `<DashboardAssistantWidget />`)*

### Untouched (Protected)
- `frontend/src/components/landing/FutureScopeSection.tsx`
- `frontend/src/components/chatbot/ProjectFaqChatbot.tsx`
- `frontend/src/data/faq.data.ts`
- `frontend/src/components/auth/DemoAccountExplorer.orbit.backup.tsx`
- Existing PostgreSQL migrations (`28` applied) and Care Mission records
