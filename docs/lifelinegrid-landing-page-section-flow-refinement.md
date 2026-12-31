# Lifeline Grid — Landing Page Section Flow Refinement

## Files Modified
- `frontend/src/styles/public-website.css` — added `.lg-flow-seam`, `.lg-flow-band-soft`, `.lg-flow-band-deep`, `.lg-flow-band-footer-lead`.
- `frontend/src/styles/lifeline-scroll-story.css` — softened `.lg-story-section` top/bottom edges to `transparent`.
- `frontend/src/components/public/LifelineScrollStory.tsx` — replaced `border-y` with `.lg-flow-seam`.
- `frontend/src/components/public/FutureScopeSection.tsx` — replaced `border-t bg-[#051120]` with `.lg-flow-seam lg-flow-band-deep` (compact timeline & independent scroll transition untouched).
- `frontend/src/components/public/about/AboutLifelineSection.tsx` — replaced `border-t bg-[#040e1a]` with `.lg-flow-seam lg-flow-band-deep` (horizon grid, WebP logo, modal, and TrustNet untouched).
- `frontend/src/pages/LandingPage.tsx` — applied `.lg-flow-seam` and feathered bands across `#impact`, `#technology`, and `#contact`, and balanced vertical padding on `#mission-journey` and `#emergency-access`.

## Visual Evidence
- `scratch/p81_seam_ecosystem_1440.png`
- `scratch/p81_seam_contact_footer_1440.png`
