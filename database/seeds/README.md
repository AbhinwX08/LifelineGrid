# Seed Data Conventions

No operational or fictional records are inserted during Phase 1.

When Prompt 02 implements seeds, all generated records MUST adhere to these rules:

1. **Clearly labelled fictional data**: Prefix/tag demo organizations, vehicles, hospitals, and users with `[DEMO]` or a `data_origin = 'simulation'` flag.
2. **No real patient PII**: Never populate real names, phone numbers, medical histories, or personal addresses.
3. **No unverified real-world hospital availability claims**: Demo bed counts and department statuses must be explicitly marked as simulated demonstration fixtures.
4. **Idempotent execution**: Seed scripts must be safe to re-run locally without duplicating rows.
5. **Single initial city scope**: Initial seed fixtures target one city code (`demo-metro`), structured so additional cities can be seeded independently later.
