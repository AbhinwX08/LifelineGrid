# PostgreSQL & PostGIS Configuration Notes

- **Engine**: PostgreSQL 16+
- **Spatial Extension**: PostGIS 3.4+
- **Canonical SRID**: `4326` (WGS 84 latitude/longitude), matching GeoJSON, MapLibre GL JS, and GPS receivers.
- **Distance Calculations**: Use `GEOGRAPHY(Point, 4326)` for accurate ellipsoidal distances (`ST_DWithin`, `ST_Distance`) in meters without manual projection distortion.
- **Route Geometries**: Use `GEOMETRY(LineString, 4326)` for road paths, paired with spatial GiST indexes.
- **Connection Pooling**: Managed in `backend/src/config/database.ts` via `pg.Pool` with configurable `DATABASE_POOL_MAX` and `DATABASE_CONNECT_TIMEOUT_MS`.
- **Multi-City Readiness**: All operational entities will carry a `city_code` / `service_zone` scope (and optional `service_areas` polygon in later migrations) so expanding beyond the initial demo city never requires schema rewrites.
- **Data Safety**: Never execute destructive DDL in production without backup verification. Never seed real patient records or real hospital operational claims.
