# 09 — Testing Account & Workspace Audit (Issue 5)

- **Catalog inspected:** `frontend/src/config/demo-accounts.ts` (`19` synthetic demo accounts, `LifelineDemo!2026`).
- **Role/workspace separation verified live (`task-14141`):**
  - `patient.kiran@demo.lifeline.test` → `/patient` (`PATIENT`, `MIRA`)
  - `dispatch.maya@demo.lifeline.test` → `/dispatcher` (`DISPATCHER`, `VECTOR`)
  - `crew.c3@demo.lifeline.test` → `/ambulance` (`AMBULANCE`, `RELAY`)
  - `ed.northgate@demo.lifeline.test` → `/hospital` (`HOSPITAL`, `HAVEN`)
  - `clinician.sanjay@demo.lifeline.test` → `/clinician` (`CLINICIAN`, `CLARITY`)
  - `admin@demo.lifeline.test` → `/admin` (`ADMIN`, `SENTINEL`)
- All logins undergo server-side Argon2 password verification and RBAC route authorization (`ProtectedRoute.tsx`). Zero real user records exist.
