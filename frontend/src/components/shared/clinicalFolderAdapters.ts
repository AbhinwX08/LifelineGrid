import type { ClinicianPacketDetailPayload } from '../../services/clinician.service';
import type { SharedClinicalPacketPayload } from '../../services/coordination.service';
import type { ReferralRecord } from '../../services/referrals.service';
import type { ClinicalFolderSheet } from '../ui/FrostedClinicalFolder';

function fmtUtc(ts: string | null | undefined): string {
  if (!ts) return 'Not recorded';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Not recorded';
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function strOrUnavailable(v: unknown, fallback = 'Not recorded'): string {
  if (typeof v === 'string' && v.trim().length > 0) return v.trim();
  if (typeof v === 'number') return String(v);
  return fallback;
}

/**
 * Maps an authorized ClinicianPacketDetailPayload to the 4 canonical
 * Clinical Referral Packet sheets. Strictly zero fabricated data.
 */
export function buildClinicianFolderSheets(
  detail: ClinicianPacketDetailPayload
): ClinicalFolderSheet[] {
  const { packet, versions, notes, documents, clarifications, decisions } = detail;
  const latestVersion = versions[0] ?? null;
  const payload = (latestVersion?.summary_payload ?? packet.latest_summary_payload ?? {}) as Record<string, unknown>;

  // Sheet 1 — Referral Summary
  const sheet1: ClinicalFolderSheet = {
    id: 'referral-summary',
    code: 'Sheet 01',
    title: 'Referral Summary',
    subtitle: `${packet.status.replaceAll('_', ' ')} · v${packet.current_packet_version}`,
    status: packet.status === 'ACCEPTED' || packet.status === 'HANDOVER_ACKNOWLEDGED' ? 'verified' : 'partial',
    statusLabel: packet.status.replaceAll('_', ' '),
    source: packet.sending_org_name.replace(/\s*\[DEMO\]/gi, ''),
    updatedAt: fmtUtc(packet.updated_at),
    previewLines: [
      { label: 'Reference', value: packet.public_token_reference ?? packet.mission_code },
      { label: 'Capability', value: packet.required_capability_code },
      { label: 'Priority Basis', value: strOrUnavailable(packet.clinical_priority_basis) },
      { label: 'Status', value: packet.status.replaceAll('_', ' ') },
    ],
    fields: [
      { label: 'Referral Reference', value: packet.public_token_reference ?? packet.mission_code, mono: true },
      { label: 'Mission Code', value: packet.mission_code, mono: true },
      { label: 'Reason / Priority Basis', value: strOrUnavailable(packet.clinical_priority_basis) },
      { label: 'Referring Organisation', value: packet.sending_org_name.replace(/\s*\[DEMO\]/gi, '') },
      { label: 'Receiving Hospital', value: packet.receiving_hospital_name?.replace(/\s*\[DEMO\]/gi, '') ?? 'Pending assignment' },
      { label: 'Created At', value: fmtUtc(packet.created_at), mono: true },
      { label: 'Current Status', value: packet.status.replaceAll('_', ' '), mono: true },
      { label: 'Capacity Confirmation', value: (packet.capacity_confirmation_state ?? 'UNCONFIRMED').replaceAll('_', ' '), mono: true },
      { label: 'ETA Provenance', value: packet.is_simulated_eta ? `${packet.eta_source ?? 'SIMULATED'} (simulated)` : (packet.eta_source ?? 'Unavailable'), mono: true },
    ],
  };

  // Sheet 2 — Clinical Information
  const observations = strOrUnavailable(payload['observations'] ?? payload['summary'], '');
  const patientReported = strOrUnavailable(payload['patientReportedInfo'], '');
  const hasClinicalContent = Boolean(observations || patientReported || notes.length > 0);
  const sheet2: ClinicalFolderSheet = {
    id: 'clinical-info',
    code: 'Sheet 02',
    title: 'Clinical Information',
    subtitle: `${versions.length} packet version${versions.length === 1 ? '' : 's'} · ${notes.length} note${notes.length === 1 ? '' : 's'}`,
    status: hasClinicalContent ? (latestVersion ? 'verified' : 'partial') : 'unavailable',
    statusLabel: hasClinicalContent ? `v${packet.current_packet_version}` : 'Unavailable',
    source: latestVersion?.author_name?.replace(/\s*\[DEMO\]/gi, '') ?? latestVersion?.information_provenance ?? 'No author recorded',
    updatedAt: fmtUtc(latestVersion?.created_at ?? packet.updated_at),
    previewLines: [
      { label: 'Observations', value: observations || 'Not recorded' },
      { label: 'Notes', value: `${notes.length} recorded` },
      { label: 'Provenance', value: latestVersion?.information_provenance ?? 'UNKNOWN' },
      { label: 'Clarifications', value: `${clarifications.length} total` },
    ],
    fields: [
      { label: 'Packet Provenance', value: latestVersion?.information_provenance ?? 'UNAVAILABLE', mono: true },
      { label: 'Latest Author', value: latestVersion?.author_name?.replace(/\s*\[DEMO\]/gi, '') ?? 'Not recorded' },
      { label: 'Change Reason', value: latestVersion?.change_reason ?? packet.latest_change_reason ?? 'Not recorded' },
      { label: 'Patient-Reported Info', value: patientReported || 'Not recorded' },
      { label: 'Care-Team Notes Count', value: `${notes.length} recorded`, mono: true },
      { label: 'Open Clarifications', value: String(packet.open_clarifications), mono: true },
    ],
    notes: observations
      ? observations
      : notes[0]?.body ?? null,
    missingNotice: hasClinicalContent
      ? null
      : 'No structured clinical observations or care-team notes have been submitted for this referral yet.',
  };

  // Sheet 3 — Medication & Allergy Summary
  const allergiesRaw = strOrUnavailable(payload['allergiesReported'], '');
  const historyRaw = strOrUnavailable(payload['medicalHistoryReported'], '');
  const hasAllergyOrMed = Boolean(allergiesRaw || historyRaw);
  const sheet3: ClinicalFolderSheet = {
    id: 'medication-allergy',
    code: 'Sheet 03',
    title: 'Medication & Allergy',
    subtitle: hasAllergyOrMed ? 'Reported in packet' : 'EHR / ABDM not connected',
    status: hasAllergyOrMed ? 'partial' : 'unavailable',
    statusLabel: hasAllergyOrMed ? 'Reported' : 'Unavailable',
    source: hasAllergyOrMed
      ? (latestVersion?.author_name?.replace(/\s*\[DEMO\]/gi, '') ?? 'Referral packet')
      : 'No EHR/ABDM ledger',
    updatedAt: hasAllergyOrMed ? fmtUtc(latestVersion?.created_at) : null,
    previewLines: [
      { label: 'Allergies', value: allergiesRaw || 'Unknown / Unavailable' },
      { label: 'History', value: historyRaw || 'Unknown / Unavailable' },
      { label: 'Medication List', value: 'Unavailable (no EHR)' },
      { label: 'Verified Status', value: 'Not externally verified' },
    ],
    fields: [
      { label: 'Reported Allergies', value: allergiesRaw || 'Unknown — not recorded in packet' },
      { label: 'Reported Medical History', value: historyRaw || 'Unknown — not recorded in packet' },
      { label: 'Medication Ledger', value: 'Unavailable (no EHR/ABDM connector active)' },
      { label: 'Source', value: hasAllergyOrMed ? 'Packet submission (self/crew-reported)' : 'Unavailable' },
      { label: 'Last Updated', value: hasAllergyOrMed ? fmtUtc(latestVersion?.created_at) : 'Unavailable', mono: true },
    ],
    missingNotice:
      'Unknown or empty medication/allergy fields MUST NOT be interpreted as negative findings. Confirm directly with the patient or receiving care team.',
  };

  // Sheet 4 — Handover & Supporting Documents
  const handoverNotes = strOrUnavailable(payload['handoverNotes'], '');
  const latestDecision = decisions[decisions.length - 1] ?? null;
  const hasDocs = documents.length > 0 || Boolean(handoverNotes) || Boolean(latestDecision);
  const sheet4: ClinicalFolderSheet = {
    id: 'handover-docs',
    code: 'Sheet 04',
    title: 'Handover & Docs',
    subtitle: `${documents.length} file${documents.length === 1 ? '' : 's'} · ${decisions.length} decision${decisions.length === 1 ? '' : 's'}`,
    status: documents.length > 0 ? 'verified' : hasDocs ? 'partial' : 'unavailable',
    statusLabel: documents.length > 0 ? `${documents.length} Doc${documents.length === 1 ? '' : 's'}` : hasDocs ? 'Partial' : 'No Files',
    source: documents[0]?.visibility_scope ?? (latestDecision ? latestDecision.hospital_name : 'Pending handover'),
    updatedAt: fmtUtc(documents[0]?.created_at ?? latestDecision?.decided_at ?? packet.updated_at),
    previewLines: [
      { label: 'Documents', value: `${documents.length} attached` },
      { label: 'Arrival Status', value: (packet.arrival_status ?? 'NOT_DISPATCHED').replaceAll('_', ' ') },
      { label: 'Hospital Decision', value: latestDecision?.decision ?? 'Pending' },
      { label: 'Review State', value: packet.latest_review_outcome ?? 'AWAITING_REVIEW' },
    ],
    fields: [
      { label: 'Attached Documents', value: documents.length > 0 ? documents.map((d) => d.document_kind).join(', ') : 'None attached' },
      { label: 'Arrival Status', value: (packet.arrival_status ?? 'NOT_DISPATCHED').replaceAll('_', ' '), mono: true },
      { label: 'Latest Hospital Decision', value: latestDecision ? `${latestDecision.decision} (${latestDecision.hospital_name})` : 'No decision yet' },
      { label: 'Clinician Review Outcome', value: packet.latest_review_outcome ?? 'AWAITING_REVIEW', mono: true },
      { label: 'Token State', value: packet.token_state ?? 'Not issued', mono: true },
      { label: 'Handover Note', value: handoverNotes || 'Not recorded' },
    ],
    missingNotice:
      documents.length === 0
        ? 'No supporting PDF or imaging files are attached (PACS/LIS feeds are not configured in this environment).'
        : null,
  };

  return [sheet1, sheet2, sheet3, sheet4];
}

/**
 * Maps a Hospital-scoped ReferralRecord (from /hospitals/:id/incoming-referrals)
 * strictly without exposing clinician-only or unauthorized records.
 */
export function buildHospitalReferralFolderSheets(r: ReferralRecord): ClinicalFolderSheet[] {
  const openClarifications = r.clarifications.filter((c) => c.status === 'OPEN').length;

  const sheet1: ClinicalFolderSheet = {
    id: `hosp-summary-${r.id}`,
    code: 'Sheet 01',
    title: 'Referral Summary',
    subtitle: `${r.status.replaceAll('_', ' ')} · Attempt #${r.attemptSequence}`,
    status: r.status === 'ACCEPTED' || r.status === 'HANDOVER_ACKNOWLEDGED' ? 'verified' : 'partial',
    statusLabel: r.status.replaceAll('_', ' '),
    source: r.sendingOrganizationName ?? 'Dispatch',
    updatedAt: fmtUtc(r.updatedAt),
    previewLines: [
      { label: 'Ref', value: r.publicReference ?? r.missionCode },
      { label: 'Capability', value: r.requiredCapabilityCode },
      { label: 'Category', value: r.incidentCategoryCode ?? 'GENERAL' },
      { label: 'Status', value: r.status.replaceAll('_', ' ') },
    ],
    fields: [
      { label: 'Referral Reference', value: r.publicReference ?? r.missionCode, mono: true },
      { label: 'Mission Code', value: r.missionCode, mono: true },
      { label: 'Mission State', value: r.missionState, mono: true },
      { label: 'Sending Organisation', value: r.sendingOrganizationName ?? 'Dispatch' },
      { label: 'Required Capability', value: r.requiredCapabilityCode, mono: true },
      { label: 'Required Setup Tags', value: r.requiredSetupTags.length > 0 ? r.requiredSetupTags.join(', ') : 'None specified' },
      { label: 'Created At', value: fmtUtc(r.createdAt), mono: true },
      { label: 'Expires At', value: fmtUtc(r.expiresAt), mono: true },
      { label: 'Version', value: `v${r.versionNumber}`, mono: true },
    ],
  };

  const sheet2: ClinicalFolderSheet = {
    id: `hosp-ops-${r.id}`,
    code: 'Sheet 02',
    title: 'Capacity & Arrival',
    subtitle: r.capacityConfirmationState.replaceAll('_', ' '),
    status: r.capacityConfirmationState === 'CONFIRMED_AVAILABLE' ? 'verified' : 'partial',
    statusLabel: r.capacityConfirmationState === 'CONFIRMED_AVAILABLE' ? 'Confirmed' : 'Unconfirmed',
    source: r.etaSource ?? 'Dispatch operational record',
    updatedAt: fmtUtc(r.etaUpdatedAt ?? r.updatedAt),
    previewLines: [
      { label: 'Ambulance', value: r.assignedAmbulanceCode ?? 'Unassigned' },
      { label: 'Arrival', value: r.arrivalStatus.replaceAll('_', ' ') },
      { label: 'Capacity', value: r.capacityConfirmationState.replaceAll('_', ' ') },
      { label: 'ETA Source', value: r.isSimulatedEta ? 'SIMULATED' : (r.etaSource ?? 'Unavailable') },
    ],
    fields: [
      { label: 'Assigned Ambulance', value: r.assignedAmbulanceCode ?? 'Unassigned', mono: true },
      { label: 'Arrival Status', value: r.arrivalStatus.replaceAll('_', ' '), mono: true },
      { label: 'Capacity Confirmation', value: r.capacityConfirmationState.replaceAll('_', ' '), mono: true },
      { label: 'Receiving Instructions', value: r.receivingInstructions ?? 'Not recorded' },
      { label: 'Accepted By', value: r.acceptedByName ?? 'Not accepted yet' },
      { label: 'ETA Provenance', value: r.isSimulatedEta ? `${r.etaSource ?? 'HAVERSINE'} (simulated)` : (r.etaSource ?? 'Unavailable'), mono: true },
    ],
  };

  const sheet3: ClinicalFolderSheet = {
    id: `hosp-clar-${r.id}`,
    code: 'Sheet 03',
    title: 'Clarifications',
    subtitle: `${r.clarifications.length} thread${r.clarifications.length === 1 ? '' : 's'} · ${openClarifications} open`,
    status: openClarifications > 0 ? 'partial' : r.clarifications.length > 0 ? 'verified' : 'unavailable',
    statusLabel: openClarifications > 0 ? `${openClarifications} Open` : r.clarifications.length > 0 ? 'Answered' : 'None',
    source: 'Referral clarification log',
    updatedAt: fmtUtc(r.clarifications[r.clarifications.length - 1]?.requestedAt ?? r.updatedAt),
    previewLines: [
      { label: 'Total', value: String(r.clarifications.length) },
      { label: 'Open', value: String(openClarifications) },
      { label: 'Latest', value: r.clarifications[r.clarifications.length - 1]?.status ?? 'None' },
      { label: 'Decline Code', value: r.declineReasonCode ?? 'None' },
    ],
    fields: r.clarifications.length > 0
      ? r.clarifications.slice(0, 4).map((c, idx) => ({
          label: `Q${idx + 1} (${c.status})`,
          value: c.responseText ? `${c.question} → ${c.responseText}` : c.question,
        }))
      : [
          { label: 'Status', value: 'No clarification questions logged for this referral.' },
          { label: 'Decline Reason', value: r.declineReasonCode ?? 'Not declined' },
        ],
    missingNotice:
      'Viewing documents or clarifications does not accept the referral. Use the explicit Accept / Decline / Clarify controls below.',
  };

  const sheet4: ClinicalFolderSheet = {
    id: `hosp-attachments-${r.id}`,
    code: 'Sheet 04',
    title: 'Clinical Attachments',
    subtitle: 'Role-scoped summary',
    status: 'unavailable',
    statusLabel: 'Unavailable',
    source: 'Hospital referral endpoint',
    updatedAt: null,
    previewLines: [
      { label: 'Diagnostic Files', value: 'Not attached' },
      { label: 'Med/Allergy', value: 'Clinician review scope' },
      { label: 'PACS / LIS', value: 'Not configured' },
      { label: 'Access', value: 'Hospital ops only' },
    ],
    fields: [
      { label: 'Supporting Files', value: 'No external documents attached to this referral.' },
      { label: 'Clinician-Only Notes', value: 'Restricted to authorized clinician review workspace.' },
    ],
    missingNotice:
      'No supporting documents have been attached to this referral. Clinician-only packet notes are intentionally hidden in the hospital operations queue.',
  };

  return [sheet1, sheet2, sheet3, sheet4];
}

/**
 * Maps authorized Ambulance Crew shared coordination packet to compact handover sheets.
 */
export function buildCrewHandoverFolderSheets(
  packet: SharedClinicalPacketPayload
): ClinicalFolderSheet[] {
  const latest = packet.versions[0] ?? null;
  const sp = latest?.summary_payload ?? {};
  const handoverReady = packet.handoverReadiness.isComplete;

  return [
    {
      id: 'crew-ref',
      code: 'Handover 01',
      title: 'Referral & Destination',
      subtitle: packet.referralRequest?.receiving_hospital_name ?? 'Awaiting hospital',
      status: packet.referralRequest ? 'partial' : 'unavailable',
      statusLabel: packet.referralRequest ? packet.referralRequest.status.replaceAll('_', ' ') : 'Pending',
      source: latest?.information_provenance ?? 'Mission record',
      updatedAt: fmtUtc(packet.referralRequest?.updated_at ?? latest?.created_at),
      previewLines: [],
      fields: [
        { label: 'Mission Code', value: packet.mission.missionCode, mono: true },
        { label: 'Receiving Hospital', value: packet.referralRequest?.receiving_hospital_name?.replace(/\s*\[DEMO\]/gi, '') ?? 'Awaiting acceptance' },
        { label: 'Packet Stage', value: packet.packetStage.replaceAll('_', ' '), mono: true },
        { label: 'Packet Version', value: packet.referralRequest ? `v${packet.referralRequest.current_packet_version}` : 'Not submitted', mono: true },
        { label: 'Open Clarifications', value: String(packet.openClarificationsCount), mono: true },
      ],
    },
    {
      id: 'crew-summary',
      code: 'Handover 02',
      title: 'Handover Summary',
      subtitle: handoverReady ? 'Checklist complete' : `${packet.handoverReadiness.missingFields.length} missing`,
      status: handoverReady ? 'verified' : latest ? 'partial' : 'unavailable',
      statusLabel: handoverReady ? 'Ready' : latest ? 'Partial' : 'Empty',
      source: latest?.author_name?.replace(/\s*\[DEMO\]/gi, '') ?? 'Crew entry',
      updatedAt: fmtUtc(latest?.created_at),
      previewLines: [],
      fields: [
        { label: 'Observations', value: strOrUnavailable(sp.observations ?? sp.summary) },
        { label: 'Handover Notes', value: strOrUnavailable(sp.handoverNotes) },
        { label: 'Provenance', value: latest?.information_provenance ?? 'Not submitted', mono: true },
        { label: 'Missing Fields', value: packet.handoverReadiness.missingFields.length > 0 ? packet.handoverReadiness.missingFields.join(', ') : 'None' },
      ],
      missingNotice: packet.handoverReadiness.disclaimer,
    },
    {
      id: 'crew-docs',
      code: 'Handover 03',
      title: 'Supporting Docs',
      subtitle: 'Crew-authorized view',
      status: 'unavailable',
      statusLabel: 'No Files',
      source: 'Coordination packet',
      updatedAt: fmtUtc(latest?.created_at),
      previewLines: [],
      fields: [
        { label: 'Attached Files', value: 'No supporting documents attached.' },
        { label: 'Assigned Clinicians', value: packet.assignedClinicians.length > 0 ? packet.assignedClinicians.map((c) => c.display_name.replace(/\s*\[DEMO\]/gi, '')).join(', ') : 'Pending review assignment' },
        { label: 'Latest Review', value: packet.reviews[0]?.review_outcome ?? 'AWAITING_REVIEW', mono: true },
      ],
      missingNotice:
        'Crew view is restricted to authorized handover fields only. Clinician-only records remain isolated.',
    },
  ];
}
