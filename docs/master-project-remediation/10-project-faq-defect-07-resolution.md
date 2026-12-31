# 10 — Project FAQ & DEF-07 Resolution

- **Defect:** Floating `Project FAQ` pill overlapped `"Synthetic demo environment · Tricity regional showcase"` in the footer at `1440px`.
- **Fix:** Added `lg:pr-36` on the bottom tagline row in `frontend/src/components/public/PublicFooter.tsx`.
- **Live retest (`task-14447` + `mr_footer_def07_1440.png`):** `tagRight: 1207`, `pillLeft: 1293`, **`gapPx: 86`**, **`overlaps: false`**.
- **Navigation preserved:** `/trust` back button (`safe-return-navigation.ts`), instant top scroll (`y=0`), Escape/X dialog close without leaving `/trust`, and `project-faq-navigation.test.ts` (`3/3`).
