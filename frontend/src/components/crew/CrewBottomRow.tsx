import { useEffect, useMemo, useRef, useState } from 'react';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';
import {
  AlertTriangle,
  Ambulance,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  MoreHorizontal,
  Navigation,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Stethoscope,
  Wrench,
  X,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';
import type { PatientVitalsLatestPayload } from '../../services/vitals.service';
import { RadialOrbitalTimeline } from '../ui/radial-orbital-timeline';
import { Timeline, type HorizontalTimelineItem } from '../ui/timeline';
import { CrewVehicle3DViewer } from './CrewVehicle3DViewer';
import { buildMissionOrbitalNodes } from './missionOrbitalNodes';

const CANONICAL_STAGES = [
  { key: 'RESOURCE_ASSIGNED', label: 'Assigned' },
  { key: 'CREW_ACKNOWLEDGED', label: 'Ack' },
  { key: 'EN_ROUTE_TO_PATIENT', label: 'En Route' },
  { key: 'ON_SCENE', label: 'On Scene' },
  { key: 'EN_ROUTE_TO_HOSPITAL', label: 'Transport' },
  { key: 'ARRIVED_AT_HOSPITAL', label: 'Hospital' },
  { key: 'HANDOVER_IN_PROGRESS', label: 'Handover' },
  { key: 'MISSION_COMPLETED', label: 'Done' },
] as const;

type StageKey = (typeof CANONICAL_STAGES)[number]['key'];

function resolveStageIndex(canonicalStage: string): number {
  switch (canonicalStage) {
    case 'NO_ELIGIBLE_RESOURCE':
      return -1;
    case 'CREATED':
    case 'AWAITING_ALLOCATION':
    case 'RESOURCE_RECOMMENDED':
    case 'RESOURCE_ASSIGNED':
      return 0;
    case 'CREW_ACKNOWLEDGED':
      return 1;
    case 'EN_ROUTE_TO_PATIENT':
      return 2;
    case 'ON_SCENE':
    case 'PATIENT_CONTACT_CONFIRMED':
    case 'TRANSPORT_DECISION_RECORDED':
      return 3;
    case 'EN_ROUTE_TO_HOSPITAL':
      return 4;
    case 'ARRIVED_AT_HOSPITAL':
      return 5;
    case 'HANDOVER_IN_PROGRESS':
    case 'HANDOVER_COMPLETED':
      return 6;
    case 'MISSION_COMPLETED':
      return 7;
    default:
      return 0;
  }
}

interface StageDetail {
  title: string;
  statusLabel: string;
  statusTone: string;
  timestamp: string;
  rows: Array<[string, string]>;
  note: string;
  actionLabel?: string;
  onAction?: () => void;
}

function buildStageDetail(
  stageKey: StageKey,
  done: boolean,
  active: boolean,
  stageTime: string | null,
  mission: CrewActiveMission,
  workspace: CrewWorkspacePayload,
  vitals: PatientVitalsLatestPayload | null,
  handlers: {
    onOpenMission: () => void;
    onOpenPatient: () => void;
    onOpenRoute: () => void;
    onOpenHospital: () => void;
  }
): StageDetail {
  const statusLabel = done ? 'COMPLETED' : active ? 'IN PROGRESS' : 'PENDING';
  const statusTone = done
    ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
    : active
      ? 'border-[#27e8f2]/55 bg-[#27e8f2]/15 text-[#7ef2f7]'
      : 'border-[#2a556e] bg-[#0a2437] text-[#a9c2d0]';

  const cleanLoc = mission.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? 'Not recorded';
  const cleanDest = mission.destination?.name.replace(/\s*\[DEMO\]/gi, '') ?? 'Awaiting facility assignment';
  const crewList =
    workspace.teamMembers.length > 0
      ? workspace.teamMembers
          .map((m) => `${m.display_name.replace(/\s*\[DEMO\]/gi, '')} (${m.certification_role})`)
          .join(', ')
      : `${workspace.crew.displayName.replace(/\s*\[DEMO\]/gi, '')} (${workspace.crew.certificationRole})`;

  const etaText =
    mission.eta.minSeconds != null && mission.eta.maxSeconds != null
      ? `${Math.round(mission.eta.minSeconds / 60)}–${Math.round(mission.eta.maxSeconds / 60)} min${mission.eta.isSimulated ? ' (SIMULATED)' : ''}`
      : 'ETA unavailable';

  switch (stageKey) {
    case 'RESOURCE_ASSIGNED':
      return {
        title: 'Request & Ambulance Assignment',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? formatIstDateTime(mission.createdAt),
        rows: [
          ['Mission', mission.missionCode],
          ['Incident', mission.categoryName ?? 'Not recorded'],
          ['Severity', mission.reportedSeverity ?? 'Not recorded'],
          ['Location', cleanLoc],
          ['Assigned Unit', `${workspace.vehicle?.vehicleCode ?? 'Unassigned'} (${workspace.vehicle?.operationalStatus ?? 'UNKNOWN'})`],
          ['TRUSTNET', workspace.trustnet.verification_status],
        ],
        note: `Location source: ${mission.pickup.locationSource ?? 'Not recorded'}.`,
        actionLabel: 'View Mission Details',
        onAction: handlers.onOpenMission,
      };
    case 'CREW_ACKNOWLEDGED':
      return {
        title: 'Crew Acknowledgement',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? 'Not recorded',
        rows: [
          ['Crew', crewList],
          ['Shift', workspace.crew.shiftLabel ?? 'Active shift'],
          ['Check-In', workspace.activeShift?.next_checkin_due ? `Valid until ${formatIstTime(workspace.activeShift.next_checkin_due)}` : 'Not recorded'],
          ['Assignment', mission.assignmentStatus.replaceAll('_', ' ')],
        ],
        note: done || active ? 'Crew acknowledgement logged in audit trail.' : 'Awaiting crew acknowledgement.',
        actionLabel: 'View Mission Details',
        onAction: handlers.onOpenMission,
      };
    case 'EN_ROUTE_TO_PATIENT':
      return {
        title: 'En Route to Incident',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? 'Not recorded',
        rows: [
          ['Unit', workspace.vehicle?.vehicleCode ?? 'Unassigned'],
          ['Origin', workspace.vehicle?.isSimulatedLocation ? 'Simulated unit coords' : workspace.vehicle?.locationSource ?? 'GPS off'],
          ['Incident', cleanLoc],
          ['ETA', etaText],
        ],
        note: 'Follow road-based route on the live map above.',
        actionLabel: 'Open Navigation',
        onAction: handlers.onOpenRoute,
      };
    case 'ON_SCENE': {
      const hr = vitals?.metrics.heartRate.value;
      const spo2 = vitals?.metrics.spo2.value;
      const bp = vitals?.metrics.bloodPressure;
      return {
        title: 'On Scene · Patient Reached',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? 'Not recorded',
        rows: [
          ['Patient', mission.patient ? `${mission.patient.displayName?.replace(/\s*\[DEMO\]/gi, '') ?? 'Linked'} (${mission.patient.refCode})` : 'Not linked'],
          ['Vitals', vitals?.hasReadings ? `HR ${hr != null ? Math.round(hr) : '—'} bpm · SpO₂ ${spo2 != null ? Math.round(spo2) : '—'}%` : 'No readings recorded'],
          ['BP / Freshness', vitals?.hasReadings && bp?.value != null ? `${Math.round(bp.value)}/${bp.secondaryValue != null ? Math.round(bp.secondaryValue) : '—'} mmHg · ${vitals.overallFreshness}` : 'Awaiting monitor'],
          ['Data Origin', vitals?.isSimulatedDemo ? 'SIMULATED_DEMO (DB-persisted)' : vitals?.sourceType ?? 'UNAVAILABLE'],
        ],
        note: mission.patient?.coordinationNotes ?? 'Ready to begin transport when cleared.',
        actionLabel: 'View Patient Details',
        onAction: handlers.onOpenPatient,
      };
    }
    case 'EN_ROUTE_TO_HOSPITAL':
      return {
        title: 'Transport to Hospital',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? 'Not yet completed',
        rows: [
          ['Destination', cleanDest],
          ['Capacity', mission.destination?.capacityConfirmationState ?? 'UNCONFIRMED'],
          ['Referral', mission.destination?.referralStatus ?? 'NONE'],
          ['ETA', etaText],
        ],
        note: done || active ? 'Active patient transport logged.' : 'Stage activates when transport begins.',
        actionLabel: 'Open Navigation',
        onAction: handlers.onOpenRoute,
      };
    case 'ARRIVED_AT_HOSPITAL':
      return {
        title: 'Hospital Arrival',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? 'Awaiting arrival',
        rows: [
          ['Facility', cleanDest],
          ['Referral', mission.destination?.referralStatus ?? 'NONE'],
          ['Capacity', mission.destination?.capacityConfirmationState ?? 'UNCONFIRMED'],
          ['Arrival Status', mission.destination?.arrivalStatus ?? 'Pending'],
        ],
        note: 'Confirm arrival once at the receiving emergency department.',
        actionLabel: 'Clinic Coordination',
        onAction: handlers.onOpenHospital,
      };
    case 'HANDOVER_IN_PROGRESS':
      return {
        title: 'Handover Preparation',
        statusLabel,
        statusTone,
        timestamp: mission.handover?.handed_over_at ? formatIstTime(mission.handover.handed_over_at) : stageTime ?? 'Awaiting initiation',
        rows: [
          ['Handover', mission.handover?.handover_status ?? 'Not initiated'],
          ['Facility', cleanDest],
          ['Notes', mission.handover?.handover_notes ?? 'None recorded'],
          ['Exception', mission.handover?.exception_reason ?? 'None recorded'],
        ],
        note: 'Requires explicit receiving hospital acknowledgement.',
        actionLabel: 'Clinic Coordination',
        onAction: handlers.onOpenHospital,
      };
    case 'MISSION_COMPLETED':
      return {
        title: 'Mission Completion',
        statusLabel,
        statusTone,
        timestamp: stageTime ?? 'Not yet completed',
        rows: [
          ['Current State', mission.currentState.replaceAll('_', ' ')],
          ['Events Logged', `${mission.timeline.length} event(s)`],
          ['Last Updated', formatIstTime(mission.updatedAt)],
          ['Escalations', `${mission.escalations.length} record(s)`],
        ],
        note: done ? 'Mission closed with auditable timeline.' : 'Pending completion of handover.',
        actionLabel: 'View Mission Details',
        onAction: handlers.onOpenMission,
      };
  }
}

interface CrewBottomRowProps {
  mission: CrewActiveMission | null;
  workspace: CrewWorkspacePayload;
  vitals: PatientVitalsLatestPayload | null;
  actionBusy: boolean;
  onAcknowledge: () => void;
  onTransition: (nextState: string) => void;
  onArrival: () => void;
  onInitiateHandover: () => void;
  onShiftReadyYes: () => void;
  onShiftReadyNo: () => void;
  onOpenNavigation: () => void;
  onOpenCommunication: () => void;
  onOpenSupport: () => void;
  onOpenEscalate: () => void;
  onOpenMissionDetails: () => void;
  onOpenPatient: () => void;
  onOpenVitals: () => void;
  onOpenCrew: () => void;
  onOpenClinicalCoordination: () => void;
}

export function CrewBottomRow({
  mission,
  workspace,
  vitals,
  actionBusy,
  onAcknowledge,
  onTransition,
  onArrival,
  onInitiateHandover,
  onShiftReadyYes,
  onShiftReadyNo,
  onOpenNavigation,
  onOpenCommunication,
  onOpenSupport,
  onOpenEscalate,
  onOpenMissionDetails,
  onOpenPatient,
  onOpenVitals,
  onOpenCrew,
  onOpenClinicalCoordination,
}: CrewBottomRowProps) {
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [selectedStageKey, setSelectedStageKey] = useState<StageKey | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  const stageIdx = mission ? resolveStageIndex(mission.canonicalStage) : -1;

  // Default expanded panel to the active stage on load or mission switch so there's zero dead space
  useEffect(() => {
    if (!mission || !mission.isActive) {
      setSelectedStageKey(null);
      return;
    }
    const idx = resolveStageIndex(mission.canonicalStage);
    const activeStage = idx >= 0 ? (CANONICAL_STAGES[idx]?.key ?? 'RESOURCE_ASSIGNED') : null;
    setSelectedStageKey(activeStage);
  }, [mission?.id, mission?.canonicalStage]);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [actionsMenuOpen]);

  const passportStatus = workspace.trustnet.verification_status;
  const isSuspended = passportStatus === 'SUSPENDED';

  const orbitalNodes = useMemo(
    () =>
      buildMissionOrbitalNodes(mission, workspace, vitals, {
        onOpenMission: onOpenMissionDetails,
        onOpenPatient,
        onOpenVitals,
        onOpenCrew,
        onOpenRoute: onOpenNavigation,
        onOpenHospital: onOpenClinicalCoordination,
      }),
    [
      mission,
      workspace,
      vitals,
      onOpenMissionDetails,
      onOpenPatient,
      onOpenVitals,
      onOpenCrew,
      onOpenNavigation,
      onOpenClinicalCoordination,
    ]
  );

  const passportTone =
    passportStatus === 'VERIFIED_CURRENT'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : passportStatus === 'SUSPENDED'
        ? 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]'
        : 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';

  const runMenuAction = (fn: () => void) => {
    setActionsMenuOpen(false);
    fn();
  };

  const selectedStageDetail = useMemo(() => {
    if (!mission || !selectedStageKey) return null;
    const idx = CANONICAL_STAGES.findIndex((s) => s.key === selectedStageKey);
    if (idx < 0) return null;
    const done = idx < stageIdx;
    const active = idx === stageIdx;
    const ev =
      done || active
        ? mission.timeline.find((t) => (t.new_state ?? t.event_type).toUpperCase() === selectedStageKey)
        : undefined;
    const stageTime = ev?.event_occurred_at ? formatIstTime(ev.event_occurred_at) : null;
    return buildStageDetail(selectedStageKey, done, active, stageTime, mission, workspace, vitals, {
      onOpenMission: onOpenMissionDetails,
      onOpenPatient,
      onOpenRoute: onOpenNavigation,
      onOpenHospital: onOpenClinicalCoordination,
    });
  }, [
    mission,
    selectedStageKey,
    stageIdx,
    workspace,
    vitals,
    onOpenMissionDetails,
    onOpenPatient,
    onOpenNavigation,
    onOpenClinicalCoordination,
  ]);

  const timelineItems: HorizontalTimelineItem[] = useMemo(() => {
    if (!mission) return [];
    return CANONICAL_STAGES.map((st, idx) => {
      const done = idx < stageIdx;
      const active = idx === stageIdx;
      const ev =
        done || active
          ? mission.timeline.find((t) => {
              const s = (t.new_state ?? t.event_type).toUpperCase();
              return s === st.key;
            })
          : undefined;
      const stageTime = ev?.event_occurred_at ? formatIstTime(ev.event_occurred_at) : null;
      return {
        id: st.key,
        label: st.label,
        timestamp: stageTime,
        caption: done ? 'Recorded' : active ? 'Active' : 'Pending',
        status: done ? 'completed' : active ? 'active' : 'pending',
      };
    });
  }, [mission, stageIdx]);

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-12">
      {/* 1. LEFT SECTION — Alternating Horizontal GSAP Mission Timeline + Notification-Style Stage Detail Panel */}
      <section className="lg-crew-panel flex min-w-0 flex-col justify-between p-4 xl:col-span-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Mission Timeline</h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#00c99a]/40 bg-[#00c99a]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00c99a]" aria-hidden="true" />
              {mission ? mission.canonicalStage.replaceAll('_', ' ') : 'STANDBY'}
            </span>
          </div>

          {!mission ? (
            <p className="mt-4 text-xs text-[#96b3c4]">
              Timeline activates automatically when a Care Mission is assigned to your unit.
            </p>
          ) : (
            <>
              <div className="mt-2">
                <Timeline
                  items={timelineItems}
                  selectedId={selectedStageKey}
                  onSelect={(id) =>
                    setSelectedStageKey((prev) => (prev === id ? null : (id as StageKey)))
                  }
                  periodLabel={`${mission.missionCode} · ${mission.timeline.length} event(s)`}
                />
              </div>

              {/* Notification-style Stage Detail Panel */}
              {selectedStageDetail ? (
                <div
                  role="region"
                  aria-label={`${selectedStageDetail.title} details`}
                  className="mt-4 rounded-xl border border-[#1d546e] bg-[#061e30] p-3 text-xs shadow-inner"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-[#17445b]/70 pb-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold ${selectedStageDetail.statusTone}`}>
                          {selectedStageDetail.statusLabel}
                        </span>
                        <span className="font-mono text-[9.5px] text-[#91a7b6]">
                          {selectedStageDetail.timestamp}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-xs font-bold text-[#eaf7fc]">
                        {selectedStageDetail.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStageKey(null)}
                      aria-label="Close stage details"
                      className="shrink-0 cursor-pointer rounded-md border border-[#17445b] bg-[#0a2437] p-1 text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>

                  <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                    {selectedStageDetail.rows.map(([label, val]) => (
                      <div key={label} className="min-w-0">
                        <dt className="font-mono text-[9px] uppercase tracking-wide text-[#7c99aa]">{label}</dt>
                        <dd className="truncate text-[11px] font-semibold text-[#eaf7fc]">{val}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/60 pt-2">
                    <p className="text-[10.5px] text-[#a9c2d0]">{selectedStageDetail.note}</p>
                    {selectedStageDetail.actionLabel && selectedStageDetail.onAction ? (
                      <button
                        type="button"
                        onClick={selectedStageDetail.onAction}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#27e8f2]/45 bg-[#0a3145] px-2 py-1 text-[10px] font-bold text-[#7ef2f7] hover:bg-[#0e425c]"
                      >
                        <span>{selectedStageDetail.actionLabel}</span>
                        <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="mt-4 rounded-xl border border-[#17445b]/70 bg-[#051828]/80 px-3 py-2 text-center text-[10.5px] text-[#8ba7b8]">
                  Click any milestone circle above to inspect recorded stage details.
                </p>
              )}
            </>
          )}
        </div>

        {/* Permitted live backend transition actions */}
        {mission && mission.isActive ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#17445b]/80 pt-3">
            {!['CANCELLED', 'DECLINED', 'COMPLETED', 'ACCEPTED'].includes(
              mission.assignmentStatus
            ) &&
            (mission.assignmentStatus === 'OFFERED' ||
              ['RESOURCE_ASSIGNED', 'ASSIGNED', 'ASSIGNMENT_PENDING'].includes(
                mission.currentState
              )) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={onAcknowledge}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Acknowledge Mission
              </button>
            ) : null}

            {mission.assignmentStatus !== 'OFFERED' &&
            mission.currentState === 'CREW_ACKNOWLEDGED' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('EN_ROUTE_TO_PATIENT')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm En Route
              </button>
            ) : null}

            {mission.assignmentStatus !== 'OFFERED' &&
            mission.canonicalStage === 'EN_ROUTE_TO_PATIENT' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('ON_SCENE')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm On Scene
              </button>
            ) : null}

            {mission.assignmentStatus !== 'OFFERED' &&
            mission.canonicalStage === 'ON_SCENE' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('PATIENT_CONTACT_CONFIRMED')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm Patient Contact
              </button>
            ) : null}

            {mission.assignmentStatus !== 'OFFERED' &&
            [
              'PATIENT_CONTACT_CONFIRMED',
              'TRANSPORT_DECISION_RECORDED',
              'PATIENT_ONBOARD',
              'PATIENT_PICKED_UP',
              'FACILITY_ACCEPTED',
              'DESTINATION_ACCEPTED',
            ].includes(mission.currentState) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('EN_ROUTE_TO_HOSPITAL')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Begin Transport
              </button>
            ) : null}

            {mission.assignmentStatus !== 'OFFERED' &&
            ['EN_ROUTE_TO_HOSPITAL', 'EN_ROUTE_TO_FACILITY', 'TRANSPORTING', 'FACILITY_ACCEPTED'].includes(mission.currentState) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={onArrival}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm Arrival
              </button>
            ) : null}

            {mission.assignmentStatus !== 'OFFERED' &&
            ['ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'AT_RECEIVING_FACILITY'].includes(mission.currentState) ? (
              (() => {
                const refStatus = mission.destination?.referralStatus?.toUpperCase() ?? null;
                const accepted =
                  refStatus === 'ACCEPTED' || refStatus === 'HANDOVER_ACKNOWLEDGED';
                return (
                  <button
                    type="button"
                    disabled={actionBusy || !accepted}
                    title={
                      accepted
                        ? 'Initiate standard hospital handover'
                        : `Requires explicitly ACCEPTED referral (current: ${refStatus ?? 'NONE'}).`
                    }
                    onClick={onInitiateHandover}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${
                      accepted
                        ? 'cursor-pointer border-[#ffb547]/55 bg-[#ffb547]/20 text-[#ffd38f] hover:bg-[#ffb547]/30'
                        : 'border-[#64748b]/45 bg-[#1e293b]/45 text-[#94a3b8]'
                    }`}
                  >
                    {accepted ? 'Initiate Handover' : `Handover Locked (${refStatus ?? 'NO REFERRAL'})`}
                  </button>
                );
              })()
            ) : null}
          </div>
        ) : mission ? (
          <div
            className={`mt-3 flex items-center gap-2 border-t border-[#17445b]/80 pt-2.5 text-[11px] ${
              mission.assignmentStatus === 'CANCELLED' || mission.canonicalStage === 'NO_ELIGIBLE_RESOURCE'
                ? 'text-[#ffd38f]'
                : 'text-[#7ef2d4]'
            }`}
          >
            {mission.assignmentStatus === 'CANCELLED' || mission.canonicalStage === 'NO_ELIGIBLE_RESOURCE' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {mission.assignmentStatus === 'CANCELLED'
                ? mission.declineNote === 'ALLOCATION_TIMEOUT'
                  ? `Assignment offer timed out (120s without crew acknowledgement) · Mission state: ${mission.currentState.replaceAll('_', ' ')}. Awaiting dispatcher reassignment.`
                  : `Assignment cancelled for this vehicle · Mission state: ${mission.currentState.replaceAll('_', ' ')}.`
                : `Mission state: ${mission.currentState.replaceAll('_', ' ')}`}
            </span>
          </div>
        ) : null}
      </section>

      {/* 2. CENTER SECTION — Crew & Vehicle (3D Ambulance GLB) + TRUSTNET Check-In */}
      <section className="lg-crew-panel flex min-w-0 flex-col justify-between p-4 xl:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Ambulance className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Crew &amp; Vehicle</h2>
          </div>
          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${passportTone}`}>
            {passportStatus}
          </span>
        </div>

        <div className="mt-3 space-y-2.5">
          <CrewVehicle3DViewer
            vehicleCode={workspace.vehicle?.vehicleCode ?? null}
            status={passportStatus}
            crewCount={Math.max(1, workspace.teamMembers.length)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <p className="truncate text-[#eaf7fc]">
              Crew:{' '}
              <strong>
                {workspace.teamMembers.length > 0
                  ? workspace.teamMembers
                      .map((m) =>
                        m.display_name
                          .replace(/\s*\[DEMO\]/gi, '')
                          .trim()
                      )
                      .join(' · ')
                  : workspace.crew.displayName.replace(/\s*\[DEMO\]/gi, '').trim()}
              </strong>
            </p>
            <p className="font-mono text-[10px] text-[#91a7b6]">
              {workspace.vehicle?.operationalStatus ?? 'UNKNOWN'} ·{' '}
              {workspace.vehicle?.isSimulatedLocation ? 'Sim coords' : 'Live GPS off'}
            </p>
          </div>
        </div>

        {/* One-Tap Shift Check-In Question */}
        <div className="mt-3 rounded-xl border border-[#17445b] bg-[#061c2c] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#eaf7fc]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
              <span>Is this ambulance stocked and ready?</span>
            </p>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!workspace.activeShift || actionBusy || isSuspended}
              onClick={onShiftReadyYes}
              className="min-h-[36px] cursor-pointer rounded-lg bg-[#077d73] px-2.5 py-1.5 text-[11px] font-bold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              YES — Ready
            </button>
            <button
              type="button"
              disabled={!workspace.activeShift || actionBusy}
              onClick={onShiftReadyNo}
              className="min-h-[36px] cursor-pointer rounded-lg border border-[#ff4d61]/55 bg-[#ff4d61]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#fecdd3] hover:bg-[#ff4d61]/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              NO — Issue
            </button>
          </div>
          {workspace.activeShift?.next_checkin_due ? (
            <p className="mt-1.5 font-mono text-[11px] text-[#96b3c4]">
              Check-in valid until{' '}
              {formatIstTime(workspace.activeShift.next_checkin_due)}
            </p>
          ) : null}
        </div>
      </section>

      {/* 3. RIGHT SECTION — Redesigned Orbital Mission Timeline + Compact Actions Menu */}
      <section className="lg-crew-panel flex min-w-0 flex-col justify-between p-4 xl:col-span-3">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Siren className="h-4 w-4 shrink-0 text-[#27e8f2]" aria-hidden="true" />
              <h2 className="truncate font-display text-xs font-bold text-[#eaf7fc]">
                Mission Orbital
              </h2>
            </div>

            <div ref={actionsMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setActionsMenuOpen((p) => !p)}
                aria-expanded={actionsMenuOpen}
                aria-haspopup="menu"
                aria-label="Open mission actions menu"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2 py-1 text-[10px] font-semibold text-[#b8dbe9] hover:border-[#27e8f2]/60 hover:text-[#eaf7fc]"
              >
                <MoreHorizontal className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                <span>Actions</span>
              </button>

              {actionsMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Mission quick actions"
                  className="absolute right-0 top-full z-50 mt-1.5 w-52 rounded-xl border border-[#1d546e] bg-[#051828]/98 p-1.5 shadow-2xl backdrop-blur-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(onOpenNavigation)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#eaf7fc] hover:bg-[#0c2d42]"
                  >
                    <Navigation className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                    <span>Open Navigation</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(onOpenCommunication)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#eaf7fc] hover:bg-[#0c2d42]"
                  >
                    <PhoneCall className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
                    <span>Contact Control</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(onOpenSupport)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#eaf7fc] hover:bg-[#0c2d42]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                    <span>Support</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!mission?.isActive}
                    onClick={() => runMenuAction(onOpenEscalate)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#fecdd3] hover:bg-[#ff4d61]/15 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
                    <span>Escalate Mission</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(onOpenMissionDetails)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#eaf7fc] hover:bg-[#0c2d42]"
                  >
                    <ClipboardList className="h-3.5 w-3.5 shrink-0 text-[#a9c2d0]" aria-hidden="true" />
                    <span>View Mission Details</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!workspace.activeShift}
                    onClick={() => runMenuAction(onShiftReadyNo)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#eaf7fc] hover:bg-[#0c2d42] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Wrench className="h-3.5 w-3.5 shrink-0 text-[#ffd38f]" aria-hidden="true" />
                    <span>Report Vehicle Issue</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(onOpenClinicalCoordination)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-[#eaf7fc] hover:bg-[#0c2d42]"
                  >
                    <Stethoscope className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
                    <span>Clinic Coordination</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-2">
            <RadialOrbitalTimeline
              nodes={orbitalNodes}
              centerCode={mission ? mission.missionCode : 'STANDBY'}
              centerStage={mission ? mission.canonicalStage.replaceAll('_', ' ') : 'Awaiting'}
              centerStatus={mission ? (mission.isActive ? 'ACTIVE' : mission.currentState.replaceAll('_', ' ')) : 'IDLE'}
              resetKey={mission?.id ?? null}
              emptyMessage="Orbital view activates when a mission is assigned."
            />
          </div>
        </div>

        {workspace.openIssues.length > 0 ? (
          <p className="mt-2 flex items-center gap-1 text-[10px] text-[#ffd38f]">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{workspace.openIssues.length} unit issue record(s) logged</span>
          </p>
        ) : null}
      </section>
    </div>
  );
}
