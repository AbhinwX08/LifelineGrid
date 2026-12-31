# 08 — Landing Page, Navigation & Footer Audit (Issue 4)

- Centralised navigation config in `frontend/src/components/public/public-nav.ts`.
- Skip link (`#main-content`), `history.pushState` Back/Forward sync, `aria-controls="mobile-site-menu"` mobile drawer (`12` links, Escape-to-close), and `18` unique non-duplicated footer links.
- Automated verification: `tests/frontend/public-nav-architecture.test.ts` (`4/4` pass).
