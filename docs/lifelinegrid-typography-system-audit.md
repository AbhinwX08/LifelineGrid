# Lifeline Grid — Typography System Audit (Prompt 6.2)

**Date:** 2026-12-31  
**Baseline:** Prompt 13A tokens (`frontend/src/styles/tokens.css`, `frontend/src/styles/index.css`) + `frontend/index.html`  
**Prior Prompt 6.1 Docs:** No `docs/*typograph*` files existed in the repository; existing font notes were located in `docs/lifelinegrid-font-self-hosting-and-optimisation.md`.

## 1. Active Font Families Verified Live (`document.fonts`)

| Role | Family | Loaded Weights | Delivery | Status |
|---|---|---|---|---|
| Display Headings | `Manrope` | `600, 700, 800` | Google Fonts (`woff2`, `200 OK`) | **PASS** |
| Signature Display Slot | `Spanik` (selected) | *(none bundled)* | Pending commercial webfont licence | **BLOCKED** |
| Primary UI / Body | `DM Sans` | `400, 500, 600, 700`, italic `400` | Google Fonts (`woff2`, `200 OK`) | **PASS** |
| Technical / Numeric / IDs | `IBM Plex Mono` | `400, 500, 600` | Google Fonts (`woff2`, `200 OK`) | **PASS** |
| Application Forms | `Inter Variable` | Variable (`wght`) | **Self-hosted WOFF2** (`@fontsource-variable/inter`) | **PASS** |

## 2. Issues Identified During Audit
1. **Spanik Font Licensing Gate:** Publicly listed downloads of Spanik (Typeberry) are personal-use/demo only. No authentic, commercially licensed Spanik `.woff2` exists in the repository.
2. **Faux-Bold Synthesis on Footer Headings:** `PublicFooter.tsx` applied `font-bold` (`700`) to `IBM Plex Mono` headings even though only weights `400, 500, 600` are loaded from Google Fonts. **Fixed** by changing footer headings to `font-semibold` (`600`).
3. **Incomplete Central Scale Tokens:** `tokens.css` defined font family variables but lacked fluid scale tokens (`--text-display-hero`, `--text-h1`..`--text-h4`, `--text-body`, `--text-nav`, `--text-button`, `--text-label`, `--text-caption`, `--text-meta`), weight/leading/tracking tokens, and reading measure (`max-width`) tokens. **Fixed.**
4. **Missing `text-wrap: balance`:** Major display headings did not use balanced line wrapping. **Fixed.**
5. **Unapproved Self-Hosting Packages:** `@fontsource-variable/dm-sans`, `@fontsource-variable/manrope`, and `@fontsource/ibm-plex-mono` remain uninstalled pending owner approval.
