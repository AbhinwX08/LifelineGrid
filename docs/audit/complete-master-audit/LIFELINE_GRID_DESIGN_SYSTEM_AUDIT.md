# LIFELINE_GRID_DESIGN_SYSTEM_AUDIT

## 1. Colour Inventory & Token Consolidation (`VERIFIED`)

Live scan of `frontend/src/` (`#[0-9a-fA-F]{6}` occurrences across `138` files):

| Hex | Count | Origin | Alignment to `tokens.css` |
|---|---:|---|---|
| `#eaf7fc` | `335` | Dark ops headings/text | Hardcoded dark-surface variant (candidate for `--ops-text-primary`) |
| `#17445b` | `277` | Dark ops card borders | Hardcoded dark-border variant (candidate for `--ops-border`) |
| `#27e8f2` | `255` | Dark ops electric cyan accent | Near-match to `--brand-bright-teal` (`#23c7b7`) — **mild drift (`LG-015`)** |
| `#96b3c4` | `232` | Dark ops muted text | Candidate for `--ops-text-muted` |
| `#a9c2d0` | `122` | Dark ops secondary text | Candidate for `--ops-text-secondary` |
| `#00c99a` | `113` | Verified/healthy semantic green | Justified semantic accent |
| `#23c7b7` | `108` | **Approved Brand Bright Teal** | `ALIGNED` |
| `#ffb547` | `107` | Warning/simulated/stale amber | Justified semantic warning |
| `#077d73` | `107` | **Approved Brand Deep Teal** | `ALIGNED` |
| `#ff4d61` | `97` | Critical/emergency red | Justified semantic critical |
| `#00a99d` | `58` | **Approved Brand Teal** | `ALIGNED` |
| `#ddf5f1` | `42` | **Approved Brand Pale Teal** | `ALIGNED` |
| `#101c2c` | `41` | **Approved Brand Midnight** | `ALIGNED` |
| `#172a40` | `34` | **Approved Brand Navy** | `ALIGNED` |
| `#ffffff` | `32` | **Approved Brand White** | `ALIGNED` |

**Assessment:** Status semantics consistently pair color + icon + text (never color alone). Hardcoded hex counts reflect rapid per-dashboard styling against visual references and should be promoted into centralized `--ops-*` variables (`LG-015`) during a future cleanup pass.

## 2. Typography (`VERIFIED`)

- **Fonts loaded (`frontend/index.html`):** Google Fonts CDN — `Manrope` (`600, 700, 800`), `DM Sans` (`400, 500, 600, 700`), `IBM Plex Mono` (`400, 500, 600`).
- **Token mapping (`tokens.css`):** `--font-display`, `--font-sans`, `--font-mono` match the approved pairing cleanly.
- **Note:** Google Fonts loads from `fonts.googleapis.com` (offline fallback falls back to `system-ui`). Self-hosting WOFF2 files can be considered for strict air-gapped deployments.

## 3. Images, Media & Assets (`VERIFIED`)

| Asset | Size | Where Used | Alt / Optimization Finding |
|---|---:|---|---|
| `frontend/public/assets/dispatcher/ambulance-3d.jpg` | **`418 KB`** | Landing, Scroll Story, Dispatcher | Uncompressed JPEG (`LG-016` → convert to WebP) |
| `frontend/public/assets/dispatcher/dark-city-map.jpg` | **`617 KB`** | Landing, Scroll Story, Dispatcher Map fallback | Uncompressed JPEG (`LG-016` → convert to WebP) |
| `frontend/public/assets/patient/hero-hospital.jpg` | **`480 KB`** | Landing, Scroll Story, Patient Hero | Uncompressed JPEG (`LG-016` → convert to WebP) |
| `frontend/public/assets/patient/hospital-thumb.jpg` | **`690 KB`** | Landing, Scroll Story, Patient Hospital card | Uncompressed JPEG (`LG-016` → convert to WebP) |
| `SkateDeckRail` inline SVG data-URIs | Tiny | Workspace Showcase | Zero network requests, crisp at any DPR |
| `frontend/index.html` SVG favicon | Tiny | Browser tab | Clean inline vector |

**Total static JPEG payload:** **`2.2 MB`** (no broken images, zero external skate/fashion CDN links remaining!).

## 4. Component Consistency Matrix

| Primitive | Status | Notes |
|---|---|---|
| Interactive Folders (`FrostedClinicalFolder`, `HospitalReferralFolder`) | **HIGH** | Single shared engine across Clinician, Hospital, and compact Crew views |
| Analytics Charts (`PeakChart`) | **HIGH** | Single shared canvas component across Dispatcher & Admin |
| Navigation Links (`FlipLink`) | **HIGH** | Consistent 4-column footer + un-animated emergency buttons |
| Workspace Showcase (`SkateDeckRail` / `WorkspaceShowcase`) | **HIGH** | Consistent dark clinical card language with custom SVG artwork |
| Legacy Orphaned Shells | **LOW** | `WorkspaceShellPage`, `PortalScaffoldPage`, `PortalLayout` awaiting removal (`LG-003`) |
