# LIFELINE_GRID_FALLBACK_RESILIENCE_AUDIT

| ID | Fallback | Current Implementation | Trigger | User-Visible Behaviour | Recovery / Status |
|---|---|---|---|---|---|
| `FB-01` | Routing & ETA | `SIMULATED_HAVERSINE_FALLBACK` / manual ETA | No external routing provider | Explicitly labeled `SIMULATED` | **PASS** (honest) |
| `FB-02` | SSE → Polling | `missionOutboxBus` + 25–60s polling | Stream drop / replica mismatch | Top bar shows `Polling` / `Reconnecting` | **PARTIAL** (single-instance bus) |
| `FB-03` | Notifications | Durable in-app outbox | SMS/email/push unconfigured | Explicit `IN_APP_ONLY` / `Degraded` | **PASS** (honest) |
| `FB-04` | Database Engine | PGlite WASM fallback | Native PG16/PostGIS absent | Health reports `status: degraded`, `engine: pglite` | **PASS** (dev/demo) |
| `FB-05` | Frosted Clinical Folder | `compact` / `Document List` / static list / `reducedMotion` | `<768px`, `ResizeObserver` error, `prefers-reduced-motion`, click **Document List** | Accessible stacked tabs + sheet reader | **PASS** |
| `FB-06` | Cinematic Scroll Story | Vertical card sequence | `<1024px` or live `prefers-reduced-motion` | Full 6-role readable cards, no scroll trap | **PASS** |
| `FB-07` | SkateDeckRail | Carousel + explicit pill selector buttons | Narrow screen / touch / keyboard / reduced motion | Full modal + keyboard access | **PASS** |
| `FB-08` | PeakChart | Fluid `ResizeObserver` + `overflow-hidden` + `aria-label` | Narrow screen / empty series / API error | Shows `0` / error + **Retry** button | **PASS** |
| `FB-09` | React Render Errors | Global `ErrorBoundary` (`App.tsx`) | Uncaught component throw | Clean recovery UI + `Reload Application` | **PARTIAL** (`console.error` only, no APM) |
| `FB-10` | Admin Audit CSV Export | Relative `<a href="/api/v1/admin/audit/export">` | Split-origin Vite `preview` (`:4173`) | **Breaks without reverse proxy** | **FAIL (`LG-001`)** |
| `FB-11` | TRUSTNET / Referral Expiry | On-demand sweep on read/POST | TTL expiry while idle | Swept on next access | **PARTIAL** (no cron daemon) |
| `FB-12` | Maps / Coordinates | 2D / List fallback + `dark-city-map.jpg` | Missing tile server / coords | Explicitly labeled `SIMULATED LOCATION` | **PASS** |

**All existing fallbacks remain preserved and intact.** Never remove a fallback until its primary external service is configured, monitored, and verified in production.
