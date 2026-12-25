# PROMPT 13B — LIFELINE GRID
## Reference-Inspired Website Art Direction, Visual Identity & Complete Design Blueprint

**Date:** 2026-12-25
**Status:** **`BLUEPRINT_READY_FOR_13C_APPROVAL`** (no application or backend code modified in Prompt 13B; live preview servers remain running untouched at `http://localhost:5173/`).
**Reference Note:** No image binary was attached in this message turn; art direction strictly follows all 15 visual characteristics described in the Prompt 13B brief.

---

## 1. Written Visual Design Specification

**Creative Direction:** *Bright clinical elegance + modern technology + connected emergency-response network.*

The public-facing Lifeline Grid website moves from a dark-navy hero box to a **bright, airy, pale-aqua and white atmosphere** (`#EAF8F7` → `#FFFFFF`), using **Brand Navy (`#172A40`)** for confident headings, navigation, and selected contrast sections, and **Brand Teal (`#00A99D` / `#23C7B7`)** for emphasis, primary actions, connecting lines, and the central pulse emblem.

### Core Visual Principles
1. Bright white and pale-aqua primary atmosphere (never an all-dark dashboard).
2. Bold, tight `Manrope` navy hero typography with surgical teal emphasis on **"Emergency"**.
3. Crisp, vector-based **6-node interconnected network illustration** in the hero right column surrounding a prominent central teal heartbeat/pulse circle.
4. Soft translucent aqua background forms + organic curved wave transitioning cleanly into the white content below.
5. Three truthful, icon-led platform highlights at the bottom of the hero (zero invented SLAs/metrics).
6. Generous whitespace, thin neutral borders (`#DCE3E8`), restrained shadows, zero purple gradients, zero emoji icons.

---

## 2. Exact Colour Tokens (+ WCAG 2.2 AA Contrast Verification Notes)

### Brand & Surface Tokens
| Token | Hex | Intended Application |
|---|---|---|
| `--brand-midnight` | `#101C2C` | High-contrast dark footer / dark ink option |
| `--brand-navy` | `#172A40` | Main headings, wordmark, dark contrast sections |
| `--brand-deep-blue` | `#203C56` | Secondary dark surfaces & borders |
| `--brand-teal` | `#00A99D` | Primary brand accent, icon strokes, wave tint, headline highlight |
| `--brand-bright-teal` | `#23C7B7` | Hover highlights, active node rings, focus ring |
| `--brand-pale-teal` | `#DDF5F1` | Soft accent surfaces & icon halos |
| `--aqua-bg` | `#EAF8F7` | Hero atmosphere background |
| `--soft-aqua` | `#D9F2F1` | Translucent circular/organic decorative shapes |
| `--brand-ivory` | `#F7F8F5` | Neutral alternating page band background |
| `--brand-white` | `#FFFFFF` | Cards, navigation dropdowns, participant nodes |

### Supporting Neutral Tokens
| Token | Hex | Contrast Note |
|---|---|---|
| `--text-primary` | `#172332` | `14.89:1` on `#F7F8F5` (PASS AAA) |
| `--text-secondary` | `#526273` | `6.26:1` on `#FFFFFF` (PASS AA) |
| `--text-muted` | `#738293` (spec) / `#5A6A7B` (AA text fallback) | `#738293` is `3.93:1` on white — reserve `#738293` for decorative/large text and `#5A6A7B` (`5.21:1`) for small readable metadata |
| `--border-default` | `#DCE3E8` | Standard hairline borders |
| `--border-strong` | `#B9C6CF` | Emphasized dividers & hover borders |
| `--surface-subtle` | `#EEF2F3` | Secondary light fills |

### Button Contrast Note (WCAG 2.2 AA Transparency)
- Prompt 13B specifies Brand Teal `#00A99D` with white text for primary buttons. Mathematically, `#FFFFFF` on `#00A99D` is **`2.93:1`** (below WCAG `4.5:1` for 15px normal text).
- **Recommended accessible implementation options for Prompt 13C approval:**
  - **Option A (Closest Visual Match + Passes AA):** Deep Brand Teal `#077D73` background + `#FFFFFF` white text (**`5.01:1` PASS AA**), keeping `#00A99D` for decorative wave/rings/icon strokes/large display headline accent (`>=3:1` large text!).
  - **Option B (Exact `#00A99D` Fill + Passes AA):** `#00A99D` background + `#101C2C` Brand Midnight text (**`5.85:1` PASS AA**).

---

## 3. Typography Tokens

- **Display / Headings:** `Manrope` (`700–800`), tight tracking (`-0.03em` hero, `-0.02em` sections). Fallback: `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`.
- **Body / Navigation / Buttons:** `DM Sans` (`400–600`). Fallback: same system stack.
- **Identifiers / Structured Numbers:** `IBM Plex Mono` (`400–600`, `tabular-nums`, used sparingly).

| Role | Desktop (`≥1280px`) | Tablet (`768px`) | Mobile (`375px`) | CSS `clamp()` |
|---|---:|---:|---:|---|
| Hero title | `64px` | `52px` | `38px` | `clamp(2.375rem, 1.5rem + 3.2vw, 4rem)` |
| Hero paragraph | `19px` | `18px` | `16px` | `clamp(1rem, 0.92rem + 0.3vw, 1.1875rem)` |
| Section title | `42px` | `36px` | `30px` | `clamp(1.875rem, 1.45rem + 1.4vw, 2.625rem)` |
| Section subtitle | `18px` | `17px` | `16px` | `clamp(1rem, 0.94rem + 0.25vw, 1.125rem)` |
| Feature title | `22px` | `21px` | `19px` | `clamp(1.1875rem, 1.08rem + 0.3vw, 1.375rem)` |
| Feature description | `16px` | `15px` | `15px` | `clamp(0.9375rem, 0.9rem + 0.15vw, 1rem)` |
| Navigation / Button | `14–15px` | `14–15px` | `14–15px` | fixed legible sizes |
| Metadata / IDs | `12–13px` | `12px` | `12px` | never below `12px` |

---

## 4. Spacing & Layout Tokens

- Container max-width: `1200px` (`max-w-7xl` / `px-6 lg:px-10`).
- Vertical section rhythm: `80px–96px` desktop, `56px–64px` tablet, `48px` mobile.
- Base spacing scale: `4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 / 80px`.
- Hero grid: Desktop `grid-cols-12` (`5`–`6` cols left typography, `6`–`7` cols right connected network illustration); Mobile single-column stacked with recomposed readable node grid.

---

## 5. Button Styles

- **Primary (`Get Started →`):** Rounded rectangle (`10px` radius), padding `13px 26px`, filled teal (AA option A `#077D73` white text or option B `#00A99D` midnight text), subtle lift on hover, visible `2px` focus ring.
- **Secondary (`Explore Features`):** Transparent/white surface, `1.5px solid #00A99D` border, `#172A40` / `#077D73` text, soft `#DDF5F1` wash on hover.
- **Navigation Sign In:** Compact rounded button (`8px` radius), right-aligned, matches primary teal or crisp navy outline.
- **Emergency Call Actions (`112` / `108`):** Visually distinct, prominent utility bar/links — never blended into marketing CTAs or implying replacement.

---

## 6. Navigation Blueprint (Zero Dead Links)

**Left:** Refined **Lifeline Grid** logo (rounded teal/navy 4-node pulse SVG symbol + `Manrope` wordmark).
**Centre (Desktop, dropdown chevron indicators):**
- **Solutions** → `#emergency-intake`, `#trustnet`, `#eligibility-engine`, `#hospital-loop`, `#mission-coordination`
- **Workspaces** → `/patient`, `/dispatcher`, `/ambulance`, `/hospital`, `/clinician`, `/admin`
- **Insights** → `#how-it-works`, `#capabilities`, `/style-guide`, `/family-status`
- **About** → `#about-platform`, `/intake`, `/#emergency-notice`

**Right:** `Sign In` button (`/login`, or `Open Workspace` when authenticated).
**Dropdown Surface:** White `#FFFFFF`, `1px solid #DCE3E8`, `12px` radius, soft shadow `0 12px 32px rgba(16,28,44,0.10)`, Escape/click-outside dismissal, full keyboard navigation.
**Mobile (`<1024px`):** Clean hamburger button opening full-width slide-down drawer grouping all links + prominent `Sign In` and `112`/`108` emergency notice.

---

## 7. Hero Section Specification

- **Left Column:**
  - Eyebrow badge (optional subtle pale-teal pill): `Tricity Emergency Coordination Prototype · Synthetic Data`
  - Headline (`Manrope` 800, tight `1.08` line-height):
    - `A Smarter` (`#172A40`)
    - **`Emergency`** (`#00A99D`)
    - `Response Network` (`#172A40`)
  - Supporting copy (`DM Sans`, `#526273`): *"From the first alert to final handover — all in one connected emergency-response platform."*
  - CTAs: **`Get Started →`** (`/intake`) + **`Explore Features`** (`#how-it-works`).
- **Right Column:** Connected 6-node vector illustration (see Section 8).
- **Bottom Transition:** Soft translucent aqua radial glow + **2-layer organic SVG wave** curving cleanly into the bright white section below.
- **Highlight Row (3 truthful items, zero fake metrics):**
  1. **Connected Coordination** — *"One platform connecting the response."*
  2. **Operational Visibility** — *"Critical decisions and mission progress made visible."*
  3. **Evidence-Based Trust** — *"Transparent verification and auditable activity."*

---

## 8. Connected-Network Illustration Specification (Original Vector SVG)

- **ViewBox:** `560 × 460` (sharp at all DPIs).
- **Center (`280, 230`):** Large circular teal hub (`r=60px`) with subtle pale-aqua outer halo (`r=86px`), inner radial highlight, and crisp white **heartbeat/pulse line + cross** vector icon.
- **Orbit Ring:** Dashed delicate circle (`r=168px`, `stroke: rgba(0,169,157,0.22)`).
- **Six Radial Spokes + Small Anchor Dots** (`stroke: #00A99D`, opacity `0.45`, dot `r=3.5px`).
- **Six Surrounding White Rounded Nodes** (`rx=14px`, `#FFFFFF`, `1px solid #DCE3E8`, soft shadow, Lucide-style outline icon + `DM Sans` 600 label):
  1. Top (`280, 56`) — **Patients**
  2. Top-Right (`432, 144`) — **Dispatchers**
  3. Bottom-Right (`432, 316`) — **Ambulance Crews**
  4. Bottom (`280, 404`) — **Hospitals**
  5. Bottom-Left (`128, 316`) — **Clinicians**
  6. Top-Left (`128, 144`) — **Administrators**
- **Mobile Recomposition (`<640px`):** Central compact teal pulse header above a clean `2 × 3` grid of white participant cards connected by subtle teal stems — zero tiny unreadable labels!

---

## 9. Responsive Layout Specification

| Breakpoint | Navigation | Hero Layout | Highlight Row | Network Illustration |
|---|---|---|---|---|
| `1440px` / `1280px` | Full horizontal bar + dropdowns | 2-col (`46%` / `54%`) | 3-col horizontal | Full radial SVG (`560×460`) |
| `768px` (Tablet) | Compact bar / drawer toggle | Stacked balanced 2-row | 3-col compact | Scaled radial SVG (`max-w-[460px]`) |
| `375px` (Mobile) | Logo + menu drawer + Sign In | Stacked text-first | Single column | Central hub + readable `2×3` node grid |

---

## 10. Public Website Page & Section Inventory

1. **Top Navigation Bar** (bright white/translucent aqua, Solutions/Workspaces/Insights/About + Sign In)
2. **Pale-Aqua Hero + Connected 6-Node Network + Organic Wave + 3 Truthful Highlights**
3. **Official Emergency Call Strip (`112` / `108`)** — clean, separate, prominent
4. **How It Works (Full-Width White):** 5-stage Care Mission timeline (`Intake → TRUSTNET → Eligibility → Hospital Loop → Handover`)
5. **Platform Capabilities (Alternating Pale-Ivory `#F7F8F5`):** Editorial icon + text grid (no boxy grey clutter)
6. **Live Platform Health (White):** Real `GET /api/v1/health/ready` status band (preserving transparency)
7. **Six Role Workspaces (Pale-Aqua `#EAF8F7` band):** Clean elevated white cards linking directly to `/patient`, `/dispatcher`, `/ambulance`, `/hospital`, `/clinician`, `/admin`
8. **Tricity Operations Map Preview (Brand Navy `#172A40` contrast band):** Public-safe introduction + button to `/dispatcher`
9. **Footer (Brand Midnight `#101C2C`):** Logo, real links (`/intake`, `/family-status`, `/style-guide`, `/login`), emergency disclaimer, prototype metadata

---

## 11. Reusable Component Inventory (Prompt 13C Targets)

- `BrandLogo.tsx` (navy + teal symbol + `Manrope` wordmark; supports `light` and `dark` variants)
- `PublicNavbar.tsx` (dropdown menus, keyboard Esc/Tab, mobile drawer)
- `HeroNetworkIllustration.tsx` (desktop radial SVG + mobile `2×3` connected card grid)
- `OrganicWaveDivider.tsx` (reusable SVG curved section transition)
- `HighlightTrio.tsx` (3 truthful capability pillars)
- `EmergencyCallStrip.tsx` (separate prominent `112` / `108` call strip)
- Existing primitives reused: `StatusBadge`, `KpiCard`, `SectionHeader`, `EmptyState`, `ErrorBanner`, `DataBarChart`

---

## 12. Interaction & Motion Guidelines

- Smooth, restrained transitions (`150–240ms cubic-bezier(0.22, 1, 0.36, 1)`).
- Subtle hover lift (`translateY(-2px)`) on participant nodes and workspace cards.
- Dropdown menus fade/slide `6px` with zero jitter.
- **No continuous flashing, pulsing beacons, or distracting parallax.**
- Strict `@media (prefers-reduced-motion: reduce)` disablement globally.

---

## 13. Accessibility Considerations

- Semantic landmarks (`<header>`, `<nav aria-label>`, `<main>`, `<section aria-labelledby>`, `<footer>`).
- Dropdown triggers expose `aria-expanded`, `aria-haspopup="menu"`, keyboard arrow/Escape handling.
- Network SVG marked `role="img"` with full descriptive `aria-label` (plus mobile/screen-reader readable list labels).
- Every operational status combines icon + text + semantic colour.
- Contrast verified mathematically against WCAG 2.2 AA (see Section 2 button & muted text notes!).
- High-visibility `2px solid #23C7B7` / `#00A99D` focus ring on all interactive controls.

---

## Visual Mockup File
Open [lifeline-grid-hero-mockup.html](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/design/prompt-13b/lifeline-grid-hero-mockup.html) in any browser to preview both the **Desktop (`1440px`)** and **Mobile (`375px`)** pale-aqua hero compositions side by side.
