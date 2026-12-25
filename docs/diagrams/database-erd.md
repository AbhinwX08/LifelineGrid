# Database Entity-Relationship Diagram (19 Entities)

```mermaid
erDiagram
  roles ||--o{ users : assigns
  users ||--o| patient_profiles : owns
  users ||--o{ ambulance_providers : operates
  ambulance_providers ||--o{ ambulances : manages
  ambulance_providers ||--o{ ambulance_personnel : employs
  ambulances ||--o{ ambulance_personnel : staffed_by

  users ||--o{ hospitals : manages
  hospitals ||--o{ hospital_departments : contains
  hospital_departments ||--|| hospital_capacity : tracks

  users ||--o{ emergency_requests : submits
  patient_profiles ||--o{ emergency_requests : links
  emergency_requests ||--o{ emergency_assessments : assessed_by
  emergency_requests ||--o{ ambulance_assignments : dispatched_via
  ambulances ||--o{ ambulance_assignments : assigned_to

  ambulances ||--o{ ambulance_locations : reports
  emergency_requests ||--o{ ambulance_locations : traces
  emergency_requests ||--o{ routes : computes
  ambulance_assignments ||--o{ routes : guides

  emergency_requests ||--o{ referral_tokens : issues
  emergency_requests ||--o{ hospital_referrals : generates
  referral_tokens ||--o{ hospital_referrals : secures
  hospitals ||--o{ hospital_referrals : receives
  hospital_departments ||--o{ hospital_referrals : targets
  hospital_referrals ||--o{ referral_decisions : records
  users ||--o{ referral_decisions : decides

  users ||--o{ notifications : receives
  emergency_requests ||--o{ notifications : notifies
  users ||--o{ audit_logs : performs
```
