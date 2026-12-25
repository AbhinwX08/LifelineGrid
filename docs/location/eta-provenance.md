# ETA & Routing Provider Provenance

`backend/src/modules/allocation/routing-provider.ts` provides the integration contract for future external road-network routing (OSRM/Valhalla/commercial APIs).
Currently uses `SIMULATED_HAVERSINE_FALLBACK` (`isVerifiedExternal: false`, `isSimulated: true`) alongside `MANUAL_CREW_UPDATE` and `UNAVAILABLE`. Simulated and manual ETAs are never labeled verified.
