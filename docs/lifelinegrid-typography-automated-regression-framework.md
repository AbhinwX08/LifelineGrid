# Lifeline Grid — Typography Automated Regression Framework

**Test Suite:** `tests/frontend/typography-regression.test.ts` (`7/7` tests passing)  
**Full Frontend Suite:** **`30/30` test files, `147/147` tests passing** (`task-14142`, exit `0`)

## Protected Safeguards
1. Prevents reintroducing `absolute inset-0 overflow-hidden` or `invisible select-none` inside `hyper-text.tsx`.
2. Locks exact approved hero heading (`EVERY SECOND` / `CONNECTS A LIFE` / `TO CARE.`), supporting paragraph, and second section heading (`One Emergency.` / `Every Critical Connection`).
3. Locks Spanik token architecture (`--font-display-signature: 'Spanik', var(--font-display);`) and supporting families.
4. Blocks faux-bold `700` on `IBM Plex Mono` footer headings.
5. Prevents `.type-display-signature` leaking into `FutureScopeSection.tsx` or `chatbot-widget.css`.
6. Verifies all 9 reusable `Typography.tsx` exports and landing-page `<DisplayHeading>` consumption.
7. Blocks duplicate hardcoded `var(--font-*, '...')` fallback literals inside consolidated CSS files.
