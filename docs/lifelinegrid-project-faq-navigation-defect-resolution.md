# Lifeline Grid — Project FAQ Navigation Defect Resolution

| Defect ID | Severity | Location | Root Cause | Resolution | Retest | Status |
|---|---|---|---|---|---|---|
| `P7-01` | **High** | `TrustPortalPage.tsx` | Missing back-navigation control on `/trust` | Added `<Link data-testid="trust-back-link">` using `resolveSafeReturnTarget` | 11 viewports + live journeys | **CLOSED** |
| `P7-02` | **High** | `FlipLink.tsx`, `PublicHeader.tsx` | Internal links to `/trust` omitted `state.from` | Passed `state={{ from: pathname + hash }}` strictly for `/trust` | `/#contact` & `/public-stats` verified | **CLOSED** |
| `P7-03` | **High** | `TrustPortalPage.tsx` | Smooth CSS scroll kept `/trust` at `y=4009` on entry from footer | Used `window.scrollTo({ top: 0, left: 0, behavior: 'instant' })` when unhashed | `scrollYAfterFooterClick: 0`, `topEntryScrollY: 0` | **CLOSED** |
| `P7-04` | **Medium** | `ProjectFaqChatbot.tsx` | Missing Escape dismissal and focus return | Added Escape listener, input autofocus on open, launcher focus return on close | 3× Escape cycles + X close passed | **CLOSED** |

**New defects found during Prompt 7.2 independent audit:** `0` (`errors: []`).
