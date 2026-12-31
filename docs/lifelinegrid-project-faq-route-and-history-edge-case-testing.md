# Lifeline Grid — Project FAQ Route & History Edge-Case Testing

| Edge Case | Expected | Actual | Status |
|---|---|---|---|
| Landing top → `/trust` → Back | Opens at `y=0`, returns to `/` | `topEntryScrollY: 0`, `topReturnPath: "/"` | **PASS** |
| Landing bottom `/#contact` → `/trust` | Opens at `y=0`, back links to `/#contact` | `scrollYAfterFooterClick: 0`, `backHrefFromHome: "/#contact"` | **PASS** |
| `/public-stats` → `/trust` | Contextual `"Back to Public Stats"` | `fromStatsLabel: "Back to Public Stats"` | **PASS** |
| Anchored `/trust#faq` | Preserves `#faq` hash | `faqHashPreserved: true` | **PASS** |
| Trailing slash `/trust/` | Renders Trust Portal + back link | `trailingSlashHasBack: true` | **PASS** |
| Malicious `history.state.usr.from` | Rejects external URL, falls back to `/` | `afterEvilHref: "/"` | **PASS** |
| Rapid back/forward (`/public-stats ↔ /trust`) | No loops or stale route | `rapidHistoryOk: true` | **PASS** |
| Direct `/trust` + hard refresh | Safe fallback to `/` | `directBackHref: "/"` | **PASS** |
