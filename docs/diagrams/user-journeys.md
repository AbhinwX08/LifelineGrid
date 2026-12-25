# Core User Journeys & Emergency Coordination Workflow

```mermaid
sequenceDiagram
  autonumber
  participant Patient as Patient Portal
  participant API as Backend API
  participant Alloc as Allocation Engine
  participant Amb as Ambulance Portal
  participant Ref as Referral Engine
  participant Hosp as Hospital Portal
  participant Admin as Admin Command

  Patient->>API: Submit emergency request (location + category)
  API->>API: Validate, persist request & initial assessment
  API->>Alloc: Request eligible ambulance ranking
  Alloc-->>API: Scored candidates (tier, equipment, ETA, traffic, coverage)
  API->>Amb: Create OFFERED assignment (unique active guard)
  Amb-->>API: Accept assignment -> EN_ROUTE
  API->>Patient: Notify assigned ambulance & ETA

  Amb->>API: Stream GPS locations (simulated or live flag)
  API->>Ref: Rank clinically suitable hospitals (capability > capacity > ETA > cost)
  Ref-->>API: Issue opaque ReferralToken + PENDING HospitalReferral
  API->>Hosp: Send pre-arrival referral notification

  alt Hospital accepts referral
    Hosp->>API: Accept referral (decision logged)
    API->>Patient: Notify selected hospital + referral token
    API->>Amb: Update destination route geometry
  else Hospital rejects referral
    Hosp->>API: Reject referral (mandatory reason_code)
    API->>Admin: Flag if repeated unjustified rejections detected
    API->>Ref: Cascade to next highest-ranked eligible hospital
  end

  Amb->>Hosp: Arrive & handover patient (redeem ReferralToken)
  Hosp->>API: Confirm handover -> COMPLETED
  API->>Admin: Update audit log & analytics aggregates
```
