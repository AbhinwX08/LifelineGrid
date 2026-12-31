# Lifeline Grid — Typography Regression Prevention

**Automated Guard File:** `tests/frontend/typography-regression.test.ts` (`5/5` tests passing; total suite `30/30` files, `145/145` tests)  
**Status:** **`CERTIFIED`**

## Permanent Automated Checks
1. **`HyperText` clipping guard:** Fails CI if `absolute inset-0 overflow-hidden` or `invisible select-none` is reintroduced in `hyper-text.tsx`.
2. **Exact hero & section copy guard:** Fails if `EVERY SECOND`, `CONNECTS A LIFE`, `TO CARE.`, `One Emergency.`, `Every Critical Connection`, or the hero supporting paragraph are altered or truncated.
3. **Spanik token architecture guard:** Confirms `--font-display-signature: 'Spanik', var(--font-display);` and all supporting family tokens remain intact.
4. **Faux-bold guard:** Prevents reintroducing `font-bold` (`700`) on `IBM Plex Mono` footer headings.
5. **Selective scope guard:** Prevents `.type-display-signature` from leaking into `FutureScopeSection.tsx` or `chatbot-widget.css`.

## Code Quality Note
- Zero arbitrary typography `!important` hacks in `index.css` (only `prefers-reduced-motion` uses `!important`).
- Zero unlicensed font assets in `frontend/public/`.
