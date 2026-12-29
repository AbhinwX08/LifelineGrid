import { useMemo } from 'react';
import {
  ClipboardPlus,
  FileText,
  MessageSquarePlus,
  PhoneCall,
  RefreshCw,
} from 'lucide-react';
import type {
  ClinicianDepartment,
  ClinicianPacketSummary,
} from '../../services/clinician.service';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import { HospitalDepartmentOverviewPanel } from '../hospital/HospitalDepartmentOverviewPanel';
import RadialOrbitalTimeline, {
  type OrbitalTimelineNode,
} from '../ui/radial-orbital-timeline';
import type { ClinicianSectionId } from './ClinicianSidebar';

interface ClinicianMiddleRowProps {
  selectedPacket: ClinicianPacketSummary | null;
  documentCount: number;
  pendingTaskCount: number;
  onNavigate: (section: ClinicianSectionId) => void;
  onOpenNoteModal: () => void;
  onOpenClarificationModal: () => void;
  onOpenReview: () => void;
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
  documentCount,
  pendingTaskCount,
  onNavigate,
  onOpenNoteModal,
  onOpenClarificationModal,
  onOpenReview,
}: ClinicianMiddleRowProps) {
  const orbitalNodes = useMemo<OrbitalTimelineNode[]>(
    () => [
      {
        id: 'medical-reports',
        title: 'Medical Reports',
        shortLabel: 'Reports',
        category: 'Records',
        status: documentCount > 0 ? 'completed' : 'active',
        statusLabel: documentCount > 0 ? `${documentCount} docs` : 'Packets',
        meta: documentCount > 0 ? `${documentCount} files` : 'Saved packets',
        primaryLine: 'Medical Reports & Packets',
        secondaryLine: 'Open full diagnostic reports view.',
        summary: 'View all authorized reports and referral packets.',
        icon: FileText,
        relatedIds: ['packet-review'],
        actionLabel: 'Open Medical Reports',
        onAction: () => onNavigate('reports'),
      },
      {
        id: 'clinical-note',
        title: 'Add Clinical Note',
        shortLabel: 'Add Note',
        category: 'Documentation',
        status: selectedPacket ? 'active' : 'pending',
        statusLabel: selectedPacket ? 'Ready' : 'Select case',
        meta: selectedPacket ? selectedPacket.mission_code : 'No case',
        primaryLine: 'Care-Team Note',
        secondaryLine: 'Append a note to this mission.',
        summary: 'Record an authorized coordination note for the care team.',
        icon: ClipboardPlus,
        relatedIds: ['packet-review', 'clarification'],
        actionLabel: 'Add Clinical Note',
        onAction: onOpenNoteModal,
      },
      {
        id: 'packet-review',
        title: 'Packet Review',
        shortLabel: 'Review',
        category: 'Handover',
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
              ? 'Pending'
              : 'No case',
        meta: selectedPacket ? `v${selectedPacket.current_packet_version}` : '—',
        primaryLine: 'Review Referral Packet',
        secondaryLine: 'Inspect structured referral details.',
        summary: 'Open the full referral packet review and approval workflow.',
        icon: RefreshCw,
        relatedIds: ['medical-reports', 'clarification', 'care-team-queue'],
        actionLabel: 'Open Packet Review',
        onAction: onOpenReview,
      },
      {
        id: 'clarification',
        title: 'Request Clarification',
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
        relatedIds: ['packet-review', 'care-team-queue'],
        actionLabel: 'Request Clarification',
        onAction: onOpenClarificationModal,
      },
      {
        id: 'care-team-queue',
        title: 'Care-Team Queue',
        shortLabel: 'Queue',
        category: 'Tasks',
        status: pendingTaskCount > 0 ? 'attention' : 'completed',
        statusLabel: pendingTaskCount > 0 ? `${pendingTaskCount} pending` : 'Clear',
        meta: `${pendingTaskCount} tasks`,
        primaryLine: 'Pending Reviews & Tasks',
        secondaryLine: 'Open clinical task queue.',
        summary: 'Manage all pending packet reviews and open clarifications.',
        icon: PhoneCall,
        relatedIds: ['packet-review', 'clarification'],
        actionLabel: 'Open Task Queue',
        onAction: () => onNavigate('tasks'),
      },
    ],
    [
      documentCount,
      pendingTaskCount,
      selectedPacket,
      onNavigate,
      onOpenNoteModal,
      onOpenClarificationModal,
      onOpenReview,
    ]
  );

  return (
    <section
      aria-label="Clinical Orbital Navigation"
      className="lg-clin-panel min-w-0 overflow-hidden p-3"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
        <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
          Clinical Actions
        </h2>
        <span className="font-mono text-[9.5px] text-[#7ef2f7]">
          5 DESTINATIONS
        </span>
      </div>
      <RadialOrbitalTimeline
        nodes={orbitalNodes}
        centerCode={selectedPacket ? selectedPacket.mission_code : 'CLINICAL'}
        centerStatus={
          selectedPacket ? formatSimpleStatus(selectedPacket.status) : 'Standby'
        }
        centerStage="Actions"
        resetKey={selectedPacket?.id ?? 'none'}
      />
    </section>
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
