# 03 — Six Chatbot & 612-Record Knowledge Base Verification

- **KB counts verified on disk (`backend/src/modules/ai-assist/knowledge-bases/*.kb.json`):**
  - `mira.kb.json`: `100` (`Basic: 25, Intermediate: 35, Advanced: 25, Scenario: 15`)
  - `vector.kb.json`: `100` (`Basic: 25, Intermediate: 35, Advanced: 25, Scenario: 15`)
  - `relay.kb.json`: `100` (`Basic: 25, Intermediate: 35, Advanced: 25, Scenario: 15`)
  - `haven.kb.json`: `100` (`Basic: 25, Intermediate: 35, Advanced: 25, Scenario: 15`)
  - `clarity.kb.json`: `100` (`Basic: 25, Intermediate: 35, Advanced: 25, Scenario: 15`)
  - `sentinel.kb.json`: `100` (`Basic: 25, Intermediate: 35, Advanced: 25, Scenario: 15`)
  - `shared-project.kb.json`: `12` (`Basic: 6, Intermediate: 5, Advanced: 1`)
  - **Total:** **`612` unique records** (`hasPa: false` across all files).
- **All 6 avatars:** Now `ATTACHED` (`PNG` + `WebP`).
- **Backend tests:** `prompt12-chatbot-identities.test.ts` (`5/5`), `prompt14-ai-orchestrator.test.ts` (`8/8`).
