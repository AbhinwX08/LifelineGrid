# Lifeline Grid — Six AI Avatars, Six Unique Voice Identities & Voice Mode Implementation Report (Prompt 1.5)

**Status:** COMPLETE & VERIFIED (5 of 6 Avatars Integrated; `HAVEN` Portrait Pending Upload)  
**Date:** 2026-12-31  
**Pre-Implementation Audit:** `docs/lifelinegrid-avatar-voice-audit.md`

---

## 1. Avatar Image Mapping & Asset Storage

Only **5** avatar portraits were supplied in the upload. Each was visually inspected, center-cropped to a sharp **`512×512` PNG** (reducing total payload by ~68% with zero stretching or face distortion), and stored under `frontend/public/assets/chatbot-avatars/`:

| Assistant | Dashboard | Supplied File | Installed Asset Path | Size | Status |
|---|---|---|---|---:|---|
| **MIRA** | Patient (`/patient`) | `media_1798697732591_cfcdfb1d.jpg` | `/assets/chatbot-avatars/mira-avatar.png` | 368 KB | **Integrated** |
| **VECTOR** | Dispatcher (`/dispatcher`) | `media_1798697732477_4e1edcad.jpg` | `/assets/chatbot-avatars/vector-avatar.png` | 319 KB | **Integrated** |
| **RELAY** | Ambulance Crew (`/ambulance`) | `media_1798697732423_ff1e4734.jpg` | `/assets/chatbot-avatars/relay-avatar.png` | 326 KB | **Integrated** |
| **HAVEN** | Hospital (`/hospital`) | *(Not supplied)* | `/assets/chatbot-avatars/haven-avatar.png` | — | **MISSING** — clean `HV` fallback retained; NOT substituted |
| **CLARITY** | Clinician (`/clinician`) | `media_1798697732521_b49ac113.jpg` | `/assets/chatbot-avatars/clarity-avatar.png` | 319 KB | **Integrated** |
| **SENTINEL** | Admin (`/admin`) | `media_1798697732656_4bd4c373.jpg` | `/assets/chatbot-avatars/sentinel-avatar.png` | 319 KB | **Integrated** |

> **Missing Asset Action Needed:** Please upload the portrait for **HAVEN** (Hospital — mature, reassuring masculine portrait) whenever ready; save it as `frontend/public/assets/chatbot-avatars/haven-avatar.png` and set `avatarPath` in `assistant-registry.ts` and `chatbot-identities.config.ts`. No other assistant's face was substituted.

---

## 2. Six Distinct Voice Identities (3 Female + 3 Male — Collision-Free)

Configured via zero-cost browser **Web Speech API (`window.speechSynthesis`)** with a **collision-free allocator** (`resolveDistinctAssistantVoices()` in `frontend/src/utils/chatbot-voice-engine.ts`). **No pitch-shifting hacks** (`pitch = 1.0` natural on all six); differentiation comes from genuinely distinct voice identities!

| Assistant | Gender | Slot ID | Ordered Preferred Voices | Natural macOS Voice (Host) | Rate | Speaking Style |
|---|---|---|---|---|---:|---|
| **MIRA** | Female | `VOICE_F1_MIRA` | `Tara`, `Microsoft Neerja`, `Google UK English Female`, `Moira`, `Samantha` | **Tara** (`en_IN`) | `0.94` | Warm, gentle, calm conversational delivery |
| **VECTOR** | Male | `VOICE_M1_VECTOR` | `Rishi`, `Microsoft Prabhat`, `Google UK English Male`, `Daniel`, `Fred` | **Rishi** (`en_IN`) | `1.00` | Structured, analytical, clear enunciation |
| **RELAY** | Female | `VOICE_F2_RELAY` | `Karen`, `Microsoft Aria`, `Google US English`, `Tessa`, `Samantha` | **Karen** (`en_AU`) | `1.06` | Alert, brisk, concise and practical |
| **HAVEN** | Male | `VOICE_M2_HAVEN` | `Daniel`, `Microsoft George`, `Microsoft Guy`, `Google UK English Male`, `Aman` | **Daniel** (`en_GB`) | `0.96` | Measured, calm, polished professional delivery |
| **CLARITY** | Female | `VOICE_F3_CLARITY` | `Moira`, `Tessa`, `Microsoft Libby`, `Microsoft Jenny`, `Samantha` | **Moira** (`en_IE`) | `0.95` | Articulate, deliberate, measured clinical clarity |
| **SENTINEL** | Male | `VOICE_M3_SENTINEL` | `Aman`, `Microsoft Ryan`, `Microsoft David`, `Ralph`, `Daniel` | **Aman** (`en_IN`) | `0.92` | Deep, mature, deliberate and authoritative |

*Note: Gender alignment for `RELAY` (now Feminine) and `HAVEN` (now Masculine) was updated to match the supplied EMS portrait and Prompt 1.5 specification.*

---

## 3. Exact-Match Written-to-Spoken Synchronisation

**Rule enforced in code:** The assistant generates **one final validated answer** via Prompt 1.4's Central AI Orchestrator (`POST /api/v1/chatbots/:assistantId/stream`). Only on the SSE `done` event — once the exact displayed answer is finalized — does Voice Mode pass that **exact text** to `speakAssistantMessage()`:
- `markdownToNaturalSpeech()` cleanly strips visual Markdown syntax (`**`, `` ` ``, `#`, table dividers) and converts table rows into `Header: Value` sentences while **strictly preserving every fact, ID, number, date, list item, qualification, and safety warning**.
- **Zero paraphrasing, zero summarizing, zero second LLM calls for voice.**
- Stale speech is cancelled immediately on new message, Voice Mode toggle off, Reset, or Close.
- Playback controls: **Text / Voice Mode toggle**, per-message **Listen / Pause / Resume**, global **Stop**, and **Volume slider**.
- Audio states tracked: `idle`, `listening`, `processing`, `generating_audio`, `speaking`, `paused`, `completed`, `cancelled`, `failed`.

---

## 4. Speech-to-Text Input & Safety

- Uses browser `SpeechRecognition` / `webkitSpeechRecognition` (`getBrowserSpeechRecognitionCtor()`).
- **Never activates microphone without user click.**
- Populates the **editable textarea** so users review/edit transcriptions before sending.
- Handles permission denial (`not-allowed`) and unsupported browsers gracefully with clear inline notice and uninterrupted typed input.
- Stops recording automatically on submit, Close, Reset, or exiting Voice Mode.
- **Voice Mode enforces identical Prompt 1.4 safety boundaries** — unsafe responses are never spoken aloud.

---

## 5. Multilingual Honesty

- Language selector (`EN` / `HI` / `PA`) sets `utterance.lang` and `recognition.lang`.
- When a browser lacks a native Hindi (`hi-*`) or Punjabi (`pa-*`) voice, `resolveDistinctAssistantVoices()` **honestly refuses** to read non-English text with an unsuitable English voice and displays a clear inline notice while keeping the text response visible.

---

## 6. Visual Identities, Welcome Screens & Accessibility

- Central frontend visual identity config: `frontend/src/config/chatbot-identities.config.ts` (navy/cyan/teal/silver-blue coherent family with 6 unique accents, gradients, taglines, thinking labels).
- `AssistantAvatar.tsx`: crisp circular portrait (`object-cover object-top`), accessible alt text (`"Portrait of MIRA, the LIFELINE GRID patient assistant."`), graceful initials fallback (never substitutes another bot's face).
- `SafeMarkdownMessage.tsx`: pure React Markdown renderer supporting headings, bold, inline code, bulleted/numbered lists, and compact tables — **zero `dangerouslySetInnerHTML`**.
- Personalised welcome screen: `64px` avatar, name, tagline, Prompt 1.5 exact greeting, and 4 grounded starter cards per dashboard.
- Thinking indicator: assistant-specific copy (`"MIRA is preparing a clear response…"`, `"VECTOR is analysing your question…"`) with 3 subtle dots that disappear immediately on completion/error/cancel.
- Responsive mobile layout (`inset-x-2 max-w-[calc(100vw-1rem)]` on `< sm`, floating `sm:w-[410px]` on desktop/tablet), `Enter` to send / `Shift+Enter` for newline, **Minimise** + **Close**, `aria-live="polite"`, keyboard focus rings, and `motion-reduce:transition-none`.

---

## 7. Verification Results (Executed Live)

| Check | Result |
|---|---|
| `backend/tests/prompt12-chatbot-identities.test.ts` | **5 / 5 passed** (3F+3M, 6 unique primary voices, 5 attached avatars + HAVEN pending) |
| `backend/tests/prompt13-chatbot-rag.test.ts` | **7 / 7 passed** |
| `backend/tests/prompt14-ai-orchestrator.test.ts` | **8 / 8 passed** |
| `backend/tests/prompt12-ai-architecture.test.ts` | **3 / 3 passed** |
| **Total Backend AI Tests (`PGlite`)** | **4 / 4 files · 23 / 23 passed** |
| `tests/frontend/prompt15-avatar-voice.test.ts` | **4 / 4 passed** (5 PNGs exist, 6 distinct voices, HI/PA refusal, exact-match speech preservation) |
| **Full Frontend Vitest Suite** | **25 / 25 files · 132 / 132 passed** |
| `npm run typecheck` | **Passed (exit 0)** |
| `npm run build` | **Passed (exit 0)** |
| `git diff --check` | **Passed (exit 0)** |
| **Live 6-Dashboard Google Chrome Verification** (`verify_p15_live.mjs`) | **6 / 6 passed** (`MIRA`/`VECTOR`/`RELAY`/`CLARITY`/`SENTINEL`: `2/2` avatars loaded; `HAVEN`: clean `HV` fallback; `voiceModeToggledOn: true`, `welcomeVisible: true`, `hasSources: true`, `hasListenBtn: true`, `overflowX: false`, `mobileOverflowX: false`, `pageErrors: []`) |
| **Visual Screenshot Audit** (`7` captures) | Inspected `MIRA`, `RELAY`, `HAVEN` welcomes + `VECTOR`, `CLARITY`, `SENTINEL` chats + `MIRA` `390×844` mobile; zero overlap with right-side `Verification` bubbles or center `Mission Status` pill |

---

## 8. Known Limitations

- **`haven-avatar.png` missing** from the 5 uploaded portraits (clean `HV` fallback active until uploaded).
- **Zero paid cloud TTS providers configured** (e.g., ElevenLabs / Azure / Google Cloud TTS); browser Web Speech API provides 6 genuinely distinct voices locally at zero cost, though exact available voice names depend on the visitor's OS/browser.
- **Native HI/PA voice packs** may be absent on some devices; the engine falls back honestly to text when absent.
- **No paid external LLM keys** configured yet (Prompt 1.4 `grounded_local` engine remains live).

---

## 9. Files Created & Modified in Prompt 1.5

### Created
- `frontend/public/assets/chatbot-avatars/mira-avatar.png` (`512×512`)
- `frontend/public/assets/chatbot-avatars/vector-avatar.png` (`512×512`)
- `frontend/public/assets/chatbot-avatars/relay-avatar.png` (`512×512`)
- `frontend/public/assets/chatbot-avatars/clarity-avatar.png` (`512×512`)
- `frontend/public/assets/chatbot-avatars/sentinel-avatar.png` (`512×512`)
- `frontend/src/config/chatbot-identities.config.ts`
- `frontend/src/utils/chatbot-voice-engine.ts`
- `frontend/src/components/chatbot/AssistantAvatar.tsx`
- `frontend/src/components/chatbot/SafeMarkdownMessage.tsx`
- `tests/frontend/prompt15-avatar-voice.test.ts`
- `docs/lifelinegrid-avatar-voice-audit.md`
- `docs/lifelinegrid-chatbot-avatar-ui-audit.md`
- `docs/lifelinegrid-six-chatbot-avatar-voice-implementation.md`
- `docs/lifelinegrid-chatbot-avatar-ui-integration.md`

### Modified
- `backend/src/modules/ai-assist/identities/identity.types.ts`
- `backend/src/modules/ai-assist/identities/assistant-registry.ts`
- `backend/src/modules/ai-assist/orchestrator/central-orchestrator.service.ts`
- `frontend/src/services/chatbots.service.ts`
- `frontend/src/components/chatbot/DashboardAssistantWidget.tsx`
- `backend/tests/prompt12-chatbot-identities.test.ts`
- `backend/tests/prompt13-chatbot-rag.test.ts`
- `backend/tests/prompt14-ai-orchestrator.test.ts`
