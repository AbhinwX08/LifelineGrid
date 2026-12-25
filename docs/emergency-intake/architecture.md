# Rapid Emergency Intake Architecture

Reuses existing `/api/v1/public/emergency-contacts`, `/api/v1/public/intake`, `emergency_requests`, `care_missions`, `incident_location_records`, `mission_public_access_tokens`, and `notification_records`.
Frontend page `/intake` (`EmergencyIntakePage.tsx`) keeps prominent `tel:112` / `tel:108` user-initiated call links above the form and never blocks calling official emergency services.
