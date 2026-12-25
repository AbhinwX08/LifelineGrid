# Security & Privacy Controls (Prompt 08)

- **Crew Ownership**: `AMBULANCE_CREW` may only acknowledge, transition, escalate, update ETA, record arrival, or initiate handover for missions assigned to their active ambulance.
- **No Impersonation**: Dispatchers cannot call `/acknowledge` on behalf of a crew member, nor call `/handover/acknowledge` or `/handover/complete` on behalf of a receiving hospital.
- **Hospital Isolation**: `HOSPITAL` users may only access, record arrival, acknowledge, or complete handover for referrals addressed to their own `organization_id`.
- **Patient Minimization**: `PATIENT` role on `/missions/operations/board` and `/timeline` receives strictly non-sensitive broad status fields — no crew identities, internal escalation notes, or private hospital details.
- **Terminal Locks**: `CLOSED`, `CANCELLED`, `MISSION_COMPLETED`, and `MISSION_CANCELLED` reject all further mutations with `409 TERMINAL_STATE`.
