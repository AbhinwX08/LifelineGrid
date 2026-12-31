# Lifeline Grid — Advanced Typography Scale & Token System

**Files Updated:** `frontend/src/styles/tokens.css`, `frontend/src/styles/index.css`  
**Status:** **`PASS`**

## 1. Font Family Tokens
| Token | Value | Role |
|---|---|---|
| `--font-display-signature` | `'Spanik', var(--font-display)` | Selective hero & major editorial display headings only |
| `--font-display` | `'Manrope', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | Standard headings & fallback for signature slot |
| `--font-sans` | `'DM Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | Primary interface, body copy, navigation, chat messages |
| `--font-mono` | `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace` | IDs, KPIs, tabular operational metrics, metadata |
| `--font-form` | `'Inter Variable', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | Self-hosted WOFF2 scoped strictly to forms & inputs |

## 2. Fluid Size, Weight, Leading & Measure Tokens
| Token | Value | Range / Purpose |
|---|---|---|
| `--text-display-hero` | `clamp(2.25rem, 1.45rem + 3vw, 3.65rem)` | `36px → 58px` |
| `--text-display-section` | `clamp(1.625rem, 1.3rem + 1.1vw, 2.25rem)` | `26px → 36px` |
| `--text-h1` | `clamp(1.6875rem, 1.35rem + 1vw, 2.25rem)` | `27px → 36px` |
| `--text-h2` | `clamp(1.3125rem, 1.15rem + 0.55vw, 1.5625rem)` | `21px → 25px` |
| `--text-h3` | `clamp(1.0625rem, 1rem + 0.25vw, 1.1875rem)` | `17px → 19px` |
| `--text-h4` | `clamp(0.9375rem, 0.9rem + 0.15vw, 1rem)` | `15px → 16px` |
| `--text-body` | `clamp(0.9375rem, 0.9rem + 0.15vw, 1rem)` | `15px → 16px` |
| `--text-body-sm` | `0.84375rem` | `13.5px` |
| `--text-nav` | `0.8125rem` | `13px` |
| `--text-button` | `0.875rem` | `14px` |
| `--text-label` | `0.78125rem` | `12.5px` |
| `--text-caption` | `0.75rem` | `12px` |
| `--text-meta` | `0.71875rem` | `11.5px` |
| `--text-kpi` | `clamp(1.8125rem, 1.55rem + 0.8vw, 2.25rem)` | `29px → 36px` (`tabular-nums`) |
| `--text-id` | `clamp(0.75rem, 0.72rem + 0.12vw, 0.875rem)` | `12px → 14px` (`tabular-nums`) |

Reading measures: `--measure-heading: 22ch`, `--measure-subheading: 58ch`, `--measure-body: 68ch`.  
Weights matched strictly to loaded faces: `400`, `500`, `600`, `700`, `800`.

## 3. Utility Classes Added (`frontend/src/styles/index.css`)
`.type-display-signature`, `.type-hero`, `.type-hero-sub`, `.type-h1`/`.type-page-title`, `.type-h2`/`.type-section`, `.type-h3`/`.type-card-title`, `.type-h4`, `.type-body`, `.type-body-muted`, `.type-nav`, `.type-button`, `.type-label`, `.type-caption`, `.type-meta`, `.type-kpi`, `.type-id`.
