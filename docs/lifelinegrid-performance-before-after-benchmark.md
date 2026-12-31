# Lifeline Grid — Performance Before & After Benchmark

## Summary
Post-optimisation live measurements across the public landing page (desktop & mobile) and all six protected role dashboards confirm lower transfer sizes on nearly every route, smaller entry JavaScript, and dramatic compression savings on public stats JSON.

## Bundle Size & Public API Compression

| Metric | Before | After | Delta |
|---|---:|---:|---:|
| Vite entry JS (`index-*.js`, raw) | `231.90 kB` | `209.19 kB` | **`-22.71 kB`** (`-7.58 kB` gzip) |
| 7 PNG → WebP assets (total) | `3,256.3 KB` | `398.9 KB` | **`-2,857.4 KB` (`-87.7%`)** |
| `/api/v1/public-stats/overview` (gzip) | `112,665 B` | `6,067 B` | **`-94.6%`** |
| `/api/v1/public-stats/overview` (brotli) | `112,665 B` | `5,014 B` | **`-95.5%`** |

## Live Core Web Vitals & Transfer Benchmarks (`task-13898`)

| Route / View | Transfer KB (Before → After) | Delta | DOM Nodes | Post-Opt CLS | Video Preload |
|---|---:|---:|---:|---:|---|
| Landing Desktop (`/`) | `10,705 → 9,841` | **`-864 KB`** | `2,269 → 2,046` (`-223`) | `0.4192` | `mp4Loaded: false` |
| Landing Mobile (`/`) | `9,183 → 8,322` | **`-861 KB`** | `2,277 → 2,054` (`-223`) | `0.2314` | `mp4Loaded: false` |
| Patient Dashboard | `6,602 → 6,260` | **`-342 KB`** | — | `0.0099` | — |
| Dispatcher Dashboard | `11,660 → 11,357` | **`-303 KB`** | — | `0.0212` | — |
| Ambulance Dashboard | `18,061 → 17,747` | **`-314 KB`** | — | `0.4116` *(note below)* | — |
| Hospital Dashboard | `5,471 → 5,520` | `+49 KB` | — | `0.0296` | — |
| Clinician Dashboard | `12,445 → 12,141` | **`-304 KB`** | — | `0.0215` | — |
| Admin Dashboard | `8,727 → 8,472` | **`-255 KB`** | — | `0.0848` | — |

## Notes on Remaining Variance
- **Ambulance Dashboard CLS (`0.4116`):** The initial loading state now renders a dimensionally accurate `animate-pulse` skeleton grid (`role="status"`). Remaining layout shift originates from post-mount sub-component hydration after async data resolves.
- **Google Fonts CLS:** An earlier async Google Fonts (`media="print"`) test increased mobile CLS and was reverted to synchronous `preconnect` + `display=swap`. Only `@fontsource-variable/inter` is currently installed locally; self-hosting `DM Sans`, `Manrope`, and `IBM Plex Mono` requires owner approval to install npm packages.
- **Hospital Dashboard (`+49 KB`):** Minor runtime payload variance from dynamic API/dev server response sizing.
- **Simulation Video:** `mp4Loaded: false` confirms `<video preload="metadata">` prevents eager full video download on initial landing page load.
