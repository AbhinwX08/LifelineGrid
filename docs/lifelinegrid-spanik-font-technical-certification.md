# Lifeline Grid — Spanik Font Technical Certification

**Selected Display Font:** **Spanik** (Typeberry — Annas Alam Yahya, Bagus Arya Kirana, Michola Putra Siswandi)  
**Certification Status:** **`BLOCKED`** *(licensed commercial webfont file not yet supplied)* · Architecture **`CERTIFIED`**

- **Authenticity & Licensing:** Public downloads are demo/personal-use only. Zero unlicensed `.woff2`/`.ttf`/`.otf` files exist in `frontend/public/`.
- **CSS Declaration:** `--font-display-signature: 'Spanik', var(--font-display);` (`frontend/src/styles/tokens.css`).
- **Active Rendered Fallback:** Approved `Manrope` (`600, 700, 800`, `24,436 B` WOFF2, `200 OK`).
- **Scope Verified:** Strictly restricted to 4 headings (`h1`, `#impact-heading`, `#about-heading`, `#technology-heading`). Verified **absent** from `FutureScopeSection.tsx` and `chatbot-widget.css` by automated test.
- **Activation Path:** Place licensed Spanik `.woff2` under `frontend/public/fonts/spanik/` and add one `@font-face` rule.
