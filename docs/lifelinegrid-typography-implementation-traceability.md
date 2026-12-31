# Lifeline Grid — Typography Implementation Traceability Matrix (Prompt 6.4)

| Requirement | Original Requirement | Actual Implementation | Verification | Final Status |
|---|---|---|---|---|
| Prompt 6.1 baseline | Establish baseline readable typography | Prompt 13A tokens in `tokens.css` / `index.css` (`Manrope`, `DM Sans`, `IBM Plex Mono`, self-hosted `Inter Variable`) | Live `document.fonts` + CSS audit | **CERTIFIED** |
| Prompt 6.2 Spanik display slot | Spanik selected as signature display font | `--font-display-signature: 'Spanik', var(--font-display)` + `.type-display-signature` on 4 headings | Licence check (Typeberry commercial licence required) | **BLOCKED (asset)** / **CERTIFIED (arch)** |
| Prompt 6.2 central tokens | Complete scale, weight, leading, tracking, measure tokens | Defined in `frontend/src/styles/tokens.css` & mapped in `index.css` | `typography-regression.test.ts` + live DOM | **CERTIFIED** |
| Prompt 6.2 faux-bold fix | Eliminate unsupported weights | `PublicFooter.tsx` headings changed `700` → `600` (`IBM Plex Mono`) | Live computed style + regression test | **CERTIFIED** |
| Prompt 6.3 hero text fix | Restore complete `EVERY SECOND` / `CONNECTS A LIFE` / `TO CARE.` | Removed clipping clone/wrapper in `hyper-text.tsx`; explicit `<span className="block">` per line | 8-viewport live test + screenshots | **CERTIFIED** |
| Prompt 6.3 second heading | `One Emergency.` / `Every Critical Connection` | Updated `LifelineScrollStory.tsx` line 2 | 8-viewport live test + screenshots | **CERTIFIED** |
| Prompt 6.3 hero paragraph | Complete supporting copy | Preserved verbatim in `LandingPage.tsx` | Live DOM + regression test | **CERTIFIED** |
| Prompt 6.4 regression suite | Prevent future heading truncation | Added `tests/frontend/typography-regression.test.ts` (`5` tests) | `vitest run` (`30/30` files, `145/145` tests) | **CERTIFIED** |
| Google Fonts self-hosting | Local WOFF2 for `DM Sans`, `Manrope`, `IBM Plex Mono` | Only `Inter Variable` self-hosted today | `fontTransfers` live check | **NOT CERTIFIED** *(pending npm install approval)* |
