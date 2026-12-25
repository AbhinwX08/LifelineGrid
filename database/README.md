# Database Foundation

Lifeline Grid uses **PostgreSQL 16+** with the **PostGIS 3.4+** extension.

## Directory Layout

- `config/postgres.md` — Connection, pooling, spatial SRID, and safety conventions.
- `migrations/` — Forward-only versioned SQL migrations (`0000_init_extensions.sql` is the Phase 1 bootstrap).
- `seeds/` — Fictional demonstration seed conventions (full seed scripts arrive in Prompt 02).

## Scope in Phase 1 vs Prompt 02

| Item | Status |
| :--- | :--- |
| 19-entity relational + spatial architecture | Designed (`docs/architecture/database-design.md`) |
| Entity-relationship diagram | Designed (`docs/diagrams/database-erd.md`) |
| PostGIS extension bootstrap SQL | Created (`migrations/0000_init_extensions.sql`) |
| Docker Compose local database definition | Created (`infrastructure/docker-compose.yml`) |
| Full table DDL, triggers, constraints, indexes | Planned (Prompt 02) |
| Fictional single-city demonstration seed data | Planned (Prompt 02) |
| Automated migration runner script | Planned (Prompt 02) |
