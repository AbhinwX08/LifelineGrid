# System Overview & Module Dependency Diagrams

## High-Level System Architecture

```mermaid
flowchart TB
  subgraph Clients["Frontend Portals (React 19 + TypeScript + Vite)"]
    P["Patient Portal (/patient)"]
    A["Ambulance Portal (/ambulance)"]
    H["Hospital Portal (/hospital)"]
    AD["Admin Command (/admin)"]
    M["3D Map Engine (MapLibre + Three.js GLB)"]
  end

  subgraph API["Backend Modular Monolith (Express 5 + TypeScript)"]
    GW["HTTP Middleware (RequestID, Pino, Helmet, CORS, RateLimit, Zod)"]
    AUTH["Auth & RBAC Module"]
    CORE["Core Modules (Emergencies, Patients, Fleet, Hospitals)"]
    ENG["Engines (Allocation, Referrals & Tokens)"]
    GEO["Geo Modules (Tracking, Routing, Simulation)"]
    RT["Notifications & Analytics (Socket.IO planned)"]
  end

  subgraph Data["Persistence & External Adapters"]
    PG[("PostgreSQL 16 + PostGIS 3.4")]
    OSM["OSM Vector Tiles (OpenFreeMap / PMTiles)"]
    ROUTE["Routing Engine (OSRM / Valhalla adapter)"]
    GPS["Telemetry (Simulated now / Live adapter later)"]
  end

  P & A & H & AD --> GW
  AD & A --> M
  M --> OSM
  GW --> AUTH --> CORE
  CORE --> ENG
  CORE --> GEO
  ENG & GEO --> RT
  AUTH & CORE & ENG & GEO & RT --> PG
  GEO --> ROUTE
  GEO --> GPS
```

## Internal Backend Module Dependencies

```mermaid
flowchart LR
  health["health"] --> db["config/database"]
  auth["auth"] --> db
  patients["patients"] --> auth
  fleet["fleet"] --> auth
  hospitals["hospitals"] --> auth
  emergencies["emergencies"] --> patients
  emergencies --> auth
  allocation["allocation"] --> emergencies
  allocation --> fleet
  allocation --> routing["routing"]
  referrals["referrals"] --> emergencies
  referrals --> hospitals
  referrals --> routing
  tracking["tracking"] --> fleet
  simulation["simulation"] --> tracking
  simulation --> emergencies
  notifications["notifications"] --> auth
  admin["admin"] --> emergencies
  admin --> referrals
  analytics["analytics"] --> emergencies
  analytics --> allocation
  analytics --> referrals
```
