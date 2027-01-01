import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';
import { formatIstTime } from '../../utils/datetime';

interface CrewPrimaryActionBarProps {
  mission: CrewActiveMission | null;
  workspace: CrewWorkspacePayload;
  actionBusy: boolean;
  onAcknowledge: () => void;
  onTransition: (nextState: string) => void;
  onArrival: () => void;
  onInitiateHandover: () => void;
  onShiftReadyYes: () => void;
  onShiftReadyNo: () => void;
  onOpenEscalate: () => void;
  onOpenMissionDetails: () => void;
}

function formatCompactEta(mission: CrewActiveMission | null): string {
  const eta = mission?.eta;
  if (!eta || eta.minSeconds == null || eta.maxSeconds == null) return 'Unavailable';
  const minM = Math.round(eta.minSeconds / 60);
  const maxM = Math.max(minM + 1, Math.round(eta.maxSeconds / 60));
  return `${minM}–${maxM} min${eta.isSimulated ? ' (sim)' : ''}`;
}

export function CrewPrimaryActionBar({
  mission,
  workspace,
  actionBusy,
  onAcknowledge,
  onTransition,
  onArrival,
  onInitiateHandover,
  onShiftReadyYes,
  onShiftReadyNo,
  onOpenEscalate,
  onOpenMissionDetails,
}: CrewPrimaryActionBarProps) {
  const passportStatus = workspace.trustnet.verification_status;
  const isSuspended = passportStatus === 'SUSPENDED';

  const canAcknowledge = Boolean(
    mission &&
      mission.isActive &&
      !['CANCELLED', 'DECLINED', 'COMPLETED', 'ACCEPTED'].includes(mission.assignmentStatus) &&
      (mission.assignmentStatus === 'OFFERED' ||
        ['RESOURCE_ASSIGNED', 'ASSIGNED', 'ASSIGNMENT_PENDING'].includes(mission.currentState))
  );

  const canEnRoute = Boolean(
    mission &&
      mission.isActive &&
      mission.assignmentStatus !== 'OFFERED' &&
      mission.currentState === 'CREW_ACKNOWLEDGED'
  );
  const canOnScene = Boolean(
    mission &&
      mission.isActive &&
      mission.assignmentStatus !== 'OFFERED' &&
      mission.canonicalStage === 'EN_ROUTE_TO_PATIENT'
  );
  const canPatientContact = Boolean(
    mission &&
      mission.isActive &&
      mission.assignmentStatus !== 'OFFERED' &&
      mission.canonicalStage === 'ON_SCENE'
  );
  const canBeginTransport = Boolean(
    mission &&
      mission.isActive &&
      mission.assignmentStatus !== 'OFFERED' &&
      [
        'PATIENT_CONTACT_CONFIRMED',
        'TRANSPORT_DECISION_RECORDED',
        'PATIENT_ONBOARD',
        'PATIENT_PICKED_UP',
        'FACILITY_ACCEPTED',
        'DESTINATION_ACCEPTED',
      ].includes(mission.currentState)
  );
  const canConfirmArrival = Boolean(
    mission &&
      mission.isActive &&
      mission.assignmentStatus !== 'OFFERED' &&
      ['EN_ROUTE_TO_HOSPITAL', 'EN_ROUTE_TO_FACILITY', 'TRANSPORTING', 'FACILITY_ACCEPTED'].includes(
        mission.currentState
      )
  );
  const referralStatus = mission?.destination?.referralStatus?.toUpperCase() ?? null;
  const hasAcceptedReferral =
    referralStatus === 'ACCEPTED' || referralStatus === 'HANDOVER_ACKNOWLEDGED';
  const canInitiateHandover = Boolean(
    mission &&
      mission.isActive &&
      mission.assignmentStatus !== 'OFFERED' &&
      ['ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'AT_RECEIVING_FACILITY'].includes(
        mission.currentState
      )
  );

  const ackBadge = !mission
    ? { label: 'STANDBY', tone: 'border-[#64748b]/45 bg-[#64748b]/20 text-[#cbd5e1]' }
    : canAcknowledge
      ? { label: 'ACK PENDING', tone: 'border-[#ffb547]/60 bg-[#ffb547]/20 text-[#ffd38f]' }
      : mission.assignmentStatus === 'CANCELLED'
        ? {
            label:
              mission.declineNote === 'ALLOCATION_TIMEOUT'
                ? 'OFFER TIMED OUT'
                : 'CANCELLED',
            tone: 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#fecdd3]',
          }
        : mission.canonicalStage === 'MISSION_COMPLETED'
          ? { label: 'COMPLETED', tone: 'border-[#00c99a]/50 bg-[#00c99a]/18 text-[#7ef2d4]' }
          : mission.isActive
            ? { label: 'ACKNOWLEDGED', tone: 'border-[#00c99a]/50 bg-[#00c99a]/18 text-[#7ef2d4]' }
            : {
                label: mission.canonicalStage.replaceAll('_', ' '),
                tone: 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]',
              };

  const passportTone =
    passportStatus === 'VERIFIED_CURRENT'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : passportStatus === 'SUSPENDED'
        ? 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#fecdd3]'
        : 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';

  const cleanPickup = mission?.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? 'No active incident';
  const cleanDest = mission?.destination?.name.replace(/\s*\[DEMO\]/gi, '') ?? 'Awaiting facility';

  return (
    <section
      aria-label="Primary operational actions"
      className="grid min-w-0 gap-3.5 lg:grid-cols-12"
      data-testid="relay-primary-actions"
    >
      {/* A. Mission Acknowledgement & Next Lifecycle Step */}
      <div className="lg-crew-panel flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-[#17445b] bg-[#0b2030]/95 p-4 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/40 bg-[#0f3045] text-[#27e8f2]">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-sm font-extrabold text-[#eaf7fc]">
                Mission Acknowledgement
              </h2>
              <p className="font-mono text-[10.5px] text-[#7ef2f7]">
                {mission ? `${mission.missionCode} · ${mission.currentState.replaceAll('_', ' ')}` : 'No mission assigned to this unit'}
              </p>
            </div>
          </div>

          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${ackBadge.tone}`}>
            {ackBadge.label}
          </span>
        </div>

        {/* 3–4 Concise Key Mission Details */}
        <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
          <div className="min-w-0 rounded-lg border border-[#17445b]/70 bg-[#061826] px-2.5 py-1.5">
            <p className="font-mono text-[9px] uppercase text-[#8ba7b8]">Pickup</p>
            <p className="truncate font-semibold text-[#eaf7fc]" title={cleanPickup}>
              {cleanPickup}
            </p>
          </div>
          <div className="min-w-0 rounded-lg border border-[#17445b]/70 bg-[#061826] px-2.5 py-1.5">
            <p className="font-mono text-[9px] uppercase text-[#8ba7b8]">Destination</p>
            <p className="truncate font-semibold text-[#7ef2d4]" title={cleanDest}>
              {cleanDest}
            </p>
          </div>
          <div className="col-span-2 min-w-0 rounded-lg border border-[#17445b]/70 bg-[#061826] px-2.5 py-1.5 sm:col-span-1">
            <p className="font-mono text-[9px] uppercase text-[#8ba7b8]">ETA</p>
            <p className="truncate font-mono font-bold text-[#eaf7fc] tabular-nums">
              {formatCompactEta(mission)}
            </p>
          </div>
        </div>

        {/* Primary Action Row */}
        <div className="flex flex-wrap items-center gap-2">
          {canAcknowledge ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={onAcknowledge}
              className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-extrabold text-white shadow-[0_0_16px_rgba(7,125,115,0.45)] transition-all hover:brightness-110 disabled:opacity-50"
            >
              Acknowledge Mission
            </button>
          ) : null}

          {canEnRoute ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onTransition('EN_ROUTE_TO_PATIENT')}
              className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              Confirm En Route
            </button>
          ) : null}

          {canOnScene ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onTransition('ON_SCENE')}
              className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              Confirm On Scene
            </button>
          ) : null}

          {canPatientContact ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onTransition('PATIENT_CONTACT_CONFIRMED')}
              className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              Confirm Patient Contact
            </button>
          ) : null}

          {canBeginTransport ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onTransition('EN_ROUTE_TO_HOSPITAL')}
              className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              Begin Transport
            </button>
          ) : null}

          {canConfirmArrival ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={onArrival}
              className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              Confirm Arrival
            </button>
          ) : null}

          {canInitiateHandover ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={actionBusy || !hasAcceptedReferral}
                title={
                  hasAcceptedReferral
                    ? 'Initiate standard hospital handover'
                    : `Standard handover requires an explicitly ACCEPTED referral (current: ${referralStatus ?? 'NONE'}).`
                }
                onClick={onInitiateHandover}
                className={`min-h-[38px] rounded-xl border px-4 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${
                  hasAcceptedReferral
                    ? 'cursor-pointer border-[#ffb547]/55 bg-[#ffb547]/20 text-[#ffd38f] hover:bg-[#ffb547]/30'
                    : 'border-[#64748b]/45 bg-[#1e293b]/45 text-[#94a3b8]'
                }`}
              >
                Initiate Handover
              </button>
              {!hasAcceptedReferral ? (
                <span
                  data-testid="handover-referral-lock-note"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#ffb547]/35 bg-[#ffb547]/10 px-2.5 py-1 text-[11px] font-medium text-[#ffd38f]"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Awaiting hospital acceptance (Referral: {referralStatus ?? 'NONE'})
                </span>
              ) : null}
            </div>
          ) : null}

          {mission && !mission.isActive ? (
            <span
              className={`inline-flex items-center gap-1.5 text-xs ${
                mission.assignmentStatus === 'CANCELLED' ||
                mission.canonicalStage === 'NO_ELIGIBLE_RESOURCE'
                  ? 'text-[#ffd38f]'
                  : 'text-[#7ef2d4]'
              }`}
            >
              {mission.assignmentStatus === 'CANCELLED' ||
              mission.canonicalStage === 'NO_ELIGIBLE_RESOURCE' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              {mission.assignmentStatus === 'CANCELLED' && mission.declineNote === 'ALLOCATION_TIMEOUT'
                ? 'Offer timed out after 120s without acknowledgement — awaiting reassignment.'
                : mission.assignmentStatus === 'CANCELLED'
                  ? 'Assignment cancelled for this unit.'
                  : 'No active mission action required.'}
            </span>
          ) : null}

          {mission ? (
            <div className="ml-auto flex flex-wrap gap-2">
              {mission.isActive ? (
                <button
                  type="button"
                  onClick={onOpenEscalate}
                  className="cursor-pointer rounded-lg border border-[#ff4d61]/45 bg-[#ff4d61]/12 px-3 py-1.5 text-[11px] font-semibold text-[#fecdd3] hover:bg-[#ff4d61]/22"
                >
                  Escalate
                </button>
              ) : null}
              <button
                type="button"
                onClick={onOpenMissionDetails}
                className="cursor-pointer rounded-lg border border-[#17445b] bg-[#061826] px-3 py-1.5 text-[11px] font-semibold text-[#cbe5f0] hover:border-[#27e8f2]/55 hover:text-white"
              >
                Full Details
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* B. Crew & Vehicle Readiness Check-In (Distinct from Mission Ack!) */}
      <div className="lg-crew-panel flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-[#17445b] bg-[#0b2030]/95 p-4 lg:col-span-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#00c99a]/40 bg-[#0d2d2e] text-[#7ef2d4]">
              <Ambulance className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-sm font-extrabold text-[#eaf7fc]">
                Crew &amp; Vehicle Readiness
              </h2>
              <p className="text-[10.5px] text-[#9eb8c7]">
                Shift readiness check-in (separate from mission ack)
              </p>
            </div>
          </div>

          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${passportTone}`}>
            {passportStatus}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b]/70 bg-[#061826] px-3 py-2 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-[#eaf7fc]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            {workspace.vehicle?.vehicleCode ?? 'No Unit'} ·{' '}
            {(workspace.vehicle?.operationalStatus ?? 'UNKNOWN').replaceAll('_', ' ')}
          </span>
          <span className="flex items-center gap-1 font-mono text-[10px] text-[#9eb8c7]">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {workspace.activeShift?.next_checkin_due
              ? `Valid until ${formatIstTime(workspace.activeShift.next_checkin_due)}`
              : 'No active shift check-in'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!workspace.activeShift || actionBusy || isSuspended}
            onClick={onShiftReadyYes}
            className="min-h-[38px] cursor-pointer rounded-xl bg-[#077d73] px-3 py-2 text-xs font-extrabold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            YES — Ready
          </button>
          <button
            type="button"
            disabled={!workspace.activeShift || actionBusy}
            onClick={onShiftReadyNo}
            className="min-h-[38px] cursor-pointer rounded-xl border border-[#ff4d61]/55 bg-[#ff4d61]/15 px-3 py-2 text-xs font-bold text-[#fecdd3] transition-colors hover:bg-[#ff4d61]/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            NOT READY / Issue
          </button>
        </div>
      </div>
    </section>
  );
}
