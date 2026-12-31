# Lifeline Grid — Project FAQ Scroll Restoration Validation

- **Defect Caught & Resolved in Prompt 7.1:** Clicking `Trust & FAQ` from the bottom of `/#contact` initially left the user at `scrollY = 4009` because `html { scroll-behavior: smooth; }` slowed `behavior: 'auto'`.
- **Resolution:** `TrustPortalPage.tsx` calls `window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })` whenever `/trust` is loaded without a `#hash`.
- **Independent Verification (Prompt 7.2):**
  - Landing top → `/trust`: `topEntryScrollY: 0` (**PASS**).
  - Landing bottom `/#contact` → `/trust`: `scrollYAfterFooterClick: 0` (**PASS**).
  - Anchored `/trust#faq`: `faqHashPreserved: true` (**PASS** — does not force `y=0`).
  - Returning to `/#contact` preserves the hash for `PublicHeader.tsx` + `scrollMarginTop: 88px`.
- **Known Limitation:** Exact pixel scroll restoration on arbitrary mid-page positions without a hash relies on browser-native history restoration rather than custom scroll storage.
