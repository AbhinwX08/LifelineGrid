import { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  ClipboardPlus,
  FileCheck2,
  FileText,
  History,
  ListChecks,
  MessageSquarePlus,
  Siren,
} from 'lucide-react';
import type {
  ClinicianDepartment,
  ClinicianDocumentRow,
  ClinicianMissionSummary,
  ClinicianPacketSummary,
  ClinicianTimelineEvent,
} from '../../services/clinician.service';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import { HospitalDepartmentOverviewPanel } from '../hospital/HospitalDepartmentOverviewPanel';
import RadialOrbitalTimeline, {
  type OrbitalTimelineNode,
} from '../ui/radial-orbital-timeline';
import {
  ClinicalOrbitalWorkspaceModal,
  type OrbitalWorkspaceId,
} from './ClinicalOrbitalWorkspaceModal';
import type { ClinicianSectionId } from './ClinicianSidebar';

interface ClinicianMiddleRowProps {
  selectedPacket: ClinicianPacketSummary | null;
  packets: ClinicianPacketSummary[];
  missions: ClinicianMissionSummary[];
  timeline: ClinicianTimelineEvent[];
  documents: ClinicianDocumentRow[];
  documentCount: number;
  pendingTaskCount: number;
  onNavigate: (section: ClinicianSectionId) => void;
  onOpenNoteModal: () => void;
  onOpenClarificationModal: () => void;
  onOpenReview: (referralId?: string) => void;
}

function formatSimpleStatus(raw: string | null | undefined): string {
  if (!raw) return 'Unknown';
  const known: Record<string, string> = {
    HANDOVER_ACKNOWLEDGED: 'Handover Confirmed',
    CAPACITY_UNCONFIRMED: 'Capacity Unconfirmed',
    NEEDS_CLARIFICATION: 'Needs Review',
    PENDING: 'Pending',
    ACCEPTED: 'Accepted',
    DECLINED: 'Declined',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
    SUPERSEDED: 'Replaced',
    CLOSED: 'Closed',
    ACTIVE: 'Active',
  };
  return known[raw.toUpperCase()] ?? raw.replaceAll('_', ' ');
}

export function ClinicianMiddleRow({
  selectedPacket,
  packets,
  missions,
  timeline,
  documents,
  documentCount,
  pendingTaskCount,
  onNavigate,
  onOpenNoteModal,
  onOpenClarificationModal,
  onOpenReview,
}: ClinicianMiddleRowProps) {
  const [activeWorkspace, setActiveWorkspace] = useState<OrbitalWorkspaceId | null>(null);

  const emergencyCount = useMemo(
    () =>
      packets.filter(
        (p) => !['CLOSED', 'CANCELLED', 'HANDOVER_COMPLETE'].includes(p.mission_state)
      ).length,
    [packets]
  );

  // Five primary Orbital circles: TASKS, REPORTS, CLARIFY (unchanged), CLINICAL NOTE (unchanged), RECORDS
  const orbitalNodes = useMemo<OrbitalTimelineNode[]>(
    () => [
      {
        id: 'reports',
        title: 'Reports',
        shortLabel: 'Reports',
        category: 'Documents',
        status: documentCount > 0 ? 'completed' : 'active',
        statusLabel: documentCount > 0 ? `${documentCount} docs` : 'View',
        meta: documentCount > 0 ? `${documentCount} files` : 'No files',
        primaryLine: 'Authorized Reports',
        secondaryLine: 'Open compact report workspace.',
        summary: 'Inspect authorized reports and document metadata in place.',
        icon: FileText,
        relatedIds: ['records', 'tasks'],
        actionLabel: 'Open Reports',
        onAction: () => setActiveWorkspace('reports'),
      },
      {
        id: 'clinical-note',
        title: 'Clinical Note',
        shortLabel: 'Note',
        category: 'Documentation',
        status: selectedPacket ? 'active' : 'pending',
        statusLabel: selectedPacket ? 'Ready' : 'Select case',
        meta: selectedPacket ? selectedPacket.mission_code : 'No case',
        primaryLine: 'Care-Team Note',
        secondaryLine: 'Append a note to this mission.',
        summary: 'Record an authorized coordination note for the care team.',
        icon: ClipboardPlus,
        relatedIds: ['records', 'clarification'],
        actionLabel: 'Add Clinical Note',
        onAction: onOpenNoteModal,
      },
      {
        id: 'records',
        title: 'Records',
        shortLabel: 'Records',
        category: 'Reviews',
        status:
          selectedPacket?.latest_review_outcome === 'APPROVED'
            ? 'completed'
            : selectedPacket
              ? 'attention'
              : 'pending',
        statusLabel:
          selectedPacket?.latest_review_outcome === 'APPROVED'
            ? 'Approved'
            : selectedPacket
              ? 'Review'
              : 'No case',
        meta: `${packets.length} packets`,
        primaryLine: 'Packet Records',
        secondaryLine: 'Open compact review workspace.',
        summary: 'Browse packet reviews and statuses without leaving the dashboard.',
        icon: ClipboardCheck,
        relatedIds: ['reports', 'clarification', 'tasks'],
        actionLabel: 'Open Records',
        onAction: () => setActiveWorkspace('records'),
      },
      {
        id: 'clarification',
        title: 'Clarify',
        shortLabel: 'Clarify',
        category: 'Coordination',
        status:
          (selectedPacket?.open_clarifications ?? 0) > 0 ? 'attention' : 'active',
        statusLabel:
          (selectedPacket?.open_clarifications ?? 0) > 0
            ? `${selectedPacket!.open_clarifications} open`
            : 'Ready',
        meta: selectedPacket ? selectedPacket.mission_code : 'No case',
        primaryLine: 'Ask for Details',
        secondaryLine: 'Request missing operational info.',
        summary: 'Send a clarification request to dispatch or referring team.',
        icon: MessageSquarePlus,
        relatedIds: ['records', 'tasks'],
        actionLabel: 'Request Clarification',
        onAction: onOpenClarificationModal,
      },
      {
        id: 'tasks',
        title: 'Tasks',
        shortLabel: 'Tasks',
        category: 'Tasks',
        status: pendingTaskCount > 0 ? 'attention' : 'completed',
        statusLabel: pendingTaskCount > 0 ? `${pendingTaskCount} pending` : 'Clear',
        meta: `${pendingTaskCount} tasks`,
        primaryLine: 'Pending Tasks',
        secondaryLine: 'Open compact tasks workspace.',
        summary: 'Inspect pending reviews and open clarifications in place.',
        icon: ListChecks,
        relatedIds: ['records', 'clarification'],
        actionLabel: 'Open Tasks',
        onAction: () => setActiveWorkspace('tasks'),
      },
    ],
    [
      documentCount,
      packets.length,
      pendingTaskCount,
      selectedPacket,
      onOpenNoteModal,
      onOpenClarificationModal,
    ]
  );

  return (
    <>
      <section
        aria-label="Clinical Orbital Hub"
        className="lg-clin-panel min-w-0 overflow-hidden p-3"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
            Clinical Actions
          </h2>
          <span className="font-mono text-[9.5px] text-[#7ef2f7]">
            8 WORKSPACES
          </span>
        </div>

        <RadialOrbitalTimeline
          nodes={orbitalNodes}
          centerCode={selectedPacket ? selectedPacket.mission_code : 'CLINICAL'}
          centerStatus={
            selectedPacket ? formatSimpleStatus(selectedPacket.status) : 'Standby'
          }
          centerStage="Hub"
          resetKey={selectedPacket?.id ?? 'none'}
        />

        {/* Three additional integrated Orbital workspaces */}
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-[#17445b]/60 pt-2.5">
          <button
            type="button"
            onClick={() => setActiveWorkspace('history')}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/85 px-1.5 py-2 text-center transition-colors hover:border-[#27e8f2]/55 hover:bg-[#0b2a40]"
          >
            <History className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
            <span className="text-[10px] font-semibold leading-tight text-[#eaf7fc]">
              History
            </span>
            <span className="font-mono text-[9px] text-[#8eb0c3]">{timeline.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveWorkspace('patient-reports')}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/85 px-1.5 py-2 text-center transition-colors hover:border-[#27e8f2]/55 hover:bg-[#0b2a40]"
          >
            <FileCheck2 className="h-3.5 w-3.5 text-[#7ef2d4]" aria-hidden="true" />
            <span className="text-[10px] font-semibold leading-tight text-[#eaf7fc]">
              Patients
            </span>
            <span className="font-mono text-[9px] text-[#8eb0c3]">{missions.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveWorkspace('emergency')}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-[#ff4d61]/35 bg-[#23121b]/75 px-1.5 py-2 text-center transition-colors hover:border-[#ff4d61]/70 hover:bg-[#2f1522]"
          >
            <Siren className="h-3.5 w-3.5 text-[#ff9aa6]" aria-hidden="true" />
            <span className="text-[10px] font-semibold leading-tight text-[#ffe4e8]">
              Emergency
            </span>
            <span className="font-mono text-[9px] text-[#ff9aa6]">{emergencyCount}</span>
          </button>
        </div>
      </section>

      <ClinicalOrbitalWorkspaceModal
        workspace={activeWorkspace}
        packets={packets}
        missions={missions}
        timeline={timeline}
        documents={documents}
        onClose={() => setActiveWorkspace(null)}
        onOpenFullSection={(section) => onNavigate(section)}
        onSelectReferralForReview={(refId) => onOpenReview(refId)}
      />
    </>
  );
}

interface ClinicianBottomRowProps {
  departments: ClinicianDepartment[];
  onNavigate: (section: ClinicianSectionId) => void;
}

function toHospitalDeptCapacity(d: ClinicianDepartment): HospitalDepartmentCapacity {
  const status = d.capacity_status?.toUpperCase();
  const normalizedStatus: HospitalDepartmentCapacity['capacity_status'] =
    status === 'OPEN' || status === 'CONSTRAINED' || status === 'DIVERTING' || status === 'UNKNOWN'
      ? status
      : null;

  return {
    department_id: d.department_id,
    department_code: d.department_code,
    display_name: d.display_name,
    is_active: true,
    total_beds: d.total_beds,
    available_beds: d.available_beds,
    critical_care_beds_available: d.critical_care_beds_available,
    capacity_status: normalizedStatus,
    verification_state: d.verification_state,
    capacity_source: null,
    observed_at: d.observed_at,
    expires_at: null,
  };
}

export function ClinicianBottomRow({
  departments,
  onNavigate,
}: ClinicianBottomRowProps) {
  const mappedDepartments = useMemo(
    () => departments.map(toHospitalDeptCapacity),
    [departments]
  );

  return (
    <div className="min-w-0">
      <HospitalDepartmentOverviewPanel
        departments={mappedDepartments}
        onViewAnalytics={() => onNavigate('settings')}
      />
    </div>
  );
}
