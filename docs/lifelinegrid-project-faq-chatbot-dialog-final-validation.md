# Lifeline Grid — Project FAQ Chatbot Dialog Final Validation

**Component:** `frontend/src/components/chatbot/ProjectFaqChatbot.tsx`  
**Status:** **`PASS`**

- **3× Repeated Open / Escape Cycles:** Cleanly opened and dismissed with zero console errors.
- **FAQ Query Execution:** Submitted `"What is LifelineGrid?"` → rendered answer (`answeredCount: 1`).
- **Control Separation:**
  - Pressing `Escape` closes dialog and returns focus to launcher (`stillOnTrustAfterEsc: true`, `focusReturnedToLauncher: true`).
  - Clicking `X` closes dialog without leaving `/trust` (`stillOnTrustAfterX: true`, `stayedOnTrustAfterChat: true`).
- **Content Integrity:** `faq.data.ts` and `faq-matcher.ts` preserved untouched.
