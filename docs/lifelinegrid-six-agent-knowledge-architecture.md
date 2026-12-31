# Lifeline Grid — Six-Agent Two-Layer Knowledge Architecture (Post-Prompt 1.6)

**Date:** 2026-12-31

---

## 1. Two-Layer Knowledge Model (Original 6 Datasets Preserved Untouched)

```
Incoming Authenticated Request (requireAuth + requireCsrf + role match)
  │
  ├── 1. Safety & Operational Boundary Check (safety-policy.ts)
  ├── 2. Intent Check:
  │        ├── LIVE_DATA_QUERY   ──► Role- & Tenant-Scoped Read-Only SQL (live-context.service.ts)
  │        ├── GREETING          ──► Welcome Message in Assistant Voice
  │        └── STATIC / JUDGE    ──► Two-Layer Retrieval (kb-rag.service.ts):
  │                                    • Layer A: shared-project.kb.json (12 verified live-stack/judge records)
  │                                    • Layer B: EXACTLY ONE isolated 100-Q&A dataset (*.kb.json)
  └── 3. Post-Generation Sanitizer + Persist (0028_chatbot_conversations.sql) + Telemetry
```

## 2. Knowledge Layer Separation

| Layer | File(s) | Scope | Visibility | Original Records Modified? |
|---|---|---|---|---|
| **Layer A (Shared Verified)** | `shared-project.kb.json` (`12` records: `SHARED-001`–`SHARED-012`) | Live stack, ABDM/e-RaktKosh/OSRM honesty, ERSS 112 positioning, TRUSTNET, Eligibility vs Ranking, Referral Handshake, Coverage Guard, DB schema entities, RAG design, Roadmap | Shared across all 6 roles (zero PII/secrets) | Additive new file |
| **Layer B (Role-Isolated)** | `mira.kb.json`, `vector.kb.json`, `relay.kb.json`, `haven.kb.json`, `clarity.kb.json`, `sentinel.kb.json` (`600` records total) | Role-specific workflows, dashboard navigation, domain terminology, scenarios | Strictly ONE dataset per matching role (`403` cross-role) | **No — 100% preserved untouched** |
| **Live DB Grounding** | `live-context.service.ts` | Caller's own mission (`PATIENT`), tenant aggregates (`DISPATCHER`/`AMBULANCE`/`CLINICIAN`/`ADMIN`), org-scoped referrals & bed ledger (`HOSPITAL`) | Read-only SQL scoped by `tenant_id`, `user_id`, `organization_id` | Read-only only |

## 3. Retrieval Priority & Conflict Avoidance

- Role-specific Layer B answers remain preferred by default (`-0.02` tie-break offset on Layer A for generic queries).
- When a user asks explicit **live-implementation / hackathon-judge questions** (`abdm`, `eraktkosh`, `tech stack`, `react`, `express`, `postgres`, `postgis`, `redis`, `fastapi`, `booking app`, `fine-tuning`, `roadmap`, `database schema`), Layer A receives `+0.35` priority so the assistant gives the **accurate live-repository answer** (e.g., Express 5 + PG 16) rather than an outdated blueprint note.
- Cross-Layer-B leakage is **architecturally impossible** — only the single authorized role KB and Layer A are passed into the scoring pool.
