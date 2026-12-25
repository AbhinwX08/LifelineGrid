# Prompt 12 — Security Review (Hardening Phase)

- Auth/CSRF/Cookie model (`scrypt` + `jose` HS256 `HttpOnly` cookie + `requireCsrf`) preserved untouched.
- Command Centre & Map endpoints remain strictly `DISPATCHER`/`ADMIN` only with zero patient PII or credentials.
- SSE connection cap (`MAX_SSE_CONNECTIONS = 100` per instance) mitigates unauthenticated or abusive connection exhaustion (authenticated + role/mission-scoped before opening stream).
- `seenIdsRef` cap (`MAX_SEEN_SSE_IDS = 500`) prevents client memory exhaustion on long shifts.
- All new resilience & load tests run exclusively with synthetic demo accounts and zero real PII.
- Production dependency audit (`npm audit --omit=dev`) remains checked at the end.
- **Note:** No external third-party penetration test has been performed; documented honestly as deferred pre-pilot work.
