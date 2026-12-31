# 14 — Final Defect Register

| ID | Description | Status |
|---|---|---|
| `HAVEN-AVATAR` | Missing `haven-avatar.png` (`HV` fallback) | **CLOSED** (`512×512` PNG + `15 KB` WebP integrated & verified live) |
| `PA-LANG` | Punjabi (`pa`/`pa-IN`/`PA`) present in 6 AI chatbots | **CLOSED** (removed; only `EN | HI` active) |
| `DEF-07` | `Project FAQ` pill overlapped footer tagline at `1440px` | **CLOSED** (`lg:pr-36`; `gapPx: 86`, `overlaps: false`) |
| `AMB-CLS` | `/ambulance` post-mount CLS `0.4116` | **CLOSED** (live re-measure `totalCls: 0`, `shifts: []`) |
| `HOVER-LAG` | `HyperText` hover scramble & `68px` layout jump | **CLOSED** (`triggerOnHover = false`; `0` mutations, `0` CLS) |
| `DEF-01`..`05` | Hero clipping, heading wording, tablet wrap, faux-bold, duplicate CSS fallbacks | **CLOSED** (previous stage, guarded by tests) |
| `DEF-06` | Commercial **Spanik** `.woff2` webfont file | **BLOCKED (owner licence)** (`Manrope` fallback active) |
| `DEF-08` | Admin 5th KPI card label truncates `"Platform Service H..."` at `1440px` | **OPEN (Low)** |
| `FONTSOURCE` | `@fontsource` self-hosting for `DM Sans`, `Manrope`, `IBM Plex Mono` | **OPEN (awaiting npm install approval)** |
