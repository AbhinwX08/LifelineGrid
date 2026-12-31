# Lifeline Grid — Project FAQ Chatbot Dialog Navigation

**Component:** `frontend/src/components/chatbot/ProjectFaqChatbot.tsx`  
**Status:** **`PASS`**

## Verified Interactions (`task-14244` + `p71_trust_faq_open_1440.png`)
- **Opening dialog:** Focus moves smoothly into the FAQ question input (`inputFocusedOnOpen: true`).
- **Closing via `Escape`:** Dialog closes (`dialogAfterEsc: 0`), stays on `/trust` (`stillOnTrustAfterEsc: true`), and returns focus to the `"Open LifelineGrid FAQ help"` launcher (`focusReturnedToLauncher: true`).
- **Closing via `X` button:** Closes dialog cleanly without leaving `/trust` (`stillOnTrustAfterX: true`).
- **Content & logic untouched:** `faq.data.ts`, `faq-matcher.ts`, starter questions, and answers are completely preserved.
