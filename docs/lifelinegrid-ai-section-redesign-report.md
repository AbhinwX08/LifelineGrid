# Lifeline Grid — AI Section Redesign Report

**Date:** 2026-12-31  
**Scope:** Complete visual redesign of the authenticated six-dashboard AI assistant interface (`DashboardAssistantWidget`) modeled directly on the supplied reference image.

---

## 1. Files Created & Modified

| File | Change Type | Purpose |
|---|---|---|
| `frontend/src/components/chatbot/chatbot-widget.css` | **Created** | Scoped `.lg-chat-*` luminous obsidian-cyan glass system, double-rim hairline border, scrollbars, float/open animations, and `prefers-reduced-motion` guards |
| `frontend/src/components/chatbot/ChatbotHeroStage.tsx` | **Created** | Full-bleed welcome stage: layered SVG aurora waves, glowing circular halo, orbit ring, motif icon, floating `Online` badge, speech bubble greeting, interactive `Voice On/Off` dropdown pill with volume slider, portrait/HV emblem, uppercase name & tagline |
| `frontend/src/components/chatbot/ChatbotSuggestedGrid.tsx` | **Created** | `SUGGESTED FOR YOU` header with functional `See all →` / `Show less` toggle and 2×2 pill cards with dynamic circular glowing icon badges |
| `frontend/src/config/chatbot-identities.config.ts` | **Modified** | Added presentation tokens (`displayName`, `greetingLine`, `statusCaption`, `heroDecorativeMotif`, `glowRgb`, `borderGlowHex`, `wavePrimaryHex`, `waveSecondaryHex`) while preserving all existing voice/avatar/accent fields |
| `frontend/src/components/chatbot/DashboardAssistantWidget.tsx` | **Modified** | Rebuilt window chrome, header, control strip, welcome bubble row, capsule composer, status footer, and luminous bottom-right launcher pill while keeping 100% of live logic intact |

**Untouched (preserved):** All backend routes/services, all 6 original `*.kb.json` datasets, `shared-project.kb.json`, DB schema/migrations, `ProjectFaqChatbot.tsx`, `faq.data.ts`, `FutureScopeSection.tsx`, `DemoAccountExplorer.orbit.backup.tsx`, `AssistantAvatar.tsx`, and `SafeMarkdownMessage.tsx`.

---

## 2. Visual Polish Pass After First Screenshot Comparison

Inspecting the first live Google Chrome screenshots side-by-side against the reference caught and resolved 6 visual defects:
1. **Header subtitle truncation** (`Patient Support & Guidance Assis...`): widened panel from `508px` → `532px`, refined header icon circles to `34px`, subtitle to `11.5px` — full subtitles now display cleanly across `MIRA`, `VECTOR`, `RELAY`, `HAVEN`, and `CLARITY`.
2. **Suggested card text clipping (`line-clamp-2`)**: removed clamp and switched to `11.5px` natural wrapping — zero ugly `...` ellipses across all 6 dashboards.
3. **Mobile `390×844` top edge clipping**: changed mobile height to `h-[min(calc(100dvh-166px),748px)]` — panel now clears the top viewport edge cleanly (`mobileTop: 20px`).
4. **Mobile decorative tick overlap with `Online` pill**: hid top-left energy ticks below `sm` breakpoint (`hidden sm:block`).
5. **Disabled Send button visibility**: tuned disabled opacity from `45%` → `70%` to preserve vibrant luminous cyan balance from the reference while remaining clearly disabled until ≥2 characters are entered.
6. **Always-visible emergency disclaimer**: placed compact `Not an emergency service · Call 112 or 108 for urgent help` directly below the capsule input so mobile/touch users see it without needing hover tooltips.

---

## 3. Responsive Behaviour

- **Desktop (`1440×900`):** `532px × 748px` rounded-`[28px]` floating glass panel bottom-right; zero horizontal overflow; `MIRA`/`RELAY`/`CLARITY` fit welcome screen with zero scroll (`delta ≤ 2px`).
- **Laptop (`1280×720`):** Scales cleanly via `min(calc(100vh-112px), 748px)` with `fitsTop: true`, `fitsRight: true`, internal dark glass scrolling.
- **Tablet (`768×1024`):** Clean single-column/two-column grid without overflow.
- **Mobile (`390×844`):** Full-width inset (`inset-x-2`), `mobileTop: 20px`, single-column suggested cards, compact header controls, readable `13.5px` input & bubbles, safe-area inset bottom clearance.

---

## 4. Preserved Functionality

- Strict server-derived identity via `/api/v1/chatbots/me` (never frontend-switched)
- Full `6×6` dashboard-to-KB isolation & role enforcement
- Real SSE streaming (`/stream`) with `Stop` cancellation & `Retry` on failure
- Persisted PostgreSQL conversation threads (History drawer: resume & archive/delete)
- Multi-language switcher (`EN` / `HI` / `PA`)
- Category topic filter (`All topics` + all server categories)
- Exact-match Web Speech TTS (`Play`/`Pause`/`Resume`/`Stop`/Volume) & 6 distinct voices
- Web Speech microphone dictation (editable draft before send)
- Expandable KB `Sources (N)` citations, confidence badges, safety notes, follow-up chips, and pure-React `SafeMarkdownMessage`
