# Prompt 13 — Accessibility Plan

- Maintain WCAG 2.1 AA colour contrast on all light and dark surfaces (`--color-ink`, `--color-ink-muted`, `--color-teal-ink`, `--color-amber-ink`, `--color-coral-ink`).
- Never rely on colour alone: every badge, chart bar, and map legend item includes explicit readable text and/or shape/icon differentiation.
- Keep visible 2px focus-visible outlines on all interactive controls.
- Use semantic `<header>`, `<nav>`, `<main>`, `<aside>`, `<section aria-labelledby>`, `<figure>` + `<figcaption>`, and `role="alert"` / `role="status"` where appropriate.
- Preserve accessible List View alternative alongside the interactive 2D Operations Map.
- Respect `prefers-reduced-motion: reduce` globally in `index.css`.
- Verify zero critical/serious `axe-core` violations across `/` and `/dispatcher` via Playwright.
