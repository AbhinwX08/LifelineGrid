# 13 — Full Regression Test Results

- **Frontend (`task-14449`, exit `0`):**
  - `npm run typecheck` (backend + frontend): **PASS**
  - `npx vitest run tests/frontend`: **`31/31` test files passed**
  - `npm run build`: **PASS** (`✓ built in 4.26s`)
  - `git diff --check`: **PASS**
- **Backend Chatbot Suites:**
  - `prompt12-chatbot-identities.test.ts`: **`5/5` passed** (now asserts `HAVEN` `ATTACHED` and `['en', 'hi']`)
  - `prompt14-ai-orchestrator.test.ts`: **`8/8` passed**
- **Live Playwright (`task-14447`):** HAVEN avatar `512×512` WebP loaded in all 3 slots; `DEF-07` `gapPx: 86` (`overlaps: false`); `/ambulance` `totalCls: 0`.
