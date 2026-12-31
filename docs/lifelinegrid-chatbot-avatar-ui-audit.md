# Lifeline Grid — Chatbot Avatar & UI Audit (Prompt 1.5)

See full combined avatar + voice pre-implementation audit in [`docs/lifelinegrid-avatar-voice-audit.md`](./lifelinegrid-avatar-voice-audit.md).

## UI Structure Summary
- Shared widget: `frontend/src/components/chatbot/DashboardAssistantWidget.tsx` (bottom-left floating launcher + expandable panel, `z-40`).
- Central visual identity & voice config to be introduced at: `frontend/src/config/chatbot-identities.config.ts` (consuming backend `/api/v1/chatbots/me` authority — backend always enforces permitted assistant identity).
- Public avatar directory: `frontend/public/assets/chatbot-avatars/` (`5` supplied avatars installed; `haven-avatar.png` missing and reported).
- Markdown rendering gap: current widget renders `whitespace-pre-line` plain text; upgrading to a safe React Markdown renderer (zero `dangerouslySetInnerHTML`) supporting headings, bold, bulleted/numbered lists, inline code, and tables.
- Mobile adaptation gap: upgrade chat dialog to full-width bottom sheet ergonomics on `< sm` viewports with safe-area padding and touch-friendly controls.
