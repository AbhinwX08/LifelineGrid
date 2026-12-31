export type RoadmapStatus =
  | 'CURRENTLY_IMPLEMENTED'
  | 'IN_PROGRESS'
  | 'PROPOSED'
  | 'FUTURE_POSSIBILITY'
  | 'PARTNER_APPROVAL'
  | 'EXTERNAL_INTEGRATION';

export type RoadmapHorizon = 'PRESENT' | 'NEAR_TERM' | 'MEDIUM_TERM' | 'LONG_TERM';

export type RoadmapPriority = 'Core Foundation' | 'High' | 'Medium' | 'Exploratory';

export type RoadmapIconKey =
  | 'shield'
  | 'activity'
  | 'bot'
  | 'navigation'
  | 'wifi-off'
  | 'languages'
  | 'ambulance'
  | 'building'
  | 'network'
  | 'map-pin'
  | 'bar-chart'
  | 'file-check'
  | 'sparkles'
  | 'radar';

export interface RoadmapStatusMeta {
  code: RoadmapStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const ROADMAP_STATUS_META: Record<RoadmapStatus, RoadmapStatusMeta> = {
  CURRENTLY_IMPLEMENTED: {
    code: 'CURRENTLY_IMPLEMENTED',
    label: 'Currently Implemented',
    shortLabel: 'Implemented',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    dotClass: 'bg-emerald-400',
  },
  IN_PROGRESS: {
    code: 'IN_PROGRESS',
    label: 'In Progress',
    shortLabel: 'In Progress',
    badgeClass: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
    dotClass: 'bg-sky-400',
  },
  PROPOSED: {
    code: 'PROPOSED',
    label: 'Proposed',
    shortLabel: 'Proposed',
    badgeClass: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
    dotClass: 'bg-indigo-400',
  },
  PARTNER_APPROVAL: {
    code: 'PARTNER_APPROVAL',
    label: 'Dependent on Partner Approval',
    shortLabel: 'Partner Approval',
    badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    dotClass: 'bg-amber-400',
  },
  EXTERNAL_INTEGRATION: {
    code: 'EXTERNAL_INTEGRATION',
    label: 'Dependent on External Integration',
    shortLabel: 'External Integration',
    badgeClass: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
    dotClass: 'bg-cyan-400',
  },
  FUTURE_POSSIBILITY: {
    code: 'FUTURE_POSSIBILITY',
    label: 'Future Possibility',
    shortLabel: 'Future Possibility',
    badgeClass: 'border-violet-400/40 bg-violet-500/15 text-violet-200',
    dotClass: 'bg-violet-400',
  },
};

export interface FutureScopePhase {
  id: RoadmapHorizon;
  tag: string;
  title: string;
  subtitle: string;
  accentHex: string;
}

export const FUTURE_SCOPE_PHASES: ReadonlyArray<FutureScopePhase> = [
  {
    id: 'PRESENT',
    tag: 'Present · Synthetic Pilot',
    title: 'Active Prototype Foundation',
    subtitle:
      'Capabilities running today in the supervised synthetic demo environment using PostgreSQL 16 + PostGIS, Redis/SSE, and six role-scoped workspaces.',
    accentHex: '#27e8f2',
  },
  {
    id: 'NEAR_TERM',
    tag: 'Near-Term · Phase A',
    title: 'Operational Resilience & Core Readiness',
    subtitle:
      'Focused hardening improvements that prepare core coordination workflows for real-world pilot evaluation without altering human-in-the-loop safety rules.',
    accentHex: '#38bdf8',
  },
  {
    id: 'MEDIUM_TERM',
    tag: 'Medium-Term · Phase B',
    title: 'Partner Network & Hospital Coordination',
    subtitle:
      'Cross-organisation capabilities that depend on signed partner agreements, hospital participation, sandbox certifications, and external data adapters.',
    accentHex: '#34d399',
  },
  {
    id: 'LONG_TERM',
    tag: 'Long-Term · Phase C',
    title: 'Analytics, Governance & Ecosystem Scale',
    subtitle:
      'Longer-horizon analytical, audit, simulation, and optional cloud-AI capabilities contingent on sustained demand, funding, and formal governance review.',
    accentHex: '#a78bfa',
  },
];

export interface FutureScopeItem {
  id: string;
  domain: string;
  title: string;
  status: RoadmapStatus;
  horizon: RoadmapHorizon;
  priority: RoadmapPriority;
  iconKey: RoadmapIconKey;
  summary: string;
  problem: string;
  howItWorks: string;
  benefit: string;
  dependencies: string;
  requiredApprovals: string;
  limitations: string;
}

/**
 * Authoritative, blueprint-aligned and codebase-verified Future Scope dataset.
 * Strictly distinguishes live synthetic-pilot features from planned/external work.
 * Zero fabricated partnerships, metrics, certifications, or autonomous-authority claims.
 */
export const FUTURE_SCOPE_ITEMS: ReadonlyArray<FutureScopeItem> = [
  // --- PRESENT: ACTIVE SYNTHETIC PILOT FOUNDATION ---
  {
    id: 'care-mission-core',
    domain: 'Care Mission Coordination',
    title: 'Traceable Care Mission Core & Six Workspaces',
    status: 'CURRENTLY_IMPLEMENTED',
    horizon: 'PRESENT',
    priority: 'Core Foundation',
    iconKey: 'activity',
    summary:
      'Coordinates emergency intake, human-authorised dispatch, referrals, and handovers around one auditable Care Mission record across six role-scoped dashboards.',
    problem:
      'Fragmented phone calls and disconnected logs make it difficult for patients, crews, dispatchers, clinicians, and hospitals to share consistent status.',
    howItWorks:
      'Uses PostgreSQL 16 + PostGIS (care_missions, v_care_missions_canonical), transactional outbox events, Redis Pub/Sub, and Server-Sent Events to sync authorised state changes.',
    benefit:
      'Demonstrates a single traceable lifecycle with optimistic concurrency control, immutable audit events, and clear role boundaries.',
    dependencies: 'Node.js / Express 5 backend, PostgreSQL 16 + PostGIS, Redis, and React 19 frontend.',
    requiredApprovals: 'None for synthetic demonstration; real clinical deployment requires regulatory & institutional approval.',
    limitations:
      'Runs exclusively on synthetic demo records. Does not dispatch real ambulances or replace ERSS 112 / 108.',
  },
  {
    id: 'trustnet-coverage-present',
    domain: 'TRUSTNET & Coverage Guard',
    title: '5-State Resource Verification & Reserve Warnings',
    status: 'CURRENTLY_IMPLEMENTED',
    horizon: 'PRESENT',
    priority: 'Core Foundation',
    iconKey: 'shield',
    summary:
      'Separates provider-claimed readiness from evidence freshness (VERIFIED_CURRENT, REPORTED, STALE, UNKNOWN, SUSPENDED) and flags thin zone coverage.',
    problem:
      'Outdated hospital bed or ambulance claims can mislead coordinators into treating stale records as confirmed availability.',
    howItWorks:
      'Hard eligibility gates evaluate trustnet_passports before ranking candidates; Coverage Guard raises visible warnings when an assignment reduces zone reserve.',
    benefit:
      'Keeps evidence gaps transparent and ensures human dispatchers retain explicit override and decision authority.',
    dependencies: 'Verification ledger tables, expiry records, and dispatcher/admin review workflows.',
    requiredApprovals: 'None for prototype; operational policy thresholds require EMS authority sign-off.',
    limitations:
      'Verification evidence entries in this showcase are synthetic. Automated live sensor verification is not connected.',
  },
  {
    id: 'six-ai-assistants',
    domain: 'AI Information Retrieval',
    title: 'Six Role-Aware RAG Assistants',
    status: 'CURRENTLY_IMPLEMENTED',
    horizon: 'PRESENT',
    priority: 'High',
    iconKey: 'bot',
    summary:
      'Six dedicated assistants (MIRA, VECTOR, RELAY, HAVEN, CLARITY, SENTINEL) deliver grounded platform guidance over strictly isolated knowledge bases.',
    problem:
      'Different dashboard roles need distinct terminology, workflow explanations, and privacy boundaries without sharing sensitive context across roles.',
    howItWorks:
      'Two-layer RAG (shared-project.kb.json + six 100-Q&A datasets) runs through a central Express orchestrator with server-side RBAC, CSRF, SSE streaming, persisted thread history, and 6 distinct browser voices.',
    benefit:
      'Explains live workspace records and platform safeguards clearly while refusing autonomous dispatch, diagnosis, or cross-role leaks.',
    dependencies: 'Local KB datasets, PostgreSQL conversation store (0028), and Web Speech browser APIs.',
    requiredApprovals: 'Optional owner approval required before enabling any external paid LLM or cloud TTS provider.',
    limitations:
      'Currently uses grounded_local retrieval (no paid cloud LLM configured). All six assistant portraits (MIRA, VECTOR, RELAY, HAVEN, CLARITY, SENTINEL) are integrated and live inside the synthetic pilot environment only (not live clinical or dispatch authority).',
  },

  // --- PHASE A: NEAR-TERM OPERATIONAL RESILIENCE ---
  {
    id: 'live-routing-telemetry',
    domain: 'Navigation & Fleet Telemetry',
    title: 'Live Routing, Traffic & GPS Telemetry Adapters',
    status: 'EXTERNAL_INTEGRATION',
    horizon: 'NEAR_TERM',
    priority: 'High',
    iconKey: 'navigation',
    summary:
      'Connects authorised road-routing, traffic, and GPS telemetry feeds to replace the current straight-line Haversine ETA fallback.',
    problem:
      'Straight-line estimates cannot capture road closures, traffic delays, or real-time vehicle drift during operational coordination.',
    howItWorks:
      'Plugs licensed OSRM/mapping and vehicle-tracker adapters behind the existing routing abstraction while retaining honest fallback labels whenever a feed drops.',
    benefit:
      'Provides more realistic travel-time ranges to dispatchers and receiving hospitals once authorised feeds are available.',
    dependencies: 'Licensed routing/traffic API or self-hosted OSRM instance, GPS device feeds, and secure ingestion rate limits.',
    requiredApprovals: 'Mapping vendor terms, fleet operator data-sharing consent, and security review.',
    limitations:
      'Not connected today. Current maps display synthetic coordinates and clearly labeled simulated/Haversine fallback ETAs.',
  },
  {
    id: 'connectivity-resilience',
    domain: 'Connectivity-Resilient Workflows',
    title: 'Offline Queue Hardening & Conflict Recovery',
    status: 'PROPOSED',
    horizon: 'NEAR_TERM',
    priority: 'High',
    iconKey: 'wifi-off',
    summary:
      'Strengthens field draft persistence, retry queues, and explicit conflict resolution for intermittent mobile networks.',
    problem:
      'Field crews and patients in low-signal areas risk losing updates or misreading unsubmitted drafts as confirmed server changes.',
    howItWorks:
      'Expands existing ONLINE_ONLY_EVENT_TYPES safeguards and idempotency keys with clearer local-vs-server state indicators and human conflict review screens.',
    benefit:
      'Reduces duplicate submissions and prevents silent state overwrites when connectivity drops and returns.',
    dependencies: 'Service-worker caching policy, server idempotency validation, and field UX testing on constrained devices.',
    requiredApprovals: 'Internal security and UX review regarding local device storage retention.',
    limitations:
      'Critical authoritative transitions (such as dispatch overrides or referral acceptance) must remain online-only until reconciled.',
  },
  {
    id: 'multilingual-accessibility',
    domain: 'Multilingual & Accessibility',
    title: 'Native Language Review & Enhanced Accessibility',
    status: 'IN_PROGRESS',
    horizon: 'NEAR_TERM',
    priority: 'Medium',
    iconKey: 'languages',
    summary:
      'Replaces draft Hindi/Punjabi UI and assistant strings with human-reviewed translations and deepens keyboard, contrast, and screen-reader testing.',
    problem:
      'Patients and families need accurate, culturally clear guidance in local languages without relying on machine-drafted phrasing.',
    howItWorks:
      'Pairs reviewed locale dictionaries with WCAG AA+ audits, live-region announcements, reduced-motion checks, and verified regional TTS voice availability.',
    benefit:
      'Lowers comprehension barriers across diverse regional communities and assistive-technology users.',
    dependencies: 'Qualified Hindi/Punjabi medical-communications reviewers and browser voice availability testing.',
    requiredApprovals: 'Language and safety-text sign-off before removing draft notices.',
    limitations:
      'Current Hindi and Punjabi chatbot prompts carry draft labels and require browser-installed regional voices for spoken output.',
  },

  // --- PHASE B: MEDIUM-TERM PARTNER & HOSPITAL NETWORK ---
  {
    id: 'multi-operator-fleet',
    domain: 'Partner & Ambulance Network',
    title: 'Multi-Operator Ambulance Network Onboarding',
    status: 'PARTNER_APPROVAL',
    horizon: 'MEDIUM_TERM',
    priority: 'High',
    iconKey: 'ambulance',
    summary:
      'Extends the coordination fabric to onboard multiple independent public, hospital-owned, and private ambulance operators with scoped tenant isolation.',
    problem:
      'Separate fleets maintain isolated visibility, making regional readiness hard to assess during peak demand.',
    howItWorks:
      'Uses existing organisation-scoped RBAC and TRUSTNET verification states so each operator manages its own vehicles while sharing agreed availability metadata.',
    benefit:
      'Broadens verified coordination visibility for dispatchers without transferring dispatch authority away from authorised teams.',
    dependencies: 'Operator onboarding procedures, credential verification rules, and SLA/privacy agreements.',
    requiredApprovals: 'Signed MOUs, EMS authority authorisation, and data-governance clearance from each participating operator.',
    limitations:
      'No real external ambulance operators are connected to this prototype.',
  },
  {
    id: 'closed-loop-referrals',
    domain: 'Closed-Loop Referrals',
    title: 'Inter-Hospital Referral Exchange & Bed Ledger Integration',
    status: 'PARTNER_APPROVAL',
    horizon: 'MEDIUM_TERM',
    priority: 'High',
    iconKey: 'building',
    summary:
      'Expands referral_requests and v_hospital_capacity_reconciliation into a multi-facility handshake with verified department-level bed ledgers.',
    problem:
      'Patients can be transferred before receiving departments confirm readiness, equipment, or specialist coverage.',
    howItWorks:
      'Requires explicit hospital ACCEPT, DECLINE, or NEEDS_CLARIFICATION decisions and tracks capacity confirmation timestamps separately from static capability lists.',
    benefit:
      'Reduces unconfirmed transfers and clarifies handover expectations between sending teams and emergency departments.',
    dependencies: 'Active hospital participation, shift-level staff workflows, and reconciliation audit procedures.',
    requiredApprovals: 'Hospital administration, clinical governance committees, and privacy/legal review.',
    limitations:
      'Current bed ledger reconciliation records zero live hospital rows in the demo environment and honestly displays UNCONFIRMED.',
  },
  {
    id: 'authorised-healthcare-integrations',
    domain: 'Secure External Integrations',
    title: 'Standards-Based Healthcare & Registry Adapters',
    status: 'EXTERNAL_INTEGRATION',
    horizon: 'MEDIUM_TERM',
    priority: 'Medium',
    iconKey: 'network',
    summary:
      'Explores authorised, consent-gated adapters for hospital HMIS/EHR systems and national public-health digital standards (such as ABDM or blood-bank registries) if approved.',
    problem:
      'Manual re-entry across hospital systems slows handovers and introduces transcription drift.',
    howItWorks:
      'Places isolated, audited adapter boundaries behind explicit consent tokens, strict field minimisation, and schema validation (e.g., HL7 FHIR where supported).',
    benefit:
      'Could reduce duplicate data entry and improve pre-arrival record continuity once formal partnerships exist.',
    dependencies: 'Sandbox API credentials, mutual TLS/auth standards, legal data-processing terms, and interoperability certification.',
    requiredApprovals: 'Relevant government/registry approvals, hospital IT security clearance, and patient-consent compliance review.',
    limitations:
      'None of ABDM, e-RaktKosh, HMIS, EHR, or SMS gateways are integrated or claimed as active today.',
  },
  {
    id: 'rural-reachability-coverage',
    domain: 'Coverage Guard & Geography',
    title: 'Rural Reachability & Neighboring-District Coverage Insights',
    status: 'PROPOSED',
    horizon: 'MEDIUM_TERM',
    priority: 'Medium',
    iconKey: 'map-pin',
    summary:
      'Extends Coverage Guard from local demo zones to highlight underserved corridors, staging opportunities, and cross-district reserve gaps.',
    problem:
      'Emergency response disparities disproportionately affect rural and peri-urban areas far from major trauma hubs.',
    howItWorks:
      'Combines PostGIS spatial queries with historical de-identified coverage snapshots to surface gap alerts to planners and dispatch leads.',
    benefit:
      'Helps regional planners inspect where response coverage thins out without making automated allocation decisions.',
    dependencies: 'Validated regional boundary datasets, historical anonymised demand records, and road-network graphs.',
    requiredApprovals: 'District health authority collaboration for non-synthetic geographic planning.',
    limitations:
      'Current coverage insights operate purely on synthetic Tricity regional demonstration zones.',
  },

  // --- PHASE C: LONG-TERM ANALYTICS, GOVERNANCE & SCALE ---
  {
    id: 'advanced-operational-analytics',
    domain: 'Operational Analytics',
    title: 'Cross-Organisation Operational & Freshness Analytics',
    status: 'PROPOSED',
    horizon: 'LONG_TERM',
    priority: 'Medium',
    iconKey: 'bar-chart',
    summary:
      'Delivers aggregated, de-identified turnaround, handover-match, referral-response, and TRUSTNET freshness benchmarks across consenting organisations.',
    problem:
      'Operations teams lack comparable, provenance-backed visibility into bottlenecks across intake, dispatch, and receiving departments.',
    howItWorks:
      'Aggregates canonical database views with strict minimum-cohort thresholds so individual patients or confidential records cannot be re-identified.',
    benefit:
      'Supports evidence-based staffing, training, and process reviews using honest, reproducible definitions.',
    dependencies: 'Clean historical operational data, data-retention policies, and minimum-aggregation privacy rules.',
    requiredApprovals: 'Participating organisation data-sharing governance approvals.',
    limitations:
      'Current dashboard analytics reflect synthetic demonstration records and cannot be cited as real clinical outcomes.',
  },
  {
    id: 'improved-auditability-reporting',
    domain: 'Auditability & Reporting',
    title: 'Structured Governance Exports & Evidence SLA Reviews',
    status: 'PROPOSED',
    horizon: 'LONG_TERM',
    priority: 'Medium',
    iconKey: 'file-check',
    summary:
      'Enhances redacted CSV/report exports, evidence-expiry SLA tracking, and tamper-evident review trails for formal oversight audits.',
    problem:
      'Multi-party emergency coordination requires verifiable accountability records that do not expose sensitive personal data unnecessarily.',
    howItWorks:
      'Builds on existing audit_events, Pino log redaction, and Admin CSV exports with configurable retention rules and reviewer sign-off checklists.',
    benefit:
      'Makes compliance reviews, post-incident debriefs, and verification-renewal audits faster and safer.',
    dependencies: 'Formal legal retention schedules, immutable archive storage, and independent security auditing.',
    requiredApprovals: 'Legal, privacy-officer, and external auditor review prior to production compliance claims.',
    limitations:
      'Prototype audit tools support transparency but do not constitute legal certification or regulatory accreditation.',
  },
  {
    id: 'optional-cloud-ai-eval',
    domain: 'AI Assistance & Evaluation',
    title: 'Optional Generative Synthesis & Safety Evaluation Suite',
    status: 'FUTURE_POSSIBILITY',
    horizon: 'LONG_TERM',
    priority: 'Exploratory',
    iconKey: 'sparkles',
    summary:
      'Explores optional pluggable cloud or self-hosted LLM synthesis layered onto the existing orchestrator with automated safety, citation, and refusal benchmarks.',
    problem:
      'Template-grounded retrieval excels at exact accuracy but offers limited phrasing flexibility for nuanced multi-part questions.',
    howItWorks:
      'Uses existing provider interfaces (OpenAI-compatible / Gemini) behind strict system prompts, RAG citation grounding, rate limits, and ongoing adversarial QA checks.',
    benefit:
      'Could improve conversational clarity while retaining full role isolation and refusal guarantees.',
    dependencies: 'Approved API credentials or local model hosting, budget limits, PII redaction filters, and evaluation datasets.',
    requiredApprovals: 'Owner budget approval, data-residency clearance, and privacy assessment before sending any query externally.',
    limitations:
      'Unconfigured today. No external LLM receives user queries, and AI assistants never diagnose, prescribe, or dispatch.',
  },
  {
    id: 'surge-simulation-cost-clarity',
    domain: 'Ecosystem & Preparedness',
    title: 'Surge Rehearsals & Transparent Care-Cost Ranges',
    status: 'FUTURE_POSSIBILITY',
    horizon: 'LONG_TERM',
    priority: 'Exploratory',
    iconKey: 'radar',
    summary:
      'Proposes isolated mass-incident rehearsal simulations for preparedness training plus verified care-estimate ranges that never override clinical eligibility.',
    problem:
      'Teams rarely get safe environments to rehearse surge handoffs, and families often lack transparent cost context during non-emergency referrals.',
    howItWorks:
      'Extends the existing synthetic-only simulation sandbox into multi-role tabletop drills, strictly walled off from live operational queues.',
    benefit:
      'Improves team preparedness under stress and promotes financial transparency only after clinical suitability is addressed.',
    dependencies: 'Dedicated sandbox isolation, validated cost-estimate schemas, and hospital/authority participation.',
    requiredApprovals: 'Emergency management authorities and ethical/policy review confirming cost never blocks urgent care.',
    limitations:
      'Conceptual research direction only. No real disaster coordination or pricing integrations exist today.',
  },
];
