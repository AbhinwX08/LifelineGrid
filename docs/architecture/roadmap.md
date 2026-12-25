# Development Roadmap (16 Phases)

The roadmap preserves the **backend-first** sequence while aligning each phase to our planned prompt workflow.

| Phase | Milestone | Prompt | Status | Key Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Discovery, architecture & zero-to-project initialization | Prompt 01 | **Complete (awaiting approval)** | Empty workspace |
| 2 | Database schema, PostGIS migrations & fictional demo seeds | Prompt 02 | Pending | Local/hosted PostgreSQL 16 + PostGIS 3.4 |
| 3 | Authentication, sessions, password flows & RBAC enforcement | Prompt 03 | Pending | Phase 2 (`users`, `roles`, `sessions`) |
| 4 | Core backend modules (emergencies, patients, fleet, hospitals, admin) | Prompt 04 | Pending | Phases 2–3 |
| 5 | Intelligent ambulance allocation engine & scoring transparency | Prompt 05 | Pending | Phase 4 |
| 6 | Hospital referral, clinical priority ranking & token engine | Prompt 06 | Pending | Phases 4–5 |
| 7 | GIS, routing, traffic adapter, GPS tracking & simulation driver | Prompt 07 | Pending | Phases 4–6 + map/routing provider config |
| 8 | Real-time Socket.IO events, notifications & analytics backend | Prompt 08 | Pending | Phases 3–7 |
| 9 | Frontend design system polish & Patient Portal | Prompt 09 | Pending | Phases 3–8 |
| 10 | Ambulance Operations Portal | Prompt 10 | Pending | Phases 3–8 |
| 11 | Hospital Operations Portal | Prompt 11 | Pending | Phases 3–8 |
| 12 | Administrator & Coordinator Portal | Prompt 12 | Pending | Phases 3–8 |
| 13 | 3D City Map (MapLibre GL JS + OSM + Three.js GLB ambulances) | Prompt 13 | Pending | Phase 7 + Phase 12 |
| 14 | Full frontend-backend-WebSocket integration | Prompt 14 | Pending | Phases 8–13 |
| 15 | Automated testing, E2E, accessibility, performance & security audit | Prompt 15 | Pending | Phase 14 |
| 16 | Deployment preparation & hackathon demonstration rehearsal | Prompt 16 | Pending | Phase 15 |

> **Adjustment Note**: The core frontend shell, design tokens, and `MapViewportPlaceholder` seam were established lightly in Phase 1 (as required by Acceptance Criteria #4, #9, #10) without prematurely building dashboards or the 3D city. Deep frontend UI work remains intentionally sequenced after the backend foundation (Prompts 09+).
