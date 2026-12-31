# Lifeline Grid — Project FAQ Browser History & Fallback Validation

## Safe Fallback Rules (`safe-return-navigation.ts`)
- **Allowed internal return pathnames:** `/`, `/public-stats`, `/family-status`, `/intake`, `/style-guide`, `/login`.
- **Preserved hashes:** Validated strictly against `/^#[a-z0-9-]+$/i`.
- **Blocked targets (safely fall back to `/` — `"Back to Lifeline Grid"`):**
  - External URLs (`https://evil.example`, `http://evil.example`)
  - Protocol-relative URLs (`//evil.example`)
  - Backslash tricks (`/\evil.example`), control characters, `javascript:` URIs
  - Self-loops (`/trust`, `/trust#faq`)
  - Unknown paths or missing/malformed `location.state`

## Live Verified Results (`task-14244`)
- `/#contact` → footer `Trust & FAQ` → `trust-back-link` = `"Back to Lifeline Grid"` (`/#contact`) → clicking returns to `http://127.0.0.1:5173/#contact`.
- `/public-stats` → footer `Trust & FAQ` → `trust-back-link` = `"Back to Public Stats"` (`/public-stats`).
- Direct `/trust` + hard refresh → `trust-back-link` = `"Back to Lifeline Grid"` (`/`).
- Browser `goBack()` → `/trust`; `goForward()` → `/`.
