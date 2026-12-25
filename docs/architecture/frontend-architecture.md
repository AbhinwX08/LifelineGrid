# Frontend Architecture

The frontend (`frontend/`) is built with **React 19 + TypeScript + Vite 6 + Tailwind CSS v4** and prepares clean seams for four distinct role-based portals plus the 3D city map.

## Portal & Routing Structure

| Route | Portal | Auth Role | Target Prompt |
| :--- | :--- | :--- | :--- |
| `/` | Public Overview & System Status | Public | Prompt 01 (Minimal Shell) |
| `/patient` | Patient & Emergency Requester Portal | `PATIENT` | Prompt 09 |
| `/ambulance` | Ambulance Operations Portal | `AMBULANCE_PROVIDER` | Prompt 10 |
| `/hospital` | Hospital Operations Portal | `HOSPITAL` | Prompt 11 |
| `/admin` | Administrator & Coordinator Portal | `ADMIN` | Prompt 12 |

## Source Organization

```text
frontend/src/
├── config/          # Public VITE_* environment config (zero secrets)
├── styles/          # Design tokens (tokens.css) + Tailwind v4 theme (index.css)
├── types/           # Shared API envelope & domain response types
├── services/        # Typed HTTP client & modular API services
├── components/
│   ├── layout/      # Header (responsive mobile nav) & Footer (prototype notice)
│   ├── ui/          # StatusBadge, LoadingState, ErrorBoundary
│   └── map/         # Architectural seam for MapLibre GL JS + Three.js viewport
├── layouts/         # PublicLayout & PortalLayout shells
├── pages/           # LandingPage, PortalScaffoldPage, NotFoundPage
└── routes/          # Declarative React Router v7 configuration
```

## Planned State Management & Real-Time Strategy (Prompts 08–14)

- **Server State**: TanStack Query (or lightweight typed hooks + abortable fetches until query complexity warrants adding a dependency) for caching, retries, and optimistic updates.
- **Auth & UI State**: React Context scoped strictly to session metadata and active UI selections (never persisting secrets in `localStorage` once cookie/refresh flows arrive).
- **Real-Time Telemetry**: Socket.IO client hooked into a dedicated `services/socket.ts` module driving live updates for ambulance markers, ETA ticks, referral decisions, and notifications.
- **Forms & Validation**: Zod schemas shared/mirrored with backend contracts; inline accessible error messages with focus management.
- **Responsive Design**: Mobile-first grid verified at `375px`, `768px`, `1024px`, and `1440px+` with zero horizontal overflow.

## Visual Direction

See `/design-system/lifeline-grid/MASTER.md` for the authoritative color tokens (`#101D2B`, `#1A2B3B`, `#F4F6F5`, `#F05B4F`, `#20A695`, `#E9AD4C`), `Atkinson Hyperlegible` + `JetBrains Mono` typography, restrained radii (`4/6/8px`), and anti-pattern rules.
