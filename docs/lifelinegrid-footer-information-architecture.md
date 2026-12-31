# Lifeline Grid — Footer Information Architecture

## Summary
`PublicFooter.tsx` was decoupled from hardcoded local link arrays and restructured to consume the centralised `PUBLIC_FOOTER_COLUMNS` exported by `frontend/src/components/public/public-nav.ts`.

## Problems Fixed
1. **Duplicate destination removed:** `"How It Works"` and `"Platform Features"` previously both linked to `/#ecosystem`.
2. **Missing primary sections restored:** Added `/#home` (replacing ambiguous `/`), `/#impact`, `/#about`, and `/#technology`.
3. **Clearer grouping & ordering:** Demoted internal `/style-guide` (renamed clearly to `"Design System"`) to the end of `Public & Resources` so user-facing destinations appear first.
4. **Single source of truth:** Eliminated duplicated route definitions across header and footer.

## Resulting Footer Structure (4 Columns, `18` Unique Navigation Links)

| Column | Links |
|---|---|
| **Platform** | Home (`/#home`), Ecosystem (`/#ecosystem`), Impact & Scale (`/#impact`), Future Scope (`/#future-scope`), About Us (`/#about`), Technology (`/#technology`) |
| **Workspaces** | Patient (`/login?workspace=PATIENT`), Dispatcher (`/login?workspace=DISPATCHER`), Ambulance Crew (`/login?workspace=AMBULANCE`), Hospital (`/login?workspace=HOSPITAL`), Clinician (`/login?workspace=CLINICIAN`), Admin (`/login?workspace=ADMIN`) |
| **Public & Resources** | Family Status (`/family-status`), Public Stats (`/public-stats`), Trust & FAQ (`/trust`), TrustNet States (`/#trustnet`), Contact (`/#contact`), Design System (`/style-guide`) |
| **Legal & Notice** | Prototype disclaimer (does not replace 112 / 108) and honest pending Privacy Policy / Terms notice. |

## Preserved Safeguards
- Top action bar retains conventional high-contrast **Emergency 112 / 108** (`tel:112`) and **Emergency Intake** (`/intake`) links (never animated `FlipLink`s).
- Zero fabricated addresses, emails, phone numbers, partnerships, or legal policy links.
- `FlipLink` preserves accessible labels via `sr-only` and hides decorative animated layers with `aria-hidden="true"`.

## Verification
- Unit test `tests/frontend/public-nav-architecture.test.ts` confirms **`0` duplicate URLs** across all columns and full coverage of all 6 primary sections, Future Scope, TrustNet, and all 6 workspace routes.
- Live Playwright audit confirmed `footerNavLinkCount: 18` and `footerDuplicates: 0` across desktop, laptop, tablet, and mobile.
