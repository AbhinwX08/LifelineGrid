# 3D City & Mapping Architecture (Core Requirement)

The interactive 3D city operations map is a **non-negotiable core product requirement**. It is architected now so that the database (`SRID 4326`), backend APIs (`routes`, `ambulance_locations`, `simulation`), and frontend shell (`MapViewportPlaceholder`) align cleanly when implemented in **Prompts 07 & 13**.

## Rendering Stack (100% Open-Source / Free)

| Component | Technology | Responsibility | License |
| :--- | :--- | :--- | :--- |
| **Map Engine** | MapLibre GL JS (v5+) | GPU-accelerated WebGL2 vector tile rendering, camera pitch/tilt, bearing/rotation, zoom/pan, real road geometry, intersections, roundabouts, junctions. | BSD-3-Clause |
| **Base Geographic Data** | OpenStreetMap-compatible vector tiles (e.g., OpenFreeMap or self-hosted Protomaps PMTiles) | Authoritative streets, junctions, roundabouts, landuse, water, building footprints & heights. | ODbL / BSD |
| **3D Buildings** | MapLibre `fill-extrusion` layer driven by tile `render_height` / `render_min_height` | Real-scale extruded city skyline anchored to true lat/lng footprints (never a fake decorative box city). | Built into MapLibre |
| **3D Ambulances** | Three.js via MapLibre `CustomLayerInterface` (`renderingMode: '3d'`) | Loads optimized Draco-compressed `.glb` ambulance models positioned with `MercatorCoordinate.fromLngLat()` and projected with `defaultProjectionData.mainMatrix` (WebGL2 context). | MIT |
| **Hospital & Pickup Markers** | Symbol/extrusion markers + accessible DOM popups | High-contrast emergency pickup pins (coral), hospitals (teal), and status labels with keyboard focus support. | MIT |
| **Routes & Alternatives** | GeoJSON `LineString` vector layers | Primary selected route (solid teal/navy) vs alternative candidate routes (muted dashed) with congestion segments (amber/coral). | Built into MapLibre |

## Crucial Separation of Data Layers

The platform strictly separates five distinct data sources (never conflated in code or UI):

1. **Geographic Map Data** — Streets, roundabouts, junctions, building footprints, water, parks (from OSM vector tiles).
2. **Routing Data** — Turn-by-turn road geometry (`LineString`), distance, base duration, alternatives (from OSRM / Valhalla adapter in `backend/src/modules/routing/`).
3. **Traffic Data** — Congestion segments & delay multipliers (clearly tagged `unconfigured`, `simulated`, or `external` provider).
4. **Simulated Data** — Synthetic demo city ambulances, emergency scenarios, and scripted movement (`data_origin = 'simulation'`).
5. **Real Operational GPS Data** — Authenticated live vehicle telemetry (`data_origin = 'live'`, disabled until a real hardware/device provider is connected).

## Ambulance Road-Following & Orientation Strategy

1. Backend returns a road-snapped GeoJSON `LineString` (never straight-line flight across buildings).
2. Movement interpolator advances distance along the polyline using segment lengths ( Turf/haversine or precomputed cumulative meters).
3. Heading (`bearing`) is computed continuously from the tangent vector between consecutive road vertices so the GLB ambulance rotates smoothly through turns, junctions, and roundabouts.
4. For MapLibre `CustomLayerInterface` integration:
   - Use `renderingMode: '3d'` and share MapLibre's WebGL2 context (`gl`).
   - Account for premultiplied alpha blending (`gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` or reset appropriately).
   - Call `renderer.resetState()` before rendering Three.js meshes and `map.triggerRepaint()` while ambulances are actively moving.
   - Always clamp `devicePixelRatio <= 2`, target `< 100k` scene triangles, `< 500 KB` per ambulance GLB, and dispose geometries/materials on unmount.
5. **Accessibility & Fallback**: Detect WebGL2 availability and render a structured 2D/list fallback when unavailable; respect `prefers-reduced-motion` by pausing smooth camera fly-tos and continuous pulse effects.

## Integration Readiness Check

- **No live traffic or live GPS is claimed in Phase 1.**
- External tile URLs (`MAP_STYLE_URL`) and routing engines (`ROUTING_BASE_URL`) are strictly configured through environment variables and reported transparently via `GET /api/v1/health/ready`.
