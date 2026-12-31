# 06 — Typography & Font Loading Audit

- **Selected display font:** **Spanik** (Typeberry commercial licence required — **BLOCKED** asset; zero unlicensed files bundled).
- **Active stack:** `--font-display-signature` → approved **`Manrope`** fallback; `DM Sans` body; `IBM Plex Mono` tabular metrics (no faux-bold on footer headings); self-hosted `Inter Variable` for forms.
- **Approved hero & section copy:** Exact verbatim match verified across 12 viewports.
- **Landing Web Vitals (`1440×900`):** `FCP: 576 ms`, `LCP: 576 ms`, `CLS: 0.19` (dropped `-54.7%` from pre-fix `0.4192`).
- **Reusable components:** `frontend/src/components/ui/Typography.tsx` (9 components) + `typography-regression.test.ts` (`7/7`).
