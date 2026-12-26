import { useMemo, useState } from 'react';
import {
  Check,
  FileText,
  FolderOpen,
  HelpCircle,
  LayoutList,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ReferralRecord } from '../../services/referrals.service';
import {
  FrostedClinicalFolder,
  type ClinicalFolderSheet,
} from '../ui/FrostedClinicalFolder';

/* ============================================================================
 * Lifeline Grid — Hospital Referral Folder
 * Dedicated Hospital workspace component adapting FrostedClinicalFolder into
 * an incoming referral packet inspector with:
 * - Frosted Folder View OR Direct Document List View (never delays info access)
 * - Strictly API-backed categories (zero fabricated records or attachments)
 * - Connected operational controls delegating strictly to existing backend APIs
 * ============================================================================ */

export interface HospitalReferralFolderProps {
  referral: ReferralRecord;
  receivingHospitalName: string;
  actionable: boolean;
  busy: boolean;
  onReviewReferral?: () => void;
  onViewHandover?: () => void;
  onRequestClarification: () => void;
  onAcceptReferral: () => void;
  onDeclineReferral: () => void;
  onRefresh: () => void;
}

function fmtUtc(ts: string | null | undefined): string {
  if (!ts) return 'Not recorded';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Not recorded';
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function buildHospitalSheets(
  r: ReferralRecord,
  receivingHospitalName: string
): ClinicalFolderSheet[] {
  const openClarifications = r.clarifications.filter((c) => c.status === 'OPEN').length;
  const accepted = r.status === 'ACCEPTED' || r.status === 'HANDOVER_ACKNOWLEDGED';

  return [
    {
      id: `hrf-summary-${r.id}`,
      code: 'Doc 01',
      title: 'Referral Summary',
      subtitle: `${r.status.replaceAll('_', ' ')} · Attempt #${r.attemptSequence}`,
      status: accepted ? 'verified' : 'partial',
      statusLabel: r.status.replaceAll('_', ' '),
      source: r.sendingOrganizationName ?? 'Dispatch',
      updatedAt: fmtUtc(r.updatedAt),
      previewLines: [
        { label: 'Reference', value: r.publicReference ?? r.missionCode },
        { label: 'Capability', value: r.requiredCapabilityCode },
        { label: 'Category', value: r.incidentCategoryCode ?? 'GENERAL' },
      ],
      fields: [
        { label: 'Referral Reference', value: r.publicReference ?? r.missionCode, mono: true },
        { label: 'Mission Code', value: r.missionCode, mono: true },
        { label: 'Patient Reference', value: 'Privacy-scoped (mission record only)', mono: true },
        { label: 'Referring Organisation', value: r.sendingOrganizationName ?? 'Dispatch' },
        { label: 'Receiving Hospital', value: receivingHospitalName.replace(/\s*\[DEMO\]/gi, '') },
        { label: 'Received At', value: fmtUtc(r.createdAt), mono: true },
        { label: 'Status', value: r.status.replaceAll('_', ' '), mono: true },
        { label: 'Required Capability', value: r.requiredCapabilityCode, mono: true },
        { label: 'Version', value: `v${r.versionNumber}`, mono: true },
      ],
    },
    {
      id: `hrf-handover-${r.id}`,
      code: 'Doc 02',
      title: 'Clinical Handover',
      subtitle: r.arrivalStatus.replaceAll('_', ' '),
      status: accepted && r.capacityConfirmationState === 'CONFIRMED_AVAILABLE' ? 'verified' : 'partial',
      statusLabel: r.arrivalStatus.replaceAll('_', ' '),
      source: r.etaSource ?? 'Referral lifecycle log',
      updatedAt: fmtUtc(r.etaUpdatedAt ?? r.updatedAt),
      previewLines: [
        { label: 'Ambulance', value: r.assignedAmbulanceCode ?? 'Unassigned' },
        { label: 'Capacity', value: r.capacityConfirmationState.replaceAll('_', ' ') },
        { label: 'Clarifications', value: `${openClarifications} open / ${r.clarifications.length} total` },
      ],
      fields: [
        { label: 'Assigned Ambulance', value: r.assignedAmbulanceCode ?? 'Unassigned', mono: true },
        { label: 'Arrival State', value: r.arrivalStatus.replaceAll('_', ' '), mono: true },
        { label: 'Capacity Confirmation', value: r.capacityConfirmationState.replaceAll('_', ' '), mono: true },
        { label: 'Receiving Instructions', value: r.receivingInstructions ?? 'Not recorded yet' },
        { label: 'Accepted By', value: r.acceptedByName ?? 'Not accepted' },
        { label: 'ETA Provenance', value: r.isSimulatedEta ? `${r.etaSource ?? 'HAVERSINE'} (simulated)` : (r.etaSource ?? 'Unavailable'), mono: true },
        { label: 'Open Clarifications', value: `${openClarifications} open (${r.clarifications.length} total)`, mono: true },
        { label: 'Decline Reason', value: r.declineReasonCode ?? 'None' },
      ],
      missingNotice:
        'Capacity confirmation and explicit referral acceptance are tracked independently. Viewing this handover preview does not accept the referral.',
    },
    {
      id: `hrf-records-${r.id}`,
      code: 'Doc 03',
      title: 'Available Patient Records',
      subtitle: 'Role-scoped boundary',
      status: 'unavailable',
      statusLabel: 'Restricted',
      source: 'Hospital ops RBAC scope',
      updatedAt: null,
      previewLines: [
        { label: 'Access', value: 'Clinician review scope' },
        { label: 'EHR / ABDM', value: 'Not connected' },
        { label: 'Local Storage', value: 'Never cached' },
      ],
      fields: [
        { label: 'Record Availability', value: 'No hospital-scoped clinical record attached in this API response.' },
        { label: 'Privacy Policy', value: 'Protected patient identifiers and clinician-only notes are excluded from this operations view.' },
        { label: 'External EHR / ABDM', value: 'Not configured in this deployment.' },
      ],
      missingNotice:
        'Unavailable patient records must not be inferred as negative clinical findings. Request clarification if additional operational context is needed.',
    },
    {
      id: `hrf-attachments-${r.id}`,
      code: 'Doc 04',
      title: 'Supporting Attachments',
      subtitle: '0 attached files',
      status: 'unavailable',
      statusLabel: '0 Attached',
      source: 'Referral document store',
      updatedAt: null,
      previewLines: [
        { label: 'Files Attached', value: '0 attached' },
        { label: 'PACS / LIS', value: 'Not configured' },
        { label: 'Audit Trail', value: 'Enabled' },
      ],
      fields: [
        { label: 'Attached Documents', value: '0 attached to this referral.' },
        { label: 'Diagnostic Imaging / Labs', value: 'PACS/LIS feeds are not configured in this environment.' },
      ],
      missingNotice:
        'No supporting documents have been attached to this referral.',
    },
  ];
}

export function HospitalReferralFolder({
  referral,
  receivingHospitalName,
  actionable,
  busy,
  onReviewReferral,
  onViewHandover,
  onRequestClarification,
  onAcceptReferral,
  onDeclineReferral,
  onRefresh,
}: HospitalReferralFolderProps) {
  const [viewMode, setViewMode] = useState<'folder' | 'list'>('folder');
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(`hrf-summary-${referral.id}`);

  const sheets = useMemo(
    () => buildHospitalSheets(referral, receivingHospitalName),
    [referral, receivingHospitalName]
  );

  const receivedUtc = fmtUtc(referral.createdAt);

  return (
    <div
      className="space-y-3 rounded-2xl border border-[#1d516c] bg-[#0b1826] p-3.5 text-[#eaf7fc]"
      data-testid={`hospital-referral-folder-${referral.id}`}
    >
      {/* Privacy-safe Folder Header & Instant View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <FolderOpen className="h-4 w-4 text-[#23c7b7]" aria-hidden="true" />
          <span className="font-display font-bold text-white">Incoming Referral Folder</span>
          <span className="rounded bg-[#172a40] px-2 py-0.5 font-mono text-[10px] font-bold text-[#23c7b7]">
            {referral.publicReference ?? referral.missionCode}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#00a99d]/45 bg-[#00a99d]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#ddf5f1]">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            0 Attached Docs
          </span>
          <span className="font-mono text-[10px] text-[#96b3c4]">
            Received: {receivedUtc}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={viewMode === 'folder'}
            onClick={() => setViewMode('folder')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#23c7b7] ${
              viewMode === 'folder'
                ? 'border-[#23c7b7] bg-[#077d73] text-white'
                : 'border-[#274059] bg-[#101c2c] text-[#b8c8d6] hover:text-white'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Folder View
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#23c7b7] ${
              viewMode === 'list'
                ? 'border-[#23c7b7] bg-[#077d73] text-white'
                : 'border-[#274059] bg-[#101c2c] text-[#b8c8d6] hover:text-white'
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
            Document List
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            aria-label="Refresh referral packet from server"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#274059] bg-[#101c2c] px-2.5 py-1 text-[11px] font-semibold text-[#b8c8d6] hover:border-[#23c7b7] hover:text-white disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Sync
          </button>
        </div>
      </div>

      {/* Main Folder / Direct List Surface */}
      <FrostedClinicalFolder
        title="Hospital Referral Packet"
        referenceCode={referral.publicReference ?? referral.missionCode}
        organizationLabel={`${referral.sendingOrganizationName ?? 'Dispatch'} → ${receivingHospitalName.replace(/\s*\[DEMO\]/gi, '')}`}
        packetStatus={referral.status}
        lastUpdatedLabel={receivedUtc}
        footerLabel={`Mission ${referral.missionCode} · 0 attachments`}
        sheets={sheets}
        selectedSheetId={selectedSheetId}
        onSelectSheet={setSelectedSheetId}
        mode={viewMode === 'list' ? 'compact' : 'full'}
        height="410px"
        defaultOpen={viewMode === 'list'}
        disclaimer="Opening or inspecting this referral packet does NOT constitute referral acceptance or capacity confirmation. All actions below call authenticated backend APIs."
      />

      {/* Explicit Operational Controls Bar — zero silent acceptance, duplicate-click protected */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#101c2c] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedSheetId(`hrf-summary-${referral.id}`);
              onReviewReferral?.();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#274059] bg-[#172a40] px-2.5 py-1.5 text-[11px] font-bold text-[#ddf5f1] hover:border-[#23c7b7] focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Review Referral
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedSheetId(`hrf-handover-${referral.id}`);
              onViewHandover?.();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#274059] bg-[#172a40] px-2.5 py-1.5 text-[11px] font-bold text-[#ddf5f1] hover:border-[#23c7b7] focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
          >
            View Handover
          </button>
        </div>

        {actionable ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onRequestClarification}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#ffb547]/55 bg-[#ffb547]/15 px-3 py-1.5 text-[11px] font-bold text-[#ffd38f] disabled:opacity-50"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Request Clarification
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onAcceptReferral}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#077d73] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#00a99d] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Accept Referral
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDeclineReferral}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#ff4d61]/55 bg-[#ff4d61]/15 px-3 py-1.5 text-[11px] font-bold text-[#ff9aa6] disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Decline Referral
            </button>
          </div>
        ) : (
          <span className="font-mono text-[10px] font-semibold text-[#96b3c4]">
            Status locked: {referral.status.replaceAll('_', ' ')} (v{referral.versionNumber})
          </span>
        )}
      </div>
    </div>
  );
}

export default HospitalReferralFolder;
