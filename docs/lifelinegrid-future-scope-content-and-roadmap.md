# Lifeline Grid — Future Scope Content & Roadmap Strategy

**Date:** 2026-12-31  
**Source of Truth:** Live repository (`package.json`, `database/migrations/`, `shared-project.kb.json`), `docs/lifelinegrid-ai-website-functionality-audit.md`, and `docs/project/implementation-status.md`.

---

## 1. Existing Section Audit

The previous `frontend/src/components/public/FutureScopeSection.tsx` rendered an alternating timeline containing only bare 2-word pill labels with no status classifications, descriptions, dependencies, approvals, or limitations.

### Critical Contradictions & Gaps Identified
1. **Outdated chatbot claim corrected:** The bottom card previously stated *"Six role-aware documentation assistants are recorded for a future phase and are not yet built."* In reality, **all six assistants (`MIRA`, `VECTOR`, `RELAY`, `HAVEN`, `CLARITY`, `SENTINEL`) are implemented today** in the synthetic prototype (local grounded RAG, `600` role-isolated Q&As + `12` shared facts, `5/6` portraits, `6` distinct Web Speech voices), with `haven-avatar.png`, physical mic/speaker checks, and optional cloud LLM/TTS synthesis remaining future enhancements.
2. **Missing status taxonomy:** None of the 12 previous bullets used explicit implementation labels distinguishing live prototype functionality from partner-dependent or external-integration work.
3. **Missing core roadmap areas:** Connectivity-resilient offline recovery, multilingual/accessibility review, authorised external healthcare adapters, and governance/audit export enhancements were omitted.
4. **Missing footer navigation link:** Added `Future Scope` → `/#future-scope` in `PublicFooter.tsx` while preserving the 6-item top header navigation cleanly.

---

## 2. Final Roadmap Structure (14 Grounded Capabilities)

| Phase | Horizon | Capabilities | Status Breakdown |
|---|---|---|---|
| **Present · Synthetic Pilot** | `PRESENT` | Traceable Care Mission Core & Six Workspaces; 5-State Resource Verification & Reserve Warnings; Six Role-Aware RAG Assistants | `2` Currently Implemented, `1` In Progress |
| **Phase A · Operational Resilience** | `NEAR_TERM` | Live Routing/Traffic/GPS Adapters; Offline Queue Hardening & Conflict Recovery; Native Language Review & Enhanced Accessibility | `1` External Integration, `1` Proposed, `1` In Progress |
| **Phase B · Partner & Hospital Network** | `MEDIUM_TERM` | Multi-Operator Ambulance Network Onboarding; Inter-Hospital Referral Exchange & Bed Ledger; Standards-Based Healthcare & Registry Adapters; Rural Reachability & Regional Coverage Guard | `2` Partner Approval, `1` External Integration, `1` Proposed |
| **Phase C · Analytics, Governance & Scale** | `LONG_TERM` | Cross-Organisation Operational & Freshness Analytics; Structured Governance Exports & Evidence SLA Reviews; Optional Generative Synthesis & Safety Evaluation; Surge Rehearsals & Care-Cost Ranges | `2` Proposed, `2` Future Possibility |

Every item in `frontend/src/data/future-scope.data.ts` explicitly documents:
- **Purpose & Summary** (what is proposed and why)
- **Problem It Addresses**
- **How It Works / Could Work**
- **Expected Operational Benefit**
- **Dependencies**
- **Required Approvals**
- **Current Status & Limitations**

---

## 3. Technical Implementation

- **Data layer:** `frontend/src/data/future-scope.data.ts` (strongly typed single source of truth; easy to update without editing JSX).
- **Card component:** `frontend/src/components/public/FutureScopeCard.tsx` (reusable accessible expandable card with AA+ icon + colour + text status pills).
- **Section component:** `frontend/src/components/public/FutureScopeSection.tsx` (dynamic status summary/filter chips, stage filter tabs, vertical gradient phase-timeline spine, `items-start` responsive grid, featured `md:col-span-2` span on 3-card phases to prevent orphan slots, explicit human-authority guardrail strip with working links to `/#technology` and `/trust`).
- **Navigation link:** Added `Future Scope` (`/ #future-scope`) inside `PublicFooter.tsx` → `Platform` column.

---

## 4. Truthful Boundaries Preserved (Confirmed in Prompt 2.2)

- Zero claims of live ABDM, e-RaktKosh, OSRM, live traffic, HMIS/EHR, SMS, or external cloud LLM integrations.
- Zero fabricated partnerships, metrics, performance guarantees, certifications, or delivery dates (`Q1–Q4`).
- Zero autonomous clinical diagnosis or autonomous ambulance-dispatch authority claims.
- Clear ERSS `112 / 108` reminder preserved in the closing guardrail banner.
- Body contrast uplifted (`#bdd3e0` on `#071d30`), heading balanced (`text-balance`), filter live region (`aria-live="polite"`), and touch targets raised (`min-h-[36px]`–`40px`).
- **Status:** **`READY WITH LIMITATIONS`** (see `docs/lifelinegrid-future-scope-final-review.md`).
