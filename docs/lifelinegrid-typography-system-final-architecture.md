# Lifeline Grid — Typography System Final Architecture (Prompt 6.5)

**Status:** **`PARTIALLY PASSED`** *(Unified architecture, reusable components, CSS consolidation, live 6-dashboard & 6-chatbot verification, and regression suite **PASS**; commercial Spanik `.woff2` asset **BLOCKED**)*

## Single Authoritative Architecture
1. **Tokens:** `frontend/src/styles/tokens.css` (single source of truth for families, fluid sizes, weights, line heights, tracking, reading measures).
2. **Global Utilities & Readability Floor:** `frontend/src/styles/index.css` (semantic `.type-*` classes, `text-wrap: balance`, readability floor `11.5px–14.5px`, scoped `--font-form` for inputs, `prefers-reduced-motion`).
3. **Reusable Components:** `frontend/src/components/ui/Typography.tsx` (`DisplayHeading`, `HeroHeading`, `SectionHeading`, `CardTitle`, `BodyText`, `CaptionText`, `MetadataText`, `MetricValue`, `IdentifierText`).
4. **Automated Guardrails:** `tests/frontend/typography-regression.test.ts` (`7/7` tests passing; prevents clipping, faux-bold, duplicate CSS fallbacks, and Spanik leakage).
5. **CSS Consolidation:** Eliminated `18` duplicate inline `font-family` fallback strings across `lifeline-scroll-story.css` (`4`), `frosted-clinical-folder.css` (`13`), and `dispatcher-gis-map.css` (`1`, fixing incorrect `'Inter'` fallback to `var(--font-sans)`).
