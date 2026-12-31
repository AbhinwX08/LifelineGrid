# Lifeline Grid — Typography Defect & Resolution Register

| Defect ID | Severity | Location | Root Cause | Correction | Retest Result | Status |
|---|---|---|---|---|---|---|
| `DEF-01` | **Critical** | `hyper-text.tsx` / Hero `<h1>` | Invisible sizing clone kerning mismatch + `absolute inset-0 overflow-hidden` clipped wrapped characters | Removed clone & clipping wrapper; plain native text when settled | 12/12 viewports `h1Ok: true`, `p63_after_*.png` | **CLOSED** |
| `DEF-02` | **High** | `LifelineScrollStory.tsx` | Trailing period clipped / wording mismatch on `#lg-story-heading` | Exact wording `One Emergency.` / `Every Critical Connection` + `HyperText` fix | 12/12 viewports `storyOk: true` | **CLOSED** |
| `DEF-03` | **High** | `LandingPage.tsx` (`768px`) | `CONNECTS A LIFE` + `TO CARE.` merged onto one line on tablet | Wrapped each `<HyperText>` line in `<span className="block">` | `p63_after_tablet_768_v2.png` confirmed | **CLOSED** |
| `DEF-04` | **Medium** | `PublicFooter.tsx` | `font-bold` (`700`) faux-bold on `IBM Plex Mono` (`400–600` loaded) | Changed to `font-semibold` (`600`) | Live style + regression test | **CLOSED** |
| `DEF-05` | **Medium** | 3 CSS files (`lifeline-scroll-story`, `frosted-clinical-folder`, `dispatcher-gis-map`) | `18` duplicate hardcoded `font-family` fallback strings (incl. wrong `'Inter'`) | Replaced with pure `var(--font-*)` tokens | Regression test + build pass | **CLOSED** |
| `DEF-06` | **Blocked** | Spanik `.woff2` asset | Typeberry commercial licence required; public downloads are demo-only | Zero unlicensed files bundled; `Manrope` fallback active | Verified absent from `frontend/public/` | **BLOCKED (owner)** |
| `DEF-07` | **Low** | Footer bottom-right (`1440px`) | Floating `Project FAQ` button slightly overlaps `"Tricity regional showcase"` edge | Documented; non-critical cosmetic overlap | Observed in `p66_footer_1440.png` | **OPEN (Low)** |
| `DEF-08` | **Low** | Admin KPI Card 5 (`1440px`) | Narrow 5-col card truncates `"Platform Service H..."` | Documented; non-critical desktop card width truncation | Observed in `p66_admin_1440.png` | **OPEN (Low)** |
