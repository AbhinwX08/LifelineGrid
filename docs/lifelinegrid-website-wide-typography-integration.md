# Lifeline Grid — Website-Wide Typography Integration

**Status:** **`PASS`**

## Consolidated Changes Applied
- **`LandingPage.tsx`:** Uses `<DisplayHeading>` for `#impact-heading` and `#technology-heading`; hero `<h1>` renders complete `EVERY SECOND` / `CONNECTS A LIFE` / `TO CARE.` inside explicit `<span className="block">` elements via fixed `HyperText.tsx`.
- **`AboutLifelineSection.tsx`:** Uses `<DisplayHeading>` for `#about-heading`.
- **`LifelineScrollStory.tsx`:** Renders exact wording `One Emergency.` / `Every Critical Connection`.
- **`PublicFooter.tsx`:** Uses native `font-semibold` (`600`) for `IBM Plex Mono` column headings; zero duplicate destinations.
- **CSS Token Consolidation (`18` duplicates eliminated):**
  - `lifeline-scroll-story.css` (`4` replacements → pure `var(--font-*)`)
  - `frosted-clinical-folder.css` (`13` replacements → pure `var(--font-*)`, bundle shrank `9.76 kB → 9.41 kB`)
  - `dispatcher-gis-map.css` (`1` replacement fixing wrong `'Inter'` fallback → `var(--font-sans)`)
- **Future Scope:** Preserved compact illustrative timeline (`≤ 4 words`/item) and scroll-progress transition with zero Spanik usage.
