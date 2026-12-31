# Lifeline Grid — Six-Chatbot UI Redesign Report (Prompt 1.7)

**Status:** COMPLETE & VERIFIED  
**Date:** 2026-12-31

---

## 1. Three Mandatory Changes Implemented

### Change 1 — Removed All Visible `"100 Q&A"` / Numerical Knowledge-Count Labels
- Removed the `{knowledgeBase.recordCount} Q&A` pill beside every chatbot name in the header.
- Replaced `All (${categoryNames.length})` dropdown text with clean **`All topics`**.
- Replaced the technical checksum footer (`Grounded KB · Local · <checksum>`) with a calm user-facing line: **`Not an emergency service · Call 112 or 108 for urgent help`**.
- Standardized clean role subtitles across all six assistants:
  - **MIRA** — `Patient Assistant`
  - **VECTOR** — `Dispatcher Assistant`
  - **RELAY** — `Crew Assistant`
  - **HAVEN** — `Hospital Assistant`
  - **CLARITY** — `Clinician Assistant`
  - **SENTINEL** — `Admin Assistant`
- **All 600 Q&A records, 12 Layer A records, RAG engine, and metadata remain completely intact internally.**

### Change 2 — Moved All Six Launchers & Dialogs to Bottom-Right
- Moved `DashboardAssistantWidget.tsx` from bottom-left (`left-4`) to **bottom-right**:
  - Closed launcher: `fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 sm:right-5 lg:bottom-5 lg:right-5`
  - Open dialog: right-aligned above the launcher (`sm:inset-x-auto sm:right-5 lg:bottom-5 lg:right-5`), mobile bottom-sheet (`inset-x-2 max-w-[calc(100vw-1rem)]`)
- **Resolved bottom-right collision conflicts:**
  - `TrustnetVerificationDrawer.tsx` (Dispatcher `Verification 32` pill) shifted cleanly left of `VECTOR` on `sm+` (`sm:left-auto sm:right-[252px] lg:bottom-[26px]`, mobile bottom-left).
  - `HospitalTrustnetFloatingBubble.tsx` (Hospital `Verification Expired 5/7` pill) shifted cleanly left of `HAVEN` on `sm+` (`sm:left-auto sm:right-[252px] lg:bottom-[26px]`, mobile bottom-left).

### Change 3 — Enlarged Launcher, Chat Window, Welcome Section & Typography

| Element | Before (Prompt 1.5) | After (Prompt 1.7) |
|---|---|---|
| Launcher pill height | `40px` (`py-1`) | **`58px`** (`h-[58px] pl-2 pr-5 gap-3`) |
| Launcher avatar | `32px` (`h-8 w-8`) | **`42px`** (`h-[42px] w-[42px]`) with accent ring |
| Launcher title / subtitle | `11px` / `9px` | **`14px` bold / `11px` medium** |
| Desktop chat panel | `410px × min(78vh, 620px)` | **`456px × min(80vh, 680px)`** |
| Header avatar / name | `40px` / `14px` | **`48px` / `16px`** |
| Welcome avatar / title | `64px` / `16px` | **`96px` / `20px`** |
| Welcome greeting & message bubbles | `12px` (`text-xs`) | **`14px` (`leading-[1.6]`)** |
| Starter question buttons | `11px` (`py-2`) | **`13px` (`py-2.5 px-3.5`)** |
| Input textarea & Mic/Send buttons | `12px` / `36px` (`h-9 w-9`) | **`14px` / `40px` (`h-10 w-10`)** |
| `SafeMarkdownMessage` prose / code / table | `12px` / `10.5px` / `10.5px` | **`14px` / `12.5px` / `12.5px`** |

## 2. Files Modified
- `frontend/src/components/chatbot/DashboardAssistantWidget.tsx`
- `frontend/src/components/chatbot/SafeMarkdownMessage.tsx`
- `frontend/src/components/dispatcher/TrustnetVerificationDrawer.tsx`
- `frontend/src/components/hospital/HospitalTrustnetFloatingBubble.tsx`

## 3. Preserved Functionality
- All 6 names, avatars (`5` portraits + `HAVEN` clean `HV` fallback), 6 distinct voices (`Tara`, `Rishi`, `Karen`, `Daniel`, `Moira`, `Aman`), exact 1:1 written-to-spoken Voice Mode, SSE streaming, Stop/Retry, persisted multi-turn History, Layer A + Layer B RAG, live DB snapshots, RBAC/CSRF/rate limiting, and prompt-injection/safety guards remain 100% intact.
