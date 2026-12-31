# Lifeline Grid — Official Font & Typography Specification

| Role | Token | Family | Loaded Weights | Delivery | Status |
|---|---|---|---|---|---|
| Signature Display | `--font-display-signature` | `'Spanik', var(--font-display)` | *(pending licence)* | Ready at `/public/fonts/spanik/` | **BLOCKED (asset)** |
| Standard Display / Fallback | `--font-display` | `Manrope` | `600, 700, 800` | Google Fonts WOFF2 (`24,436 B`) | **PASS** |
| Primary Interface / Body | `--font-sans` | `DM Sans` | `400, 500, 600, 700`, italic `400` | Google Fonts WOFF2 (`62,556 B`) | **PASS** |
| Technical / Numeric / IDs | `--font-mono` | `IBM Plex Mono` | `400, 500, 600` | Google Fonts WOFF2 (`20,124 B`) | **PASS** |
| Application Forms | `--font-form` | `Inter Variable` | Variable (`wght`) | **Self-hosted WOFF2** (`49,084 B`) | **PASS** |

## Usage Governance Table
| Element | Font Role | Rules |
|---|---|---|
| Landing hero `<h1>` & 3 major display headings | Spanik display slot (`Manrope` fallback) | Selective only; balanced wrapping; zero clipping |
| Standard headings (`h1`–`h4`, card titles) | `Manrope` (`--font-display`) | Operational clarity over decoration |
| Paragraphs, nav, buttons, chatbot messages | `DM Sans` (`--font-sans`) | Comfortable reading; `13.5px` chat composer |
| Mission IDs, KPIs, timestamps, metadata | `IBM Plex Mono` (`--font-mono`) | `tabular-nums`; native weights `400–600` only |
| Form labels, inputs, textareas (non-chat) | `Inter Variable` (`--font-form`) | Self-hosted WOFF2 |

**Spanik Licensing Record:** Designed by Typeberry (Annas Alam Yahya, Bagus Arya Kirana, Michola Putra Siswandi). Publicly available downloads are personal-use/demo only; commercial webfont embedding requires a valid licence. Zero unlicensed files are bundled.
