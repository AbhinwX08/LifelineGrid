# Lifeline Grid — Master Design System

> Authoritative design system for the Lifeline Grid emergency response & hospital coordination platform.
> Synthesizes high-legibility accessibility guidance (`ui-ux-pro-max`) with a restrained emergency operations command visual language.

## 1. Visual Direction

**Modern Emergency Operations Command System** — calm, authoritative, clinical, and high-contrast. Designed for rapid comprehension under high-stress operational conditions.

### Explicit Anti-Patterns (Prohibited)
- Excessive gradients, neon glows, or decorative radial orbs
- Purple/black "generic AI" color themes
- Unnecessary glassmorphism or heavy drop shadows
- Rainbow palettes or low-contrast muted text
- Emoji-based interface icons (always use crisp vector SVG icons via `lucide-react`)
- Fake testimonials, fabricated live metrics, or vanity three-card grids
- Inconsistent corner radii or excessively pill-shaped containers

## 2. Color Tokens

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--color-navy` | `#101D2B` | Primary dark command surface / header / hero anchor |
| `--color-slate` | `#1A2B3B` | Secondary dark surface / elevated dark panel |
| `--color-surface-border-dark` | `#2B3F52` | Hairline divider on dark surfaces |
| `--color-offwhite` | `#F4F6F5` | Primary light application background |
| `--color-surface` | `#FFFFFF` | Light card / panel surface |
| `--color-border` | `#D4DCE0` | Crisp structural border on light surfaces |
| `--color-ink` | `#101D2B` | Primary body text on light (high contrast >15:1) |
| `--color-ink-muted` | `#445668` | Secondary body text on light (contrast >7:1) |
| `--color-coral` | `#F05B4F` | Emergency alert / critical priority / primary action accent |
| `--color-coral-hover` | `#D9493D` | Hover/active state for emergency coral |
| `--color-teal` | `#20A695` | Operational healthy / active / accepted status |
| `--color-teal-dark` | `#167A6D` | High-contrast teal text on light surfaces (>5:1) |
| `--color-amber` | `#E9AD4C` | Warning / pending / degraded / simulation badge |
| `--color-amber-dark` | `#8F5E10` | High-contrast amber text on light surfaces (>5:1) |

> **Accessibility Rule**: Never convey status by color alone. Always pair color indicators with text labels and/or vector icons (`aria-hidden="true"` when decorative beside visible text).

## 3. Typography

- **Primary Sans**: `Atkinson Hyperlegible`, system-ui, `-apple-system`, sans-serif (selected via `ui-ux-pro-max` for WCAG/healthcare legibility)
- **Monospace / Telemetry**: `JetBrains Mono`, ui-monospace, monospace (used strictly for coordinates, request IDs, referral tokens, API paths, and timestamps)
- **Tabular Numerals**: Apply `font-variant-numeric: tabular-nums` to all metrics, timers, ETAs, and numeric columns.

## 4. Spacing, Radii & Elevation

- **Base Grid**: 4px / 8px structural rhythm (`4`, `8`, `12`, `16`, `24`, `32`, `48`, `64`).
- **Corner Radii**: Restrained and consistent — `4px` (`--radius-sm`) for badges/inputs/code blocks, `6px` (`--radius-md`) for buttons/controls, `8px` (`--radius-lg`) for structural panels/cards.
- **Elevation**: Flat architectural borders (`1px solid`) rather than heavy box shadows. Subtle shadow reserved only for floating map overlays and modals.

## 5. Motion & Accessibility

- Subtle, purposeful state transitions (`150ms`–`220ms` ease-out). No decorative looping animations.
- Mandatory `@media (prefers-reduced-motion: reduce)` override suppressing transitions and animations.
- Visible keyboard focus ring: `2px solid` high-contrast outline with `2px` offset.
- Responsive breakpoints verified across `375px` (mobile), `768px` (tablet), `1024px` (laptop), and `1440px+` (desktop).
