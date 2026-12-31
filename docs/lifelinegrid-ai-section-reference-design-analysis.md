# Lifeline Grid — AI Section Reference Design Analysis

**Date:** 2026-12-31  
**Primary Reference Authority:** Uploaded image (`media_1798699658437_71c0add3.jpg`)

---

## 1. Visual Composition & Structural Breakdown

| Area | Reference Specification | Implemented Mapping |
|---|---|---|
| **Outer Frame** | Tall dark glassmorphic window with luminous cyan outer rim, subtle double hairline inner border, bottom cyan glow, `~28px` corner radius | `.lg-chat-panel` (`rounded-[28px]`, `1.5px` glowing rim via `--chat-glow-rgb`, `::after` inset hairline border, `532px × min(calc(100vh-112px), 748px)` desktop) |
| **Background Atmosphere** | Deep midnight obsidian-navy vertical gradient (`#062135 → #051524 → #030e1a`) with radial cyan top/bottom glow | Scoped CSS multi-layer radial + linear gradient stack in `chatbot-widget.css` |
| **Header Bar** | `50px` circular portrait + overlapping bottom-right green status dot, display name (`Mira`) + blue verified badge, full role subtitle (`Patient Support & Guidance Assistant`), 4 circular icon buttons (History, Reset, Minimise, Close) | Exact layout in `DashboardAssistantWidget.tsx` with `BadgeCheck`, overlapping dot, and 4 `rounded-full` `.lg-chat-icon-btn` controls |
| **Control Strip** | Left pill segmented `Text` (cyan active gradient + chat icon) / `Voice` (waveform icon); right pill `Globe + EN / HI / PA` and clock/filter `All topics ▾` pill | Exact rounded-full pills with real state switching and keyboard focus rings |
| **Hero Character Stage** | Sweeping translucent cyan aurora waves, central glowing halo ring + orbit ring + top-left energy ticks + delicate motif icon (heart for MIRA), left floating `Online` pill, right speech bubble (`Hi there! I'm Mira ✨`), right floating `Voice` toggle pill, bold uppercase name + cyan personality tagline | Modular `ChatbotHeroStage.tsx` using inline SVG aurora waves, role-specific motif (`heart`, `radar`, `zap`, `hospital`, `activity`, `shield`), and live `Voice Off / On` menu with volume slider |
| **Welcome Message** | Circular `40px` avatar + `Mira · timestamp` meta + rounded-2xl dark translucent glass bubble inside subtle top-divider chat frame | Real server `assistant.welcomeMessage[language]` + live clock timestamp |
| **Suggested Questions** | `SUGGESTED FOR YOU` cyan tracked label + `See all →` action; 2×2 pill cards (`rounded-[22px]`) with circular tinted glowing icons (red siren, cyan heart, blue link, mint document) | Modular `ChatbotSuggestedGrid.tsx` with dynamic keyword-mapped glowing icon badges and working `See all →` / `Show less` toggle showing all starter prompts |
| **Input Composer** | Left circular mic button, center rounded-full capsule input (`Ask MIRA... (Enter to send)`), right luminous cyan circular send button | Exact rounded-full capsule composer with working Web Speech STT mic toggle, inline clear draft button, and working Send / Stop stream buttons |
| **Bottom Status Bar** | Green dot + `Connected · Powered by LifelineGrid AI` \| `ShieldCheck` + `Grounded KB · Local` | Live `providerAvailable` status + honest `Grounded KB · Local` (or external provider ID if configured) + subtle emergency notice (`Not an emergency service · Call 112 or 108 for urgent help`) visible without hover |

---

## 2. Colour & Typography Tokens

- **Typography:** Existing project stack (`DM Sans` / `Manrope` display / `IBM Plex Mono` for citations and IDs), keeping the composer input cleanly overridden from global form font defaults so it matches the chat aesthetic.
- **Per-Assistant Palette Cohesiveness:** All six assistants share the luminous obsidian-navy glass language while retaining distinct hue accents (`glowRgb`, `borderGlowHex`, `wavePrimaryHex`, `waveSecondaryHex`):
  - `MIRA`: Sky-cyan (`44, 212, 255`) · heart motif
  - `VECTOR`: Electric cyan (`39, 232, 242`) · radar motif
  - `RELAY`: Teal (`20, 210, 195`) · zap motif
  - `HAVEN`: Clinical blue (`96, 175, 255`) · hospital motif
  - `CLARITY`: Ice cyan (`103, 232, 249`) · activity motif
  - `SENTINEL`: Steel cyan-slate (`125, 196, 224`) · shield motif

---

## 3. Conscious Deviations & Honest Technical Limitations

1. **No Dead Paperclip / File-Upload Button:** The reference composer includes a paperclip icon, but the backend `/api/v1/chatbots/:id/*` API does not support file attachments. Per the rule *"Do not create decorative controls that appear functional but do nothing"*, the dead paperclip was omitted and an inline Clear Draft (`X`) button renders when text is entered.
2. **No Raw KB Count in Dropdown (`All topics` vs `All (13)`):** Preserved the earlier explicit user requirement (Prompt 1.7) to remove raw KB count badges (`"100 Q&A"`, `"All (13)"`) from the visible UI while matching the exact rounded-full clock/dropdown pill silhouette.
3. **Bust Portrait vs. Waving Hand Pose:** All 5 attached `512×512` portraits (`mira`, `vector`, `relay`, `clarity`, `sentinel`) are front-facing bust portraits without a waving hand. Per strict preservation rules, existing real assets were integrated seamlessly into the glowing halo rather than generating synthetic replacement faces.
4. **HAVEN Missing Portrait:** `haven-avatar.png` was never uploaded. `HAVEN` renders its honest `HV` emblem inside the matching luminous blue halo stage with a compact amber placeholder note until uploaded.
5. **Always-Visible Safety Line:** A subtle `9.5px` line (`Not an emergency service · Call 112 or 108 for urgent help`) sits beneath the composer capsule so emergency transparency remains visible on touchscreens without requiring hover tooltips.
