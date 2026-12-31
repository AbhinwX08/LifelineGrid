# Lifeline Grid — Typography Developer Handover Guide

## Quick Rules for Future Developers
1. **Import components from `frontend/src/components/ui/Typography.tsx`:**
   - Use `<DisplayHeading>` / `<HeroHeading>` **only** for approved major landing-page display headings.
   - Use `<SectionHeading>`, `<CardTitle>`, `<BodyText>`, `<CaptionText>`, `<MetadataText>`, `<MetricValue>`, `<IdentifierText>` for everything else.
2. **Always reference tokens (`var(--font-*)`), never literal font names or duplicated fallbacks.**
3. **Never apply `Spanik` (`.type-display-signature`) to:** body paragraphs, dashboard tables, patient/mission records, forms, navigation, footer, Future Scope short pills, or chatbot responses.
4. **Activating Licensed Spanik:**
   - Place the commercially licensed Typeberry `.woff2` file(s) in `frontend/public/fonts/spanik/`.
   - Add `@font-face { font-family: 'Spanik'; src: url('/fonts/spanik/<file>.woff2') format('woff2'); font-display: swap; }` at the top of `frontend/src/styles/index.css`.
   - Zero component edits required — all 4 approved display slots upgrade automatically.
5. **Run `npx vitest run tests/frontend/typography-regression.test.ts`** after any typography, CSS, or heading change.
