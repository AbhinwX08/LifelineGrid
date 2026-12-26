import {
  AlertTriangle,
  Ambulance,
  Check,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  Navigation,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Wrench,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';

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

function resolveStageIndex(canonicalStage: string): number {
  switch (canonicalStage) {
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

interface CrewBottomRowProps {
  mission: CrewActiveMission | null;
  workspace: CrewWorkspacePayload;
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
}

export function CrewBottomRow({
  mission,
  workspace,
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
}: CrewBottomRowProps) {
  const stageIdx = mission ? resolveStageIndex(mission.canonicalStage) : -1;
  const passportStatus = workspace.trustnet.verification_status;
  const isSuspended = passportStatus === 'SUSPENDED';

  const passportTone =
    passportStatus === 'VERIFIED_CURRENT'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : passportStatus === 'SUSPENDED'
        ? 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]'
        : 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-12">
      {/* 1. Mission Timeline + Live Backend Transition Controls */}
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
            <ol className="mt-4 grid grid-cols-4 gap-x-2 gap-y-3 2xl:grid-cols-8">
              {CANONICAL_STAGES.map((st, idx) => {
                const done = idx < stageIdx;
                const active = idx === stageIdx;
                return (
                  <li key={st.key} className="flex flex-col items-center text-center">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold transition-all ${
                        done
                          ? 'border-[#00c99a] bg-[#00c99a]/25 text-[#7ef2d4]'
                          : active
                            ? 'border-[#27e8f2] bg-[#00d5e8]/25 text-[#eaf7fc] shadow-[0_0_16px_-4px_#27e8f2]'
                            : 'border-[#2a556e] bg-[#061a2b] text-[#96b3c4]'
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" aria-hidden="true" /> : idx + 1}
                    </span>
                    <span
                      className={`mt-1.5 text-[10px] leading-tight font-semibold ${
                        active ? 'text-[#27e8f2]' : done ? 'text-[#7ef2d4]' : 'text-[#96b3c4]'
                      }`}
                    >
                      {st.label}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Permitted live backend transition actions */}
        {mission && mission.isActive ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#17445b]/80 pt-3">
            {['RESOURCE_ASSIGNED', 'ASSIGNED', 'ASSIGNMENT_PENDING'].includes(mission.currentState) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={onAcknowledge}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Acknowledge Mission
              </button>
            ) : null}

            {mission.currentState === 'CREW_ACKNOWLEDGED' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('EN_ROUTE_TO_PATIENT')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm En Route
              </button>
            ) : null}

            {mission.canonicalStage === 'EN_ROUTE_TO_PATIENT' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('ON_SCENE')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm On Scene
              </button>
            ) : null}

            {['ON_SCENE', 'PATIENT_CONTACT_CONFIRMED', 'TRANSPORT_DECISION_RECORDED'].includes(mission.canonicalStage) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onTransition('EN_ROUTE_TO_HOSPITAL')}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Begin Transport
              </button>
            ) : null}

            {['EN_ROUTE_TO_HOSPITAL', 'EN_ROUTE_TO_FACILITY', 'TRANSPORTING', 'FACILITY_ACCEPTED'].includes(mission.currentState) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={onArrival}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Confirm Arrival
              </button>
            ) : null}

            {['ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'AT_RECEIVING_FACILITY'].includes(mission.currentState) ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={onInitiateHandover}
                className="cursor-pointer rounded-lg border border-[#ffb547]/55 bg-[#ffb547]/20 px-3 py-1.5 text-xs font-bold text-[#ffd38f] hover:bg-[#ffb547]/30 disabled:opacity-50"
              >
                Initiate Handover
              </button>
            ) : null}
          </div>
        ) : mission ? (
          <div className="mt-3 flex items-center gap-2 border-t border-[#17445b]/80 pt-2.5 text-[11px] text-[#7ef2d4]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Mission state: {mission.currentState.replaceAll('_', ' ')}</span>
          </div>
        ) : null}
      </section>

      {/* 2. Crew & Vehicle + TRUSTNET One-Tap Shift Check-In */}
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

        <div className="mt-3 flex items-center gap-3">
          <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[#17445b] bg-[#061c2c]">
            <img
              src="/assets/dispatcher/ambulance-3d.jpg"
              alt="Assigned ambulance illustration"
              className="h-full w-full object-cover object-center"
            />
          </div>
          <div className="min-w-0 space-y-1 text-[11px]">
            <p className="font-mono text-sm font-extrabold text-[#27e8f2]">
              {workspace.vehicle?.vehicleCode ?? 'Unassigned'}
            </p>
            <p className="truncate text-[#eaf7fc]">
              Crew:{' '}
              {workspace.teamMembers.length > 0
                ? workspace.teamMembers
                    .map((m) => m.display_name.replace(/\s*\[DEMO\]/gi, '').split(' ')[0])
                    .join(' / ')
                : workspace.crew.displayName.replace(/\s*\[DEMO\]/gi, '')}
            </p>
            <p className="font-mono text-[10px] text-[#a9c2d0]">
              Status: {workspace.vehicle?.operationalStatus ?? 'UNKNOWN'} · Live GPS off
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
            <p className="mt-1.5 font-mono text-[9px] text-[#96b3c4]">
              Check-in valid until{' '}
              {new Date(workspace.activeShift.next_checkin_due).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          ) : null}
        </div>
      </section>

      {/* 3. Quick Actions */}
      <section className="lg-crew-panel flex min-w-0 flex-col p-4 xl:col-span-3">
        <div className="flex items-center gap-1.5">
          <Siren className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Quick Actions</h2>
        </div>

        <div className="mt-3 grid flex-1 grid-cols-2 gap-2 xl:grid-cols-1">
          <button
            type="button"
            onClick={onOpenNavigation}
            className="lg-crew-action-btn flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold"
          >
            <Navigation className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            <span>Open Navigation</span>
          </button>
          <button
            type="button"
            onClick={onOpenCommunication}
            className="lg-crew-action-btn flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold"
          >
            <PhoneCall className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
            <span>Contact Control</span>
          </button>
          <button
            type="button"
            onClick={onOpenSupport}
            className="lg-crew-action-btn flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            <span>Request Support</span>
          </button>
          <button
            type="button"
            onClick={onOpenEscalate}
            disabled={!mission?.isActive}
            className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-3 py-2 text-left text-[11px] font-semibold text-[#fecdd3] hover:bg-[#ff4d61]/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
            <span>Escalate Mission</span>
          </button>
          <button
            type="button"
            onClick={onShiftReadyNo}
            disabled={!workspace.activeShift}
            className="lg-crew-action-btn flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold disabled:opacity-45"
          >
            <Wrench className="h-3.5 w-3.5 shrink-0 text-[#ffd38f]" aria-hidden="true" />
            <span>Report Vehicle Issue</span>
          </button>
          <button
            type="button"
            onClick={onOpenMissionDetails}
            className="lg-crew-action-btn flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold"
          >
            <ClipboardList className="h-3.5 w-3.5 shrink-0 text-[#a9c2d0]" aria-hidden="true" />
            <span>View Mission Details</span>
          </button>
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
