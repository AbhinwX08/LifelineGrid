# 02 — HAVEN Profile Image Integration

- **Supplied source:** `.user_uploaded/media_1798708778347_76ef7c43.jpg` (`1618×1424`).
- **Generated matching assets (center-cropped LANCZOS `512×512`):**
  - `frontend/public/assets/chatbot-avatars/haven-avatar.png` (`236,088 B`)
  - `frontend/public/assets/chatbot-avatars/haven-avatar.webp` (`15,572 B`, **`-93.4%`**)
- **Updated configs & tests:**
  - `backend/src/modules/ai-assist/identities/assistant-registry.ts` (`assetPath: '/assets/chatbot-avatars/haven-avatar.png'`, `assetStatus: 'ATTACHED'`)
  - `frontend/src/config/chatbot-identities.config.ts` (`avatarMissingNotice: null`)
  - `backend/tests/prompt12-chatbot-identities.test.ts` (`5/5` pass)
  - `tests/frontend/prompt15-avatar-voice.test.ts` (all 6 avatars verified attached & on disk)
- **Live verification (`task-14447` + `mr_haven_chat_1440.png`):** All 3 rendered `<img>` slots inside the HAVEN panel loaded `haven-avatar.webp` (`complete: true`, `512×512`), `hasHvFallback: false`.
