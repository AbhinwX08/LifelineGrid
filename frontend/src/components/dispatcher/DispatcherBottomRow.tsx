import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Radio,
  ShieldCheck,
  Siren,
  Truck,
  UserCheck,
} from 'lucide-react';
import type { MapAmbulance, MapMission } from '../../services/command-centre.service';
import {
  fetchMissionTimelineApi,
  type TimelineEventItem,
} from '../../services/mission-lifecycle.service';
import { formatIstDateTime } from '../../utils/datetime';

interface DispatcherBottomRowProps {
  ambulances: MapAmbulance[];
  selectedMission: MapMission | null;
  onOpenFleet: () => void;
}

const JOURNEY_STEPS = [
  { key: 'request', label: 'Request', icon: Radio },
  { key: 'assigned', label: 'Assigned', icon: ShieldCheck },
  { key: 'ack', label: 'Ack', icon: UserCheck },
  { key: 'en_route', label: 'En Route', icon: Truck },
  { key: 'on_scene', label: 'On Scene', icon: Siren },
  { key: 'hospital', label: 'Hospital', icon: Building2 },
  { key: 'handover', label: 'Handover', icon: Check },
] as const;

function journeyStageIndex(stage?: string): number {
  if (!stage) return -1;
  switch (stage) {
    case 'CREATED':
    case 'AWAITING_ALLOCATION':
    case 'RESOURCE_RECOMMENDED':
    case 'NO_ELIGIBLE_RESOURCE':
      return 0;
    case 'RESOURCE_ASSIGNED':
      return 1;
    case 'CREW_ACKNOWLEDGED':
      return 2;
    case 'EN_ROUTE_TO_PATIENT':
    case 'EN_ROUTE_TO_HOSPITAL':
      return 3;
    case 'ON_SCENE':
    case 'PATIENT_CONTACT_CONFIRMED':
    case 'TRANSPORT_DECISION_RECORDED':
      return 4;
    case 'ARRIVED_AT_HOSPITAL':
      return 5;
    case 'HANDOVER_IN_PROGRESS':
    case 'HANDOVER_COMPLETED':
    case 'MISSION_COMPLETED':
      return 6;
    default:
      return 0;
  }
}

export function DispatcherBottomRow({
  ambulances,
  selectedMission,
  onOpenFleet,
}: DispatcherBottomRowProps) {
  const reducedMotion = useReducedMotion();
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEventItem[]>([]);
  const [timelineLoadedFor, setTimelineLoadedFor] = useState<string | null>(null);
  const timelineSeqRef = useRef(0);

  // Fetch real recorded mission timeline events for the selected incident
  useEffect(() => {
    const missionId = selectedMission?.id ?? null;
    setSelectedStepKey(null);
    if (!missionId) {
      setTimelineEvents([]);
      setTimelineLoadedFor(null);
      return;
    }
    const seq = ++timelineSeqRef.current;
    fetchMissionTimelineApi(missionId)
      .then((events) => {
        if (timelineSeqRef.current !== seq) return;
        setTimelineEvents(events);
        setTimelineLoadedFor(missionId);
      })
      .catch(() => {
        if (timelineSeqRef.current !== seq) return;
        setTimelineEvents([]);
        setTimelineLoadedFor(missionId);
      });
  }, [selectedMission?.id]);

  // Index the latest real recorded event per journey stage
  const stageEventMap = useMemo(() => {
    const map = new Map<number, TimelineEventItem>();
    for (const ev of timelineEvents) {
      const idx = journeyStageIndex(ev.new_state ?? undefined);
      if (idx < 0) continue;
      const prev = map.get(idx);
      if (!prev || ev.event_occurred_at >= prev.event_occurred_at) {
        map.set(idx, ev);
      }
    }
    return map;
  }, [timelineEvents]);

  const total = ambulances.length;
  const available = ambulances.filter((a) => a.operationalStatus === 'AVAILABLE').length;
  const enRoute = ambulances.filter((a) =>
    ['EN_ROUTE', 'ASSIGNED', 'TRANSPORTING', 'ON_MISSION'].includes(a.operationalStatus)
  ).length;
  const suspended = ambulances.filter((a) =>
    ['SUSPENDED', 'OUT_OF_SERVICE', 'MAINTENANCE'].includes(a.operationalStatus)
  ).length;
  const other = Math.max(0, total - available - enRoute - suspended);

  const radius = 32;
  const circ = 2 * Math.PI * radius;
  const segAvail = total > 0 ? (available / total) * circ : 0;
  const segRoute = total > 0 ? (enRoute / total) * circ : 0;
  const segOther = total > 0 ? (other / total) * circ : 0;
  const segOos = total > 0 ? (suspended / total) * circ : 0;

  const activeIdx = journeyStageIndex(selectedMission?.canonicalStage);
  const progressPct =
    activeIdx >= 0 ? (activeIdx / (JOURNEY_STEPS.length - 1)) * 100 : 0;
  const isBlocked =
    selectedMission?.canonicalStage === 'NO_ELIGIBLE_RESOURCE' ||
    Boolean(selectedMission?.hasActiveEscalation);

  const inspectedIdx = selectedStepKey
    ? JOURNEY_STEPS.findIndex((s) => s.key === selectedStepKey)
    : -1;
  const inspectedStep = inspectedIdx >= 0 ? JOURNEY_STEPS[inspectedIdx] : null;

  return (
    <section className="grid gap-3.5 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
      {/* 1. Fleet Overview (4-segment accurate donut) */}
      <button
        type="button"
        onClick={onOpenFleet}
        className="lg-dispatch-panel flex cursor-pointer flex-col p-4 text-left transition-colors hover:border-[#27e8f2]/55"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
            <Truck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <span>Fleet Overview</span>
          </h2>
          <ArrowRight className="h-3.5 w-3.5 text-[#96b3c4]" aria-hidden="true" />
        </div>

        <div className="mt-3 flex w-full items-center gap-4">
          <div className="relative flex h-[80px] w-[80px] shrink-0 items-center justify-center">
            <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="40" cy="40" r={radius} fill="none" stroke="#17445b" strokeWidth="8" />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke="#00c99a"
                strokeWidth="8"
                strokeDasharray={`${segAvail} ${circ}`}
                strokeDashoffset={0}
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke="#22d3ee"
                strokeWidth="8"
                strokeDasharray={`${segRoute} ${circ}`}
                strokeDashoffset={-segAvail}
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="8"
                strokeDasharray={`${segOther} ${circ}`}
                strokeDashoffset={-(segAvail + segRoute)}
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke="#ef4444"
                strokeWidth="8"
                strokeDasharray={`${segOos} ${circ}`}
                strokeDashoffset={-(segAvail + segRoute + segOther)}
              />
            </svg>
            <div className="absolute text-center leading-tight">
              <p className="font-display text-base font-extrabold text-[#eaf7fc] tabular-nums">
                {total}
              </p>
              <p className="text-[8px] text-[#96b3c4]">Total</p>
            </div>
          </div>

          <ul className="min-w-0 flex-1 space-y-1 text-[11px]">
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#00c99a]" /> Available
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{available}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#22d3ee]" /> Assigned / Route
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{enRoute}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#f59e0b]" /> Other Status
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{other}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#ef4444]" /> OOS / Suspended
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{suspended}</span>
            </li>
          </ul>
        </div>
      </button>

      {/* 2. Interactive 7-Stage Response Journey */}
      <div className="lg-dispatch-panel flex min-w-0 flex-col justify-between p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Response Journey</h2>
          <div className="flex items-center gap-2">
            {isBlocked ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ff9aa6]">
                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                Escalated
              </span>
            ) : null}
            <span className="font-mono text-[10px] font-semibold text-[#27e8f2]">
              {selectedMission?.missionCode ?? 'No mission selected'}
            </span>
          </div>
        </div>

        {/* Desktop / Tablet horizontal stage track */}
        <div className="mt-4 hidden overflow-x-auto pb-1 sm:block">
          <div className="relative min-w-[430px]">
            {/* Background track line */}
            <div
              aria-hidden="true"
              className="absolute top-[17px] right-[26px] left-[26px] h-[2px] rounded-full bg-[#17445b]"
            />
            {/* Animated progress line */}
            <motion.div
              aria-hidden="true"
              className={`absolute top-[17px] left-[26px] h-[2px] rounded-full ${
                isBlocked ? 'bg-[#ff4d61]' : 'bg-[#00c99a]'
              }`}
              initial={false}
              animate={{ width: `calc(${progressPct}% * (1 - 52px / 100%))` }}
              style={{
                maxWidth: 'calc(100% - 52px)',
              }}
              transition={{ duration: reducedMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
            />

            <ol className="relative z-10 flex items-start justify-between gap-1" aria-label="Selected mission lifecycle">
              {JOURNEY_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const done = activeIdx > idx;
                const current = activeIdx === idx;
                const isSelected = selectedStepKey === step.key;
                const stageEvent = stageEventMap.get(idx);

                return (
                  <li key={step.key} className="flex flex-1 flex-col items-center text-center">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedStepKey((prev) => (prev === step.key ? null : step.key))
                      }
                      aria-current={current ? 'step' : undefined}
                      aria-label={`${step.label}: ${done ? 'Completed' : current ? 'Active' : 'Upcoming'}${stageEvent ? `, recorded ${formatIstDateTime(stageEvent.event_occurred_at)}` : ''}`}
                      className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                        done
                          ? 'border-[#00c99a] bg-[#062d28] text-[#7ef2d4]'
                          : current
                            ? isBlocked
                              ? 'border-[#ff4d61] bg-[#2a1019] text-[#ff8f9c]'
                              : 'border-[#27e8f2] bg-[#0b3347] text-white'
                            : 'border-[#17445b] bg-[#061a2b] text-[#7fa0b3] hover:border-[#27e8f2]/50'
                      } ${isSelected ? 'ring-2 ring-[#27e8f2]/60 ring-offset-1 ring-offset-[#061a2b]' : ''}`}
                    >
                      {done ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <span
                      className={`mt-1.5 text-[9.5px] leading-tight font-semibold ${
                        done || current ? 'text-[#eaf7fc]' : 'text-[#7fa0b3]'
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="mt-0.5 font-mono text-[8px] uppercase text-[#7fa0b3]">
                      {done ? 'Done' : current ? 'Active' : 'Pending'}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* Mobile vertical stage list (no awkward horizontal scroll) */}
        <ol className="mt-3 space-y-1.5 sm:hidden" aria-label="Selected mission lifecycle mobile">
          {JOURNEY_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const done = activeIdx > idx;
            const current = activeIdx === idx;
            const stageEvent = stageEventMap.get(idx);
            const isSelected = selectedStepKey === step.key;
            return (
              <li key={step.key}>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedStepKey((prev) => (prev === step.key ? null : step.key))
                  }
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left ${
                    isSelected
                      ? 'border-[#27e8f2]/70 bg-[#0b3347]/60'
                      : 'border-[#17445b]/60 bg-[#041421]/50'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      done
                        ? 'border-[#00c99a] bg-[#062d28] text-[#7ef2d4]'
                        : current
                          ? isBlocked
                            ? 'border-[#ff4d61] bg-[#2a1019] text-[#ff8f9c]'
                            : 'border-[#27e8f2] bg-[#0b3347] text-white'
                          : 'border-[#17445b] bg-[#061a2b] text-[#7fa0b3]'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : <Icon className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold text-[#eaf7fc]">
                      {step.label}
                    </span>
                    <span className="block truncate font-mono text-[9px] text-[#7fa0b3]">
                      {stageEvent
                        ? formatIstDateTime(stageEvent.event_occurred_at)
                        : done
                          ? 'Completed'
                          : current
                            ? 'Active'
                            : 'Pending'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Stage Status Footer / Clickable Details Strip */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b]/70 bg-[#041421]/75 px-2.5 py-1.5 font-mono text-[9.5px] text-[#9eb8c7]">
          {inspectedStep ? (
            <span>
              <strong className="text-[#eaf7fc]">{inspectedStep.label}</strong> ·{' '}
              {(() => {
                const ev = stageEventMap.get(inspectedIdx);
                if (ev) {
                  return `${(ev.new_state ?? ev.event_type).replaceAll('_', ' ')} · ${formatIstDateTime(ev.event_occurred_at)}${ev.actor_role ? ` · ${ev.actor_role}` : ''}`;
                }
                if (activeIdx > inspectedIdx) {
                  return timelineLoadedFor === selectedMission?.id
                    ? 'Completed · No event timestamp recorded.'
                    : 'Loading timeline…';
                }
                if (activeIdx === inspectedIdx) {
                  return `${selectedMission?.canonicalStage.replaceAll('_', ' ')}${selectedMission?.lastEventAt ? ` · ${formatIstDateTime(selectedMission.lastEventAt)}` : ''}`;
                }
                return 'Pending.';
              })()}
            </span>
          ) : (
            <span>
              {selectedMission
                ? `Current: ${selectedMission.canonicalStage.replaceAll('_', ' ')}${selectedMission.assignedAmbulanceCode ? ` · ${selectedMission.assignedAmbulanceCode}` : ''}`
                : 'Select an incident.'}
            </span>
          )}
          {selectedMission?.lastEventAt && !inspectedStep ? (
            <span className="text-[#7fa0b3]">{formatIstDateTime(selectedMission.lastEventAt)}</span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
