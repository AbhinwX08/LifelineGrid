# Lifeline Grid — Chatbot Avatar & Voice Pre-Implementation Audit (Prompt 1.5)

**Date:** 2026-12-31  
**Scope:** Audit of existing six-dashboard chatbot UI, uploaded avatar assets, existing browser speech utilities, and voice-provider posture.

---

## 1. Uploaded Avatar Inspection (5 of 6 Supplied)

Only **5** avatar images were attached in the current message. Each portrait was visually inspected and matched to its exact assistant role:

| Uploaded File | Resolution | Visual Traits | Assigned Assistant | Target Asset Path | Status |
|---|---|---|---|---|---|
| `media_1798697732591_cfcdfb1d.jpg` | `1846×1504` | Warm smiling woman, wavy chestnut hair, teal-blue knit cardigan | **MIRA** (Patient) | `/assets/chatbot-avatars/mira-avatar.png` | Integrated (`512×512` PNG) |
| `media_1798697732477_4e1edcad.jpg` | `1840×1692` | Analytical man, glasses, dark zip jacket, faint network-grid backdrop | **VECTOR** (Dispatcher) | `/assets/chatbot-avatars/vector-avatar.png` | Integrated (`512×512` PNG) |
| `media_1798697732423_ff1e4734.jpg` | `1848×1638` | Alert woman, curly hair bun, teal-trimmed EMS uniform collar | **RELAY** (Ambulance Crew) | `/assets/chatbot-avatars/relay-avatar.png` | Integrated (`512×512` PNG) |
| *(Not uploaded)* | — | — | **HAVEN** (Hospital) | `/assets/chatbot-avatars/haven-avatar.png` | **MISSING** — clean `HV` fallback retained; NOT substituted |
| `media_1798697732521_b49ac113.jpg` | `1848×1664` | Thoughtful woman, dark bob, round glasses, tailored dark blazer | **CLARITY** (Clinician) | `/assets/chatbot-avatars/clarity-avatar.png` | Integrated (`512×512` PNG) |
| `media_1798697732656_4bd4c373.jpg` | `2000×2000` | Mature silver-streaked bearded man, structured dark high-collar jacket | **SENTINEL** (Admin) | `/assets/chatbot-avatars/sentinel-avatar.png` | Integrated (`512×512` PNG) |

---

## 2. Existing UI & Voice Findings

- **Single reusable widget:** `frontend/src/components/chatbot/DashboardAssistantWidget.tsx` is already mounted across all 6 dashboards (`/patient`, `/dispatcher`, `/ambulance`, `/hospital`, `/clinician`, `/admin`) on bottom-left (zero collision with right-side `Verification` bubbles or center clinician bubble).
- **Existing backend engine:** Prompt 1.4 Central AI Orchestrator (`POST /api/v1/chatbots/:assistantId/stream` SSE + `0028_chatbot_conversations.sql`) is live and verified.
- **Existing voice helpers:** `frontend/src/utils/voice-accessibility.ts` provides basic Web Speech API `SpeechRecognition` and `speechSynthesis` helpers (`SpeakStatusButton.tsx`, `VoiceDraftInput.tsx`). **Gap:** no per-assistant distinct voice registry, no pause/resume/replay/cancel state machine, no Markdown-to-speech normalizer preserving exact facts.
- **Voice-gender alignment update:** Prompt 1.5 updates `RELAY` to **Feminine** (matching the supplied EMS woman avatar) and `HAVEN` to **Masculine** (preserving exact 3F + 3M balance: `MIRA`/`RELAY`/`CLARITY` = Female; `VECTOR`/`HAVEN`/`SENTINEL` = Male).
- **Paid TTS providers:** Zero external TTS credentials (ElevenLabs, Azure Speech, OpenAI TTS) are configured in `.env`. Web Speech API (`window.speechSynthesis`) offers **6 genuinely distinct installed English voices** on this host (`Tara`, `Rishi`, `Karen`, `Daniel`, `Moira`, `Aman`) at zero cost.
