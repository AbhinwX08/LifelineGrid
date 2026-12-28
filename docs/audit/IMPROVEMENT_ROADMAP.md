# Improvement Roadmap — LifelineGrid

**Audit Date:** 2026-12-28 (IST)

| Priority | ID | Issue | Affected Modules | Risk | Recommended Action |
|---|---|---|---|---|---|
| **P2** | IMP-01 | Patient notification read/unread state is client-side only (`localStorage`) | `referrals` backend module, `PatientDashboardPage.tsx` | Low | Add authenticated `PATCH /api/v1/referrals/notifications/:id/read` (and mark-all-read) backed by Postgres so read state syncs across devices |
| **P2** | IMP-02 | Large lazy-loaded chunks (`maplibre-gl` `1.04 MB`, `HospitalCampus3D` `595 kB`) | `frontend/vite.config.ts`, `PatientHeroSection.tsx` | Low | Defer `HospitalCampus3D` mount until idle/visible on mobile; monitor bundle growth with CI budget |
| **P2** | IMP-03 | External integrations unconfigured (routing, traffic, SMS, email, push, EHR/ABDM, real wearable feeds) | `backend/src/modules/*` | Medium | Plug in real providers behind existing provider interfaces when moving beyond prototype phase |
| **P3** | IMP-04 | PDF hospital photo set has 19 images for 18 DB hospitals (`unassigned-page-08-civil-hospital-pkl.jpg`) | `frontend/public/assets/hospitals/`, `frontend/src/data/hospital-images.ts` | Low | Confirm whether unassigned page 8 should replace any non-exact photo or be archived outside `public/` |
| **P3** | IMP-05 | 1 backend test skipped without `REDIS_URL` (`redis-pubsub.test.ts`) | CI / backend test script | Low | Run CI job with ephemeral Redis service container to execute all 218/218 backend tests |
| **P3** | IMP-06 | Formal accessibility & performance lab audit pending | All dashboards | Low | Run axe-core / VoiceOver pass and Lighthouse CI against production preview build |

## Completed During This Session
- Integrated 4-option `AiOrchestrationOrbit` into Patient `Your Care Orbit`.
- Extracted 19 native-resolution PDF hospital photos and mapped all 18 hospitals by `facilityCode`.
- Integrated WebGL2 `ClothGallery` into Overview `Nearby Hospitals` card and full `Nearby Hospitals` section with balanced sizing and ~20% faster motion.
- Removed redundant sidebar `Notifications` item and built compact top-bell `PatientNotificationPopover`.
- Removed screenshot-indicated synthetic-data banners in `PatientHealthOverviewCard` and `PatientHealthView` while preserving all individual `SIMULATED DEMO DATA` source badges.
- Transformed Patient Workspace into 3-level progressive-disclosure IA with portaled scrollable `PatientDetailDrawer`.
- Fixed Hospital `View Details` / Read More scroll lock caused by `backdrop-filter` containing block.
- Improved `BottomNavBar` and `PatientSidebar` spacing.
- Extended reusable `ShowMoreToggle` across Dispatcher, Hospital, Clinician, and Admin dashboards.
