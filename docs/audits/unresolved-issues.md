# Prioritised Correction Plan & Unresolved Issues

## P0 — Must Fix Before Prompt 06
| ID | Problem | Recommended Fix | Complexity |
| :--- | :--- | :--- | :--- |
| P0-1 | `GET /api/v1/trustnet/shifts/:shiftId` allows cross-role reads inside tenant (IDOR). | Add `requireRoles` + crew/org ownership check. | Low |
| P0-2 | `SUSPENDED` vs `SUSPENDED_OUT_OF_SERVICE` enum mismatch between `trustnet_passports` and `resource_evidence`/`ambulances`. | Standardize enum or write one canonical normalizer used by eligibility gates. | Low |
| P0-3 | 4 seeded ambulances (`AMB-H2, H3, M4, M5`) lack crew/shift/equipment rows. | Extend `seed-core.ts` & `seed-trustnet-passports.ts` with crews/shifts/equipment. | Low |
| P0-4 | `oneTapShiftCheckIn` skips inserting `resource_state_history` row. | Append matching `resource_state_history` record on check-in. | Low |

## P1 — Must Fix Before Full End-to-End Demonstration
| ID | Problem | Recommended Fix | Complexity |
| :--- | :--- | :--- | :--- |
| P1-1 | Most sidebar nav tabs in `WorkspaceShellPage.tsx` only update a heading label. | Wire dedicated views for Intake, Missions/Timeline, Trust History, Admin Verification Queue. | High |
| P1-2 | No frontend Emergency Intake form or `112`/`108` prominent banner on public page. | Connect `/api/v1/public/emergency-contacts` and `/public/intake`. | Medium |
| P1-3 | No frontend Hospital Trust History or Admin verify/suspend controls. | Add UI panels backed by existing Prompt 05 endpoints. | Medium |
| P1-4 | Stale status strings (`phase-1-foundation`, `admin: planned` in `/modules`, `101+` tables in docs). | Update runtime strings & docs to reflect actual state. | Low |
| P1-5 | Missing `http-client.ts` silent refresh retry on `401`. | Add single-flight refresh retry before failing session. | Low |
| P1-6 | Dev-only `vitest` / `tinypool` vulnerabilities. | Upgrade `vitest` deliberately and re-run suite. | Low |

## P2 — Should Improve Before Final Judging
| ID | Problem | Recommended Fix | Complexity |
| :--- | :--- | :--- | :--- |
| P2-1 | External blueprint PDFs missing from repo. | Place PDFs in `docs/references/` and complete formal PDF-to-code diff. | Low |
| P2-2 | No frontend component/E2E Playwright tests; Chrome DevTools check unavailable. | Enable Chrome remote debugging / install Playwright and run 4-viewport responsive & a11y checks. | Medium |
| P2-3 | Missing auth confirm endpoints (`password-reset/confirm`, `invitations/accept`). | Implement and test full token redemption flows. | Medium |
| P2-4 | `POST /public/intake` hardcodes `SEED_IDS.tenantDemo`. | Add `DEFAULT_PUBLIC_TENANT_CODE` env setting. | Low |

## P3 — Future Roadmap
- Execute `0005_postgis_spatial.sql` against real PostgreSQL 16 + PostGIS 3.4 & add RLS policies.
- Populate `boundary_geojson` district polygons for Coverage Guard spatial visualization.
- Replace straight-line fallback geometry with OSRM/Valhalla road routing (Prompt 07) and MapLibre + Three.js 3D city map (Prompt 13).
- Replace in-process SSE outbox with Redis pub/sub only if deploying multi-instance API replicas.
