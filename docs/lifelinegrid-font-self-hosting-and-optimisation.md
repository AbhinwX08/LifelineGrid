# Lifeline Grid — Font Self-Hosting & Optimisation Audit

**Date:** 2026-12-31

---

## 1. Existing Font Architecture Verified

- **Already self-hosted:** `@fontsource-variable/inter` (scoped strictly to forms/inputs in `frontend/src/styles/index.css`).
- **Currently loaded via Google Fonts (`frontend/index.html`):**
  - `DM Sans` (`400`, `500`, `600`, `700`, italic `400`) — primary UI sans
  - `Manrope` (`600`, `700`, `800`) — display headings
  - `IBM Plex Mono` (`400`, `500`, `600`) — IDs, telemetry, badges
- **Not installed locally:** `@fontsource-variable/dm-sans`, `@fontsource-variable/manrope`, and `@fontsource/ibm-plex-mono` are not present in `node_modules/`.
- **Earlier live experiment (Prompt 3.3):** Delaying Google Fonts via `media="print"` raised mobile CLS (`0.0271 → 0.2654`) and was cleanly reverted to synchronous `preconnect` + `display=swap`.

## 2. Recommended Operator Action (Honest Status)

To eliminate external Google Fonts requests and font-swap CLS completely without introducing unapproved packages, approve installing:
- `@fontsource-variable/dm-sans`
- `@fontsource-variable/manrope`
- `@fontsource/ibm-plex-mono`

Then import them in `frontend/src/main.tsx` and remove the Google Fonts `<link>` tags from `frontend/index.html`.
