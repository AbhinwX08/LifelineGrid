import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileText,
  History,
  ListChecks,
  ShieldCheck,
  Siren,
  X,
} from 'lucide-react';
import type {
  ClinicianDocumentRow,
  ClinicianMissionSummary,
  ClinicianPacketSummary,
  ClinicianTimelineEvent,
} from '../../services/clinician.service';
import { formatIstDateTime, formatIstDateTimeSeconds } from '../../utils/datetime';
import {
  formatCategoryDisplay,
  formatMissionStateLabel,
  formatReadableCode,
  formatSeverityDisplay,
  getReferralClinicalVariant,
  stripDemoTag,
} from '../../utils/mission-display';
import type { ClinicianSectionId } from './ClinicianSidebar';

export type OrbitalWorkspaceId =
  | 'tasks'
  | 'reports'
  | 'records'
  | 'history'
  | 'patient-reports'
  | 'emergency';

interface ClinicalOrbitalWorkspaceModalProps {
  workspace: OrbitalWorkspaceId | null;
  packets: ClinicianPacketSummary[];
  missions: ClinicianMissionSummary[];
  timeline: ClinicianTimelineEvent[];
  documents: ClinicianDocumentRow[];
  onClose: () => void;
  onOpenFullSection: (section: ClinicianSectionId) => void;
  onSelectReferralForReview: (referralId: string) => void;
}

const PREVIEW_LIMIT = 4;

const BADGE_CLASSES = {
  green: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  amber: 'border-[#ffb547]/45 bg-[#ffb547]/14 text-[#ffd38f]',
  red: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
  blue: 'border-[#27e8f2]/40 bg-[#27e8f2]/12 text-[#9cf4fa]',
  neutral: 'border-[#41657a]/75 bg-[#0d2b40]/85 text-[#c6dce8]',
} as const;

function TreeBranch({
  label,
  count,
  defaultOpen = true,
  children,
}: {
  label: string;
  count?: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="relative pl-4 before:absolute before:top-0 before:bottom-0 before:left-1 before:w-px before:bg-[#27e8f2]/25">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="group relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#092337]/70"
      >
        <span
          aria-hidden="true"
          className="absolute top-1/2 -left-[15.5px] h-2 w-2 -translate-y-1/2 rounded-full border border-[#27e8f2]/70 bg-[#041724]"
        />
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#eaf7fc]">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#9db9c9]" aria-hidden="true" />
          )}
          <span>{label}</span>
          {typeof count === 'number' ? (
            <span className="rounded-full border border-[#27e8f2]/30 bg-[#092337] px-1.5 py-0.5 font-mono text-[10px] text-[#7ef2d4]">
              {count}
            </span>
          ) : null}
        </span>
        <span className="font-mono text-[10px] text-[#7ef2d4] opacity-80 group-hover:opacity-100">
          {open ? 'Collapse' : 'Expand'}
        </span>
      </button>

      {open ? <div className="mt-2 space-y-2 pb-1 pl-2">{children}</div> : null}
    </div>
  );
}

function ExpandableLeaf({
  id,
  expandedId,
  onToggle,
  title,
  identifier,
  badgeLabel,
  badgeTone,
  subtitle,
  details,
}: {
  id: string;
  expandedId: string | null;
  onToggle: (id: string) => void;
  title: string;
  identifier?: string;
  badgeLabel?: string;
  badgeTone?: keyof typeof BADGE_CLASSES;
  subtitle?: string;
  details: React.ReactNode;
}) {
  const isOpen = expandedId === id;

  return (
    <div className="rounded-lg border border-[#17445b]/75 bg-[#061c2c]/85 transition-colors hover:border-[#27e8f2]/40">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={isOpen}
        className="flex w-full cursor-pointer items-start justify-between gap-2 p-2.5 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {identifier ? (
              <span className="font-mono text-[11px] font-bold text-[#27e8f2]">
                {identifier}
              </span>
            ) : null}
            <span className="truncate text-xs font-semibold text-[#eaf7fc]">{title}</span>
          </div>
          {subtitle ? (
            <p className="mt-0.5 text-[11px] text-[#96b3c4]">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {badgeLabel ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                BADGE_CLASSES[badgeTone ?? 'neutral']
              }`}
            >
              {badgeLabel}
            </span>
          ) : null}
          <span className="font-mono text-[10px] text-[#7ef2d4]">
            {isOpen ? 'Less' : 'Details'}
          </span>
        </div>
      </button>
      {isOpen ? (
        <div className="border-t border-[#17445b]/55 bg-[#041624]/80 px-3 py-2.5 text-[11px] text-[#cde2ed]">
          {details}
        </div>
      ) : null}
    </div>
  );
}

export function ClinicalOrbitalWorkspaceModal({
  workspace,
  packets,
  missions,
  timeline,
  documents,
  onClose,
  onOpenFullSection,
  onSelectReferralForReview,
}: ClinicalOrbitalWorkspaceModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setExpandedId(null);
    setShowAll(false);
  }, [workspace]);

  useEffect(() => {
    if (!workspace) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workspace, onClose]);

  if (!workspace) return null;

  const toggleLeaf = (id: string) => setExpandedId((prev) => (prev === id ? null : id));

  const pendingTasks = packets.filter(
    (p) =>
      p.open_clarifications > 0 ||
      (p.latest_review_outcome !== 'APPROVED' &&
        !['DECLINED', 'CANCELLED', 'EXPIRED', 'WITHDRAWN', 'SUPERSEDED'].includes(p.status))
  );
  const openClarificationTotal = packets.reduce((sum, p) => sum + (p.open_clarifications ?? 0), 0);
  const approvedCount = packets.filter((p) => p.latest_review_outcome === 'APPROVED').length;
  const emergencyPackets = packets.filter(
    (p) => !['CLOSED', 'CANCELLED', 'HANDOVER_COMPLETE'].includes(p.mission_state)
  );
  const criticalCount = emergencyPackets.filter(
    (p) => p.reported_severity?.toUpperCase() === 'CRITICAL'
  ).length;
  const highCount = emergencyPackets.filter(
    (p) => p.reported_severity?.toUpperCase() === 'HIGH'
  ).length;

  const meta: Record<
    OrbitalWorkspaceId,
    {
      title: string;
      subtitle: string;
      icon: React.ReactNode;
      fullLabel: string;
      fullSection: ClinicianSectionId;
    }
  > = {
    tasks: {
      title: 'Tasks Workspace',
      subtitle: 'Pending reviews and open clarifications.',
      icon: <ListChecks className="h-4 w-4 text-[#27e8f2]" />,
      fullLabel: 'Open Full Tasks',
      fullSection: 'tasks',
    },
    reports: {
      title: 'Reports Workspace',
      subtitle: 'Authorized documents and report metadata.',
      icon: <FileText className="h-4 w-4 text-[#27e8f2]" />,
      fullLabel: 'Open Full Reports',
      fullSection: 'reports',
    },
    records: {
      title: 'Records Workspace',
      subtitle: 'Referral packet reviews and status.',
      icon: <ClipboardCheck className="h-4 w-4 text-[#27e8f2]" />,
      fullLabel: 'Open Full Review',
      fullSection: 'handovers',
    },
    history: {
      title: 'Medical History',
      subtitle: 'Authorized mission and care-team timeline.',
      icon: <History className="h-4 w-4 text-[#27e8f2]" />,
      fullLabel: 'Open Full History',
      fullSection: 'history',
    },
    'patient-reports': {
      title: 'Patient Reports',
      subtitle: 'Patient-linked missions and referral records.',
      icon: <FileCheck2 className="h-4 w-4 text-[#27e8f2]" />,
      fullLabel: 'Open Patients View',
      fullSection: 'patients',
    },
    emergency: {
      title: 'Emergency Cases',
      subtitle: 'Active emergency missions requiring attention.',
      icon: <Siren className="h-4 w-4 text-[#ff9aa6]" />,
      fullLabel: 'Open Emergency Cases',
      fullSection: 'emergency',
    },
  };

  const currentMeta = meta[workspace];

  const renderContent = () => {
    if (workspace === 'tasks') {
      const visible = showAll ? pendingTasks : pendingTasks.slice(0, PREVIEW_LIMIT);
      return (
        <div className="space-y-3">
          <TreeBranch label="Overview" defaultOpen>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-[#ffb547]/35 bg-[#2a1f10]/55 p-2.5">
                <p className="font-mono text-base font-bold text-[#ffd38f]">
                  {pendingTasks.length}
                </p>
                <p className="text-[10px] text-[#fde8b3]">Pending</p>
              </div>
              <div className="rounded-lg border border-[#27e8f2]/35 bg-[#082538]/65 p-2.5">
                <p className="font-mono text-base font-bold text-[#9cf4fa]">
                  {openClarificationTotal}
                </p>
                <p className="text-[10px] text-[#cde2ed]">Open Q</p>
              </div>
              <div className="rounded-lg border border-[#00c99a]/35 bg-[#052322]/55 p-2.5">
                <p className="font-mono text-base font-bold text-[#7ef2d4]">{approvedCount}</p>
                <p className="text-[10px] text-[#d6f5ee]">Approved</p>
              </div>
            </div>
          </TreeBranch>

          <TreeBranch label="Assigned Tasks" count={pendingTasks.length} defaultOpen>
            {visible.length === 0 ? (
              <p className="text-xs text-[#96b3c4]">No pending tasks right now.</p>
            ) : (
              visible.map((p) => (
                <ExpandableLeaf
                  key={p.id}
                  id={p.id}
                  expandedId={expandedId}
                  onToggle={toggleLeaf}
                  identifier={p.mission_code}
                  title={stripDemoTag(p.receiving_hospital_name) ?? 'Destination pending'}
                  subtitle={`v${p.current_packet_version} · ${p.open_clarifications} open`}
                  badgeLabel={formatReadableCode(p.status)}
                  badgeTone={getReferralClinicalVariant(p.status)}
                  details={
                    <div className="space-y-1.5">
                      <p>
                        <span className="text-[#8eb0c3]">Mission State:</span>{' '}
                        {formatMissionStateLabel(p.mission_state)}
                      </p>
                      <p>
                        <span className="text-[#8eb0c3]">Review:</span>{' '}
                        {formatReadableCode(p.latest_review_outcome, 'No review yet')}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectReferralForReview(p.id);
                          onClose();
                        }}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#077d73] px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-110"
                      >
                        <span>Review Packet</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  }
                />
              ))
            )}
            {pendingTasks.length > PREVIEW_LIMIT ? (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] hover:text-[#7ef2d4]"
              >
                {showAll ? 'View Less' : `View More (${pendingTasks.length - PREVIEW_LIMIT})`}
              </button>
            ) : null}
          </TreeBranch>
        </div>
      );
    }

    if (workspace === 'reports') {
      const visible = showAll ? documents : documents.slice(0, PREVIEW_LIMIT);
      return (
        <div className="space-y-3">
          <TreeBranch label="Overview" defaultOpen>
            <div className="rounded-lg border border-[#27e8f2]/30 bg-[#082237]/65 p-2.5 text-xs text-[#cde2ed]">
              <span className="font-mono font-bold text-[#eaf7fc]">{documents.length}</span>{' '}
              authorized documents available. External PACS/LIS feeds are not connected.
            </div>
          </TreeBranch>

          <TreeBranch label="Documents" count={documents.length} defaultOpen>
            {visible.length === 0 ? (
              <p className="text-xs text-[#96b3c4]">No documents attached.</p>
            ) : (
              visible.map((d) => {
                const fileName = d.storage_key.split('/').filter(Boolean).pop() ?? d.storage_key;
                const isConsent = d.document_kind.toUpperCase() === 'CONSENT_RECORD';
                return (
                  <ExpandableLeaf
                    key={d.id}
                    id={d.id}
                    expandedId={expandedId}
                    onToggle={toggleLeaf}
                    identifier={d.mission_code ?? '—'}
                    title={fileName}
                    subtitle={formatReadableCode(d.document_kind)}
                    badgeLabel={formatReadableCode(d.visibility_scope)}
                    badgeTone={isConsent ? 'green' : 'blue'}
                    details={
                      <div className="space-y-1">
                        <p className="flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#7ef2d4]" aria-hidden="true" />
                          <span>Created: {formatIstDateTime(d.created_at)}</span>
                        </p>
                        <p className="font-mono text-[10px] text-[#8eb0c3] [overflow-wrap:anywhere]">
                          {d.storage_key}
                        </p>
                      </div>
                    }
                  />
                );
              })
            )}
            {documents.length > PREVIEW_LIMIT ? (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] hover:text-[#7ef2d4]"
              >
                {showAll ? 'View Less' : `View More (${documents.length - PREVIEW_LIMIT})`}
              </button>
            ) : null}
          </TreeBranch>
        </div>
      );
    }

    if (workspace === 'records') {
      const visible = showAll ? packets : packets.slice(0, PREVIEW_LIMIT);
      return (
        <div className="space-y-3">
          <TreeBranch label="Overview" defaultOpen>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg border border-[#27e8f2]/35 bg-[#082538]/65 p-2.5">
                <p className="font-mono text-base font-bold text-[#9cf4fa]">{packets.length}</p>
                <p className="text-[10px] text-[#cde2ed]">Total Packets</p>
              </div>
              <div className="rounded-lg border border-[#00c99a]/35 bg-[#052322]/55 p-2.5">
                <p className="font-mono text-base font-bold text-[#7ef2d4]">{approvedCount}</p>
                <p className="text-[10px] text-[#d6f5ee]">Review Approved</p>
              </div>
            </div>
            <p className="text-[10px] text-[#8eb0c3]">
              Packet review does not auto-accept or reject a hospital referral.
            </p>
          </TreeBranch>

          <TreeBranch label="Packet Reviews" count={packets.length} defaultOpen>
            {visible.map((p) => (
              <ExpandableLeaf
                key={p.id}
                id={p.id}
                expandedId={expandedId}
                onToggle={toggleLeaf}
                identifier={p.mission_code}
                title={stripDemoTag(p.receiving_hospital_name) ?? 'Destination pending'}
                subtitle={`v${p.current_packet_version} · ${formatReadableCode(
                  p.latest_review_outcome,
                  'No review'
                )}`}
                badgeLabel={formatReadableCode(p.status)}
                badgeTone={getReferralClinicalVariant(p.status)}
                details={
                  <div className="space-y-1.5">
                    <p>
                      <span className="text-[#8eb0c3]">Mission:</span>{' '}
                      {formatMissionStateLabel(p.mission_state)}
                    </p>
                    <p>
                      <span className="text-[#8eb0c3]">Updated:</span>{' '}
                      {formatIstDateTime(p.updated_at)}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectReferralForReview(p.id);
                        onClose();
                      }}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#077d73] px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-110"
                    >
                      <span>Open Workspace</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                }
              />
            ))}
            {packets.length > PREVIEW_LIMIT ? (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] hover:text-[#7ef2d4]"
              >
                {showAll ? 'View Less' : `View More (${packets.length - PREVIEW_LIMIT})`}
              </button>
            ) : null}
          </TreeBranch>
        </div>
      );
    }

    if (workspace === 'history') {
      const visible = showAll ? timeline : timeline.slice(0, PREVIEW_LIMIT);
      return (
        <div className="space-y-3">
          <TreeBranch label="Overview" defaultOpen>
            <div className="rounded-lg border border-[#27e8f2]/30 bg-[#082237]/65 p-2.5 text-xs text-[#cde2ed]">
              <span className="font-mono font-bold text-[#eaf7fc]">{timeline.length}</span>{' '}
              authorized events recorded.
            </div>
          </TreeBranch>

          <TreeBranch label="Recorded Events" count={timeline.length} defaultOpen>
            {visible.length === 0 ? (
              <p className="text-xs text-[#96b3c4]">No history events recorded.</p>
            ) : (
              visible.map((ev) => (
                <ExpandableLeaf
                  key={ev.id}
                  id={ev.id}
                  expandedId={expandedId}
                  onToggle={toggleLeaf}
                  identifier={ev.mission_code}
                  title={formatReadableCode(ev.event_type)}
                  subtitle={formatIstDateTimeSeconds(ev.event_occurred_at)}
                  badgeLabel={formatReadableCode(ev.actor_role, 'System')}
                  badgeTone="blue"
                  details={
                    <div className="space-y-1">
                      {ev.previous_state || ev.new_state ? (
                        <p>
                          <span className="text-[#8eb0c3]">Transition:</span>{' '}
                          {ev.previous_state ? formatMissionStateLabel(ev.previous_state) : '—'} →{' '}
                          {ev.new_state ? formatMissionStateLabel(ev.new_state) : '—'}
                        </p>
                      ) : null}
                      <p>{ev.reason?.trim() || 'State transition recorded.'}</p>
                      <p className="text-[10px] text-[#8eb0c3]">
                        Visibility: {formatReadableCode(ev.visibility_scope)}
                      </p>
                    </div>
                  }
                />
              ))
            )}
            {timeline.length > PREVIEW_LIMIT ? (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] hover:text-[#7ef2d4]"
              >
                {showAll ? 'View Less' : `View More (${timeline.length - PREVIEW_LIMIT})`}
              </button>
            ) : null}
          </TreeBranch>
        </div>
      );
    }

    if (workspace === 'patient-reports') {
      const visible = showAll ? missions : missions.slice(0, PREVIEW_LIMIT);
      return (
        <div className="space-y-3">
          <TreeBranch label="Overview" defaultOpen>
            <div className="rounded-lg border border-[#27e8f2]/30 bg-[#082237]/65 p-2.5 text-xs text-[#cde2ed]">
              <span className="font-mono font-bold text-[#eaf7fc]">{missions.length}</span>{' '}
              authorized patient mission records.
            </div>
          </TreeBranch>

          <TreeBranch label="Patient Mission Records" count={missions.length} defaultOpen>
            {visible.map((m) => {
              const sev = formatSeverityDisplay(m.reported_severity);
              const tone: keyof typeof BADGE_CLASSES =
                sev.tone === 'critical'
                  ? 'red'
                  : sev.tone === 'high' || sev.tone === 'moderate'
                    ? 'amber'
                    : sev.tone === 'low'
                      ? 'green'
                      : 'neutral';
              return (
                <ExpandableLeaf
                  key={m.id}
                  id={m.id}
                  expandedId={expandedId}
                  onToggle={toggleLeaf}
                  identifier={m.mission_code}
                  title={stripDemoTag(m.patient_display_name) ?? 'Not available'}
                  subtitle={formatCategoryDisplay(m.incident_category_name)}
                  badgeLabel={sev.label}
                  badgeTone={tone}
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="text-[#8eb0c3]">Patient ID:</span>{' '}
                        <span className="font-mono">{m.patient_ref_code ?? 'Not available'}</span>
                      </p>
                      <p>
                        <span className="text-[#8eb0c3]">State:</span>{' '}
                        {formatMissionStateLabel(m.current_state)}
                      </p>
                      <p>
                        <span className="text-[#8eb0c3]">Zone:</span>{' '}
                        {stripDemoTag(m.zone_name) ?? 'Not available'}
                      </p>
                    </div>
                  }
                />
              );
            })}
            {missions.length > PREVIEW_LIMIT ? (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] hover:text-[#7ef2d4]"
              >
                {showAll ? 'View Less' : `View More (${missions.length - PREVIEW_LIMIT})`}
              </button>
            ) : null}
          </TreeBranch>
        </div>
      );
    }

    // emergency
    const visible = showAll ? emergencyPackets : emergencyPackets.slice(0, PREVIEW_LIMIT);
    return (
      <div className="space-y-3">
        <TreeBranch label="Overview" defaultOpen>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-[#27e8f2]/35 bg-[#082538]/65 p-2.5">
              <p className="font-mono text-base font-bold text-[#9cf4fa]">
                {emergencyPackets.length}
              </p>
              <p className="text-[10px] text-[#cde2ed]">Active</p>
            </div>
            <div className="rounded-lg border border-[#ff4d61]/40 bg-[#2c121b]/65 p-2.5">
              <p className="font-mono text-base font-bold text-[#ff9aa6]">{criticalCount}</p>
              <p className="text-[10px] text-[#fecdd3]">Critical</p>
            </div>
            <div className="rounded-lg border border-[#ffb547]/40 bg-[#2a1f10]/65 p-2.5">
              <p className="font-mono text-base font-bold text-[#ffd38f]">{highCount}</p>
              <p className="text-[10px] text-[#fde8b3]">High</p>
            </div>
          </div>
        </TreeBranch>

        <TreeBranch label="Active Cases" count={emergencyPackets.length} defaultOpen>
          {visible.length === 0 ? (
            <p className="text-xs text-[#96b3c4]">No active emergency cases.</p>
          ) : (
            visible.map((p) => {
              const sev = formatSeverityDisplay(p.reported_severity);
              const tone: keyof typeof BADGE_CLASSES =
                sev.tone === 'critical'
                  ? 'red'
                  : sev.tone === 'high' || sev.tone === 'moderate'
                    ? 'amber'
                    : sev.tone === 'low'
                      ? 'green'
                      : 'neutral';
              return (
                <ExpandableLeaf
                  key={p.id}
                  id={p.id}
                  expandedId={expandedId}
                  onToggle={toggleLeaf}
                  identifier={p.mission_code}
                  title={stripDemoTag(p.patient_display_name) ?? 'Unlinked'}
                  subtitle={formatMissionStateLabel(p.mission_state)}
                  badgeLabel={sev.label}
                  badgeTone={tone}
                  details={
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-[#ffd38f]" aria-hidden="true" />
                        <span>{formatCategoryDisplay(p.incident_category_name)}</span>
                      </p>
                      <p className="flex items-center gap-1.5 text-[#96b3c4]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Updated {formatIstDateTime(p.updated_at)}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectReferralForReview(p.id);
                          onClose();
                        }}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#077d73] px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-110"
                      >
                        <span>Open Case</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  }
                />
              );
            })
          )}
          {emergencyPackets.length > PREVIEW_LIMIT ? (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] hover:text-[#7ef2d4]"
            >
              {showAll ? 'View Less' : `View More (${emergencyPackets.length - PREVIEW_LIMIT})`}
            </button>
          ) : null}
        </TreeBranch>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020c14]/75 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="orbital-workspace-title"
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0.9, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#27e8f2]/35 bg-[linear-gradient(160deg,rgba(8,31,49,0.98)_0%,rgba(4,20,34,0.98)_100%)] text-[#eaf7fc] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.88)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#17445b]/80 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#27e8f2]/35 bg-[#092337]">
              {currentMeta.icon}
            </span>
            <div>
              <h2
                id="orbital-workspace-title"
                className="font-display text-sm font-bold text-[#eaf7fc] sm:text-base"
              >
                {currentMeta.title}
              </h2>
              <p className="text-[11px] text-[#96b3c4]">{currentMeta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace"
            className="cursor-pointer rounded-lg border border-[#17445b] bg-[#061c2c] p-1.5 text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/60 hover:text-[#eaf7fc]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Tree-Branch Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">{renderContent()}</div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/70 bg-[#041422]/80 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={() => {
              onOpenFullSection(currentMeta.fullSection);
              onClose();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27e8f2]/35 bg-[#092337] px-3 py-1.5 text-xs font-semibold text-[#9cf4fa] transition-colors hover:border-[#27e8f2]/70 hover:bg-[#0d334c]"
          >
            <span>{currentMeta.fullLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-1.5 text-xs font-medium text-[#c6dce8] transition-colors hover:border-[#27e8f2]/50 hover:text-[#eaf7fc]"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
}
