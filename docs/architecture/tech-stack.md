# Technology Stack Evaluation & Decisions

Every major dependency in Lifeline Grid was selected for compatibility, maintainability, velocity, performance, security, zero mandatory paid licensing, and scalability from single-city prototype to multi-city deployment.

## Final Selected Stack

| Layer | Selected Technology | License | Why Selected | Alternatives Considered |
| :--- | :--- | :--- | :--- | :--- |
| **Package / Monorepo** | npm workspaces (Node.js 22+/24) | MIT | Zero extra package manager required (native on workspace), single lockfile, clean script separation. | pnpm / Turborepo (extra tooling not justified in Phase 1). |
| **Language** | TypeScript 5.8 (strict mode) | Apache 2.0 | End-to-end type safety, strict `noUncheckedIndexedAccess`, prevents silent data-contract bugs. | Plain JS (too fragile for dispatch/referral state machines). |
| **Backend Framework** | Express 5 (Modular Monolith) | MIT | Lightweight, native async error forwarding, transparent middleware stack, simple Socket.IO pairing. | NestJS (heavier DI boilerplate than needed for Phase 1). Microservices (premature operational complexity). |
| **Validation** | Zod 4 | MIT | Schema-driven runtime validation with zero-duplication TS inference for both env vars and requests. | Joi / class-validator (heavier or decorator-coupled). |
| **Logging** | Pino + pino-http | MIT | Low-overhead structured JSON logging, correlation IDs, built-in sensitive field redaction. | Winston / console.log (slower or unstructured). |
| **Security Middleware** | Helmet, CORS allowlist, express-rate-limit, Node `crypto.scrypt` | MIT / Node built-in | Baseline HTTP hardening, strict origin policy, abuse protection, OWASP-recommended memory-hard hashing. | Custom headers / unsalted hashes (unsafe). |
| **Database** | PostgreSQL 16 + PostGIS 3.4 | PostgreSQL / GPL (external DB) | Strong ACID transactions (critical against duplicate dispatch), native `GEOGRAPHY`/`GEOMETRY`, GiST spatial indexes. | MongoDB (weaker multi-entity relational invariants for assignments & referrals). SQLite (no PostGIS production path). |
| **DB Driver** | `pg` (node-postgres) | MIT | Direct parameterized SQL access with full PostGIS function support and zero ORM query obfuscation. | Heavy ORMs (often awkward with PostGIS `ST_DWithin` and partial unique indexes). |
| **Frontend Framework** | React 19 + Vite 6 | MIT | Fast HMR, crisp component model, seamless compatibility with MapLibre GL JS and Three.js. | Next.js (SSR adds complexity unnecessary for a stateful real-time operations app). |
| **Styling** | Tailwind CSS v4 + CSS Design Tokens | MIT | Fast, zero-runtime utility styling driven by semantic CSS variables. | CSS-in-JS (runtime overhead). |
| **Routing & Icons** | React Router 7 + Lucide React | MIT / ISC | Mature declarative portal routing; crisp consistent vector icons (no emojis). | Manual routing / raster icons. |
| **3D & Mapping (Prompts 07 & 13)** | MapLibre GL JS + OSM vector tiles + Three.js GLB/GLTF | BSD-3 / ODbL / MIT | GPU-accelerated vector map with `fill-extrusion` 3D buildings and `CustomLayerInterface` for Three.js GLB ambulances without proprietary Mapbox billing. | Google Maps Platform / Mapbox GL JS (commercial billing & key lock-in). |
| **Testing** | Vitest + Supertest (Playwright planned in Prompt 15) | MIT / Apache 2.0 | Fast native ESM + TypeScript test execution and HTTP integration testing. | Jest (slower ESM/TS ergonomics). |

## Modular Monolith Rationale

Lifeline Grid intentionally avoids microservices at this stage. A single modular backend preserves:
- Atomic PostgreSQL transactions across emergency request creation, ambulance assignment, and referral token issuance.
- Simple local development, testing, and debugging for a small team.
- Strict internal module boundaries (`routes -> controller -> service -> repository`) so high-load domains (e.g., GPS ingestion or routing workers) can be extracted cleanly if traffic ever requires it.
