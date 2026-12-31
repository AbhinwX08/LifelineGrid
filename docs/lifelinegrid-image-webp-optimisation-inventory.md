# Lifeline Grid — WebP Image Optimisation Inventory

## Summary
Seven high-resolution PNG brand and AI assistant avatar assets were converted to WebP using **Python Pillow 12.0.0** (`method=6`, preserving alpha transparency where present), reducing total asset weight from **`3,256.3 KB` to `398.9 KB` (`-87.7%`)**.

All seven original `.png` files were preserved untouched for backward compatibility, test contract preservation, and older browser fallback.

## Conversion Inventory

| Asset | Format / Dimensions | Original PNG | Optimised WebP | Savings |
|---|---|---:|---:|---:|
| `lifeline-grid-lockup-official` | RGBA `2000×2000` | `1,121.8 KB` | `221.2 KB` | **`-80.3%`** |
| `lifeline-grid-emblem` | RGBA `960×960` | `483.3 KB` | `97.2 KB` | **`-79.9%`** |
| `mira-avatar` | RGB `512×512` | `368.2 KB` | `24.5 KB` | **`-93.3%`** |
| `vector-avatar` | RGB `512×512` | `318.5 KB` | `13.6 KB` | **`-95.7%`** |
| `relay-avatar` | RGB `512×512` | `325.8 KB` | `14.1 KB` | **`-95.7%`** |
| `clarity-avatar` | RGB `512×512` | `319.2 KB` | `13.6 KB` | **`-95.7%`** |
| `sentinel-avatar` | RGB `512×512` | `319.3 KB` | `14.7 KB` | **`-95.4%`** |
| **Total (7 assets)** | — | **`3,256.3 KB`** | **`398.9 KB`** | **`-87.7%`** |

## Frontend Delivery Strategy
Wrapped `<img>` elements in `<picture><source type="image/webp" /><img src="...png" ... /></picture>` inside:
- `frontend/src/components/shared/LifelineLogo.tsx`
- `frontend/src/components/public/AboutLifelineSection.tsx`
- `frontend/src/components/shared/AssistantAvatar.tsx`
- `frontend/src/components/shared/ChatbotHeroStage.tsx`

This guarantees:
1. Modern browsers download the WebP asset automatically.
2. Original `.png` URLs remain intact for fallback and contract tests (`prompt15-avatar-voice.test.ts`, backend `assistant-registry.ts`).
3. Live verification on the landing page confirmed `hasWebpLogo: true`.

## Limitations
- `cwebp` CLI is not installed in this environment; Python Pillow 12.0.0 was used instead and handled RGBA cleanly.
- `haven-avatar.png` does not exist in the repository; the existing `HV` monogram fallback remains intentionally active (no substitute image generated).
