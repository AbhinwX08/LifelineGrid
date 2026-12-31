# Lifeline Grid — Project FAR User Journey & Route Flow

**Status:** **`BLOCKED`** *(Project FAR does not exist yet in the repository)*

```mermaid
flowchart LR
  LG["Lifeline Grid Public Routes (/, /trust, /public-stats, /family-status, /intake)"]
  FAR["Project FAR (NOT YET PRESENT IN REPO)"]
  FB["Recommended Safe Fallback: / or /#home"]
  LG -. "Planned Entry (Missing)" .-> FAR
  FAR -. "Planned Back Control (Missing Target)" .-> LG
  FAR -. "Direct Entry Fallback (Ready Pattern)" .-> FB
```

## Recommended Contract Once Project FAR Is Added
1. **Internal arrival:** Pass `{ from: location.pathname + location.search + location.hash }` via React Router navigation `state` (no sensitive data in URL query params).
2. **Direct / bookmarked / refreshed entry:** Fall back cleanly to `/` (`/#home`) or the designated Lifeline Grid parent section.
3. **Existing browser history:** Continue using `AppRouter.tsx` (`BrowserRouter`) and `PublicHeader.tsx`'s `popstate`/`hashchange` sync.
