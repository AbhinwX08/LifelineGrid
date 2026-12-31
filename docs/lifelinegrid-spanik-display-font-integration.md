# Lifeline Grid — Spanik Display Font Integration Report

**Selected Signature Display Font:** **Spanik** (fixed decision for Issue 6)  
**Foundry / Designers:** Typeberry — Annas Alam Yahya, Bagus Arya Kirana, Michola Putra Siswandi  
**Integration Status:** **`PARTIALLY PASSED`** (Architecture **PASS** · Licensed webfont file **`BLOCKED`**)

---

## 1. Licence & Source Verification (Mandatory Gate)
- **Finding:** Publicly downloadable copies of **Spanik** (e.g., 1001Fonts, FontsGallery) are **Demo versions strictly restricted to personal use, testing, and evaluation**.
- **Commercial / Webfont Embedding:** Embedding Spanik via `@font-face` on a website requires purchasing a valid commercial/webfont licence from Typeberry or an authorized distributor.
- **Compliance Action Taken:**
  - **Did NOT** download or bundle any unlicensed/demo Spanik `.woff2`/`.ttf`/`.otf` file.
  - **Did NOT** silently substitute another decorative font.
  - **Preserved** the existing approved **`Manrope`** display typeface as the active fallback until the owner supplies a licensed Spanik webfont file.

## 2. Drop-In Architecture Implemented
- **`frontend/src/styles/tokens.css`:** Added `--font-display-signature: 'Spanik', var(--font-display);` with full licensing documentation.
- **`frontend/src/styles/index.css`:** Added `.type-display-signature` and updated `.type-hero` to reference `var(--font-display-signature)` with `text-wrap: balance`.
- **Drop-in activation path:** Once a licensed Spanik webfont is placed in `frontend/public/fonts/spanik/`, adding a single `@font-face { font-family: 'Spanik'; src: url('/fonts/spanik/...') format('woff2'); font-display: swap; }` declaration activates Spanik across all approved signature headings with zero component changes.

## 3. Selective Approved Usage (Exactly 4 Elements Live)
Verified via live Playwright (`sigHeadingCount: 4`, `bodyHasSig: false`):
1. Hero `<h1>` (`LandingPage.tsx`) — `EVERY SECOND CONNECTS A LIFE TO CARE.`
2. `#impact-heading` (`LandingPage.tsx`) — `Platform Impact & Scale`
3. `#about-heading` (`AboutLifelineSection.tsx`) — `One Connected Journey. A More Coordinated Emergency Response.`
4. `#technology-heading` (`LandingPage.tsx`) — `Built for Reliability, Auditability & Truthful Boundaries`

## 4. Strict Exclusions Enforced
Spanik / `.type-display-signature` is **NOT** applied to body paragraphs, dashboard tables, patient/mission records, KPIs, status badges, forms, navigation, footer, chatbot messages, Future Scope short labels, or operational instructions.
