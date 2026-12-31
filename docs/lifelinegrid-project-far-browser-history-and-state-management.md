# Lifeline Grid — Project FAR Browser History & State Management

**Status:** **`BLOCKED`**

- Project FAR has no existing route, history entry, or state management in Lifeline Grid today.
- Existing Lifeline Grid history management (`frontend/src/components/public/PublicHeader.tsx` — `history.pushState`, `popstate`, `hashchange`) remains untouched and operational.
- **Security guideline for future integration:** Validate any `state.from` return target against an allow-list of internal paths (preventing open-redirect vulnerabilities) and never store sensitive operational data in URL parameters or `localStorage`.
