# 04 — Punjabi Language Removal Verification

- **Removed from all 6 AI chatbots:** `identity.types.ts`, `assistant-registry.ts` (all 6 `supportedLanguages`, `compatibleLanguages`, and `pa:` welcome messages), `query-intelligence.ts` (`GURMUKHI_RE`), `model-provider.ts`, `chatbots.service.ts`, `chatbot-voice-engine.ts`, `DashboardAssistantWidget.tsx`.
- **Tests updated:** `prompt12-chatbot-identities.test.ts` (`supportedLanguages === ['en', 'hi']`), `prompt14-ai-orchestrator.test.ts` (Gurmukhi falls back to `'en'`).
- **Live UI (`task-14374`):** All 6 assistants render strictly `["EN", "HI"]`, **`hasPa: false`**.
- **Scope respected:** General patient-portal i18n/seed strings outside the six AI chatbots remain untouched.
