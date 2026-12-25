# Family Coordination Access & Security Model

- Limited tokens (`lg_fam_*`) are generated with high entropy and stored ONLY as SHA-256 hashes in `mission_public_access_tokens` (`scope = 'FAMILY_PORTAL_LIMITED'`).
- Tokens support expiry, revocation, and rate limiting (`20 req/min`), and never reveal unrelated mission IDs or crew/internal notes.
- Family second-referral requests are logged in `family_referral_requests` as requests for review only — they never auto-cancel or replace an accepted hospital destination.
