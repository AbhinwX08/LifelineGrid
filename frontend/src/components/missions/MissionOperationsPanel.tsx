import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldAlert } from 'lucide-react';
import { formatIstTime } from '../../utils/datetime';
import { useEffect, useState } from 'react';
import {
  acknowledgeHandoverApi,
  acknowledgeMissionApi,
  completeHandoverApi,
  escalateMissionApi,
  fetchMissionTimelineApi,
  fetchOperationalBoardApi,
  initiateHandoverApi,
  recordArrivalApi,
  transitionMissionApi,
  type OperationalMissionRow,
  type TimelineEventItem,
} from '../../services/mission-lifecycle.service';
import { useMissionSse } from '../../hooks/useMissionSse';
import type { WorkspaceType } from '../../types/auth';
import { LoadingState } from '../ui/LoadingState';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';

const INITIAL_MISSIONS_COUNT = 5;

const FILTERS = [
  'ALL',
  'AWAITING_ALLOCATION',
  'AWAITING_ACK',
  'EN_ROUTE',
  'ON_SCENE',
  'AWAITING_HANDOVER',
  'ESCALATED',
  'COMPLETED',
] as const;

function formatEtaLabel(m: OperationalMissionRow): string {
  if (m.etaMinSeconds === null || m.etaMaxSeconds === null) {
    return 'ETA unavailable';
  }
  const minM = Math.round(m.etaMinSeconds / 60);
  const maxM = Math.max(minM + 1, Math.round(m.etaMaxSeconds / 60));
  const tag =
    m.etaSource === 'SIMULATED_HAVERSINE_FALLBACK'
      ? 'SIMULATED ETA'
      : m.etaSource === 'MANUAL_CREW_UPDATE'
        ? 'MANUAL'
        : m.etaSource;
  return `${minM}–${maxM} min · ${tag}`;
}

export function MissionOperationsPanel({ workspaceType }: { workspaceType: WorkspaceType }) {
  const [missions, setMissions] = useState<OperationalMissionRow[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [timelineMissionId, setTimelineMissionId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineEventItem[]>([]);
  const [escalateId, setEscalateId] = useState<string | null>(null);
  const [escCategory, setEscCategory] = useState('CONDITION_CHANGE_REPORTED');
  const [escNote, setEscNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [missionsExpanded, setMissionsExpanded] = useState(false);

  useEffect(() => {
    setMissionsExpanded(false);
  }, [filter]);

  async function loadBoard(activeFilter = filter) {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchOperationalBoardApi(activeFilter);
      setMissions(rows);
      setLastUpdated(formatIstTime(new Date()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mission operations board.');
    } finally {
      setLoading(false);
    }
  }

  const { state: sseState } = useMissionSse(timelineMissionId, () => {
    void loadBoard(filter);
    if (timelineMissionId) {
      void fetchMissionTimelineApi(timelineMissionId).then((rows) => setTimeline(rows)).catch(() => {});
    }
  });

  useEffect(() => {
    void loadBoard(filter);
    // Reduce unnecessary polling when healthy SSE stream is active; resume automatically otherwise
    const pollMs = sseState === 'LIVE CONNECTION' ? 120_000 : 30_000;
    const timer = setInterval(() => void loadBoard(filter), pollMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, sseState]);

  async function runAction(missionId: string, label: string, fn: () => Promise<unknown>) {
    setBusyId(missionId);
    setError(null);
    setFeedback(null);
    try {
      await fn();
      setFeedback(label);
      await loadBoard(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mission action failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function openTimeline(missionId: string) {
    if (timelineMissionId === missionId) {
      setTimelineMissionId(null);
      return;
    }
    try {
      const rows = await fetchMissionTimelineApi(missionId);
      setTimeline(rows);
      setTimelineMissionId(missionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mission timeline.');
    }
  }

  async function submitEscalation(missionId: string) {
    if (escNote.trim().length < 3) {
      setError('Enter a brief operational escalation note.');
      return;
    }
    await runAction(missionId, 'Escalation alert sent to dispatcher and receiving hospital.', async () => {
      await escalateMissionApi(missionId, { category: escCategory, note: escNote.trim() });
      setEscalateId(null);
      setEscNote('');
    });
  }

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-navy)]">
            {workspaceType === 'PATIENT'
              ? 'My Mission Status (Minimal Privacy-Preserving View)'
              : 'Mission Lifecycle, Operational Tracking & Auditable Handover'}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            {workspaceType === 'PATIENT'
              ? 'Displays broad status only. Internal notes, crew identities, and private hospital records are never exposed.'
              : 'Periodic polling (30s) · Central server-enforced state machine · Handover requires explicit hospital acknowledgement.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-[var(--radius-sm)] border px-2 py-0.5 font-mono text-[10px] font-bold ${
              sseState === 'LIVE CONNECTION'
                ? 'border-[var(--color-teal)]/50 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]'
                : 'border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)]'
            }`}
          >
            {sseState}
          </span>
          {lastUpdated ? (
            <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">
              Updated {lastUpdated}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void loadBoard(filter)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-navy)]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {workspaceType === 'DISPATCHER' ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-1 font-mono text-[10px] font-semibold ${
                filter === f
                  ? 'border-[var(--color-navy)] bg-[var(--color-navy)] text-white'
                  : 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div role="status" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]">
          {feedback}
        </div>
      ) : null}

      <div id="mission-operations-list" className="mt-4 space-y-3">
        {loading ? (
          <LoadingState label="Loading mission lifecycle records..." />
        ) : missions.length === 0 ? (
          <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-[var(--color-offwhite)] p-6 text-center text-xs text-[var(--color-ink-muted)]">
            No authorized missions match this view.
          </p>
        ) : (
          (missionsExpanded ? missions : missions.slice(0, INITIAL_MISSIONS_COUNT)).map((m) => (
            <div
              key={m.id}
              className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[var(--color-navy)]">
                    {m.missionCode}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-navy)]">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {m.canonicalStage}
                  </span>
                  {m.hasActiveEscalation ? (
                    <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-coral-ink)]">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      ESCALATED ({m.activeEscalationCategory})
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-[11px] text-[var(--color-ink-muted)]">
                  {formatEtaLabel(m)}
                </span>
              </div>

              {workspaceType === 'PATIENT' ? (
                <div className="mt-2 grid gap-2 text-[11px] text-[var(--color-ink-muted)] sm:grid-cols-3">
                  <div>Ambulance Assigned: <strong className="text-[var(--color-navy)]">{m.ambulanceAssigned ? 'Yes' : 'Pending'}</strong></div>
                  <div>Hospital Status: <strong className="text-[var(--color-navy)]">{m.receivingHospitalStatus ?? 'PENDING'}</strong></div>
                  <div>Last Update: <strong className="text-[var(--color-navy)]">{formatIstTime(m.updatedAt)}</strong></div>
                </div>
              ) : (
                <>
                  <div className="mt-2 grid gap-2 text-[11px] text-[var(--color-ink-muted)] sm:grid-cols-4">
                    <div>Unit: <span className="font-mono text-[var(--color-navy)]">{m.assignedAmbulanceCode ?? 'Unassigned'}</span></div>
                    <div>Hospital: <span className="text-[var(--color-navy)]">{m.receivingHospitalName ?? 'None'}</span></div>
                    <div>Referral / Capacity: <span className="font-mono text-[var(--color-navy)]">{m.referralStatus ?? '—'} / {m.capacityConfirmationState ?? 'UNCONFIRMED'}</span></div>
                    <div>Handover: <span className="font-mono text-[var(--color-navy)]">{m.handoverStatus ?? 'NOT_STARTED'}</span></div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {workspaceType === 'AMBULANCE' &&
                    (m.crewAssignmentStatus === 'OFFERED' ||
                      (['RESOURCE_ASSIGNED', 'ASSIGNED', 'ASSIGNMENT_PENDING'].includes(
                        m.currentState ?? ''
                      ) &&
                        m.crewAssignmentStatus !== 'ACCEPTED')) ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Mission receipt acknowledged.', () => acknowledgeMissionApi(m.id))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        Acknowledge Mission
                      </button>
                    ) : null}

                    {workspaceType === 'AMBULANCE' && m.crewAssignmentStatus !== 'OFFERED' && m.currentState === 'CREW_ACKNOWLEDGED' && m.versionNumber ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Updated to EN_ROUTE_TO_PATIENT.', () => transitionMissionApi(m.id, { nextState: 'EN_ROUTE_TO_PATIENT', expectedVersion: m.versionNumber! }))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        En Route to Patient
                      </button>
                    ) : null}

                    {workspaceType === 'AMBULANCE' && m.crewAssignmentStatus !== 'OFFERED' && m.canonicalStage === 'EN_ROUTE_TO_PATIENT' && m.versionNumber ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Marked ON_SCENE.', () => transitionMissionApi(m.id, { nextState: 'ON_SCENE', expectedVersion: m.versionNumber! }))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        Arrived On Scene
                      </button>
                    ) : null}

                    {workspaceType === 'AMBULANCE' && m.crewAssignmentStatus !== 'OFFERED' && m.canonicalStage === 'ON_SCENE' && m.versionNumber ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Patient contact confirmed.', () => transitionMissionApi(m.id, { nextState: 'PATIENT_CONTACT_CONFIRMED', expectedVersion: m.versionNumber! }))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        Confirm Patient Contact
                      </button>
                    ) : null}

                    {workspaceType === 'AMBULANCE' &&
                    m.crewAssignmentStatus !== 'OFFERED' &&
                    [
                      'PATIENT_CONTACT_CONFIRMED',
                      'TRANSPORT_DECISION_RECORDED',
                      'PATIENT_ONBOARD',
                      'PATIENT_PICKED_UP',
                      'FACILITY_ACCEPTED',
                      'DESTINATION_ACCEPTED',
                    ].includes(m.currentState ?? '') &&
                    m.versionNumber ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Transport started (EN_ROUTE_TO_HOSPITAL).', () => transitionMissionApi(m.id, { nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: m.versionNumber! }))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        Begin Transport
                      </button>
                    ) : null}

                    {['AMBULANCE', 'HOSPITAL', 'DISPATCHER'].includes(workspaceType) &&
                    ['EN_ROUTE_TO_HOSPITAL', 'EN_ROUTE_TO_FACILITY', 'TRANSPORTING', 'FACILITY_ACCEPTED'].includes(m.currentState ?? '') ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Hospital arrival confirmed.', () => recordArrivalApi(m.id))}
                        className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-teal)] bg-[var(--color-teal-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-teal-ink)]"
                      >
                        Confirm Arrival
                      </button>
                    ) : null}

                    {workspaceType === 'AMBULANCE' &&
                    ['ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'AT_RECEIVING_FACILITY'].includes(m.currentState ?? '') ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Handover initiated; awaiting hospital acknowledgement.', () => initiateHandoverApi(m.id))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-amber)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-navy)]"
                      >
                        Initiate Handover
                      </button>
                    ) : null}

                    {workspaceType === 'HOSPITAL' && m.handoverStatus === 'HANDOVER_IN_PROGRESS' ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Handover explicitly acknowledged.', () => acknowledgeHandoverApi(m.id))}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Acknowledge Handover
                      </button>
                    ) : null}

                    {workspaceType === 'HOSPITAL' && m.handoverStatus === 'ACKNOWLEDGED' ? (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void runAction(m.id, 'Handover completed.', () => completeHandoverApi(m.id))}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Complete Handover
                      </button>
                    ) : null}

                    {['AMBULANCE', 'DISPATCHER', 'HOSPITAL'].includes(workspaceType) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setEscalateId(escalateId === m.id ? null : m.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-coral-ink)]"
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Escalate
                        </button>
                        <button
                          type="button"
                          onClick={() => void openTimeline(m.id)}
                          className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-navy)]"
                        >
                          {timelineMissionId === m.id ? 'Hide Timeline' : 'Timeline'}
                        </button>
                      </>
                    ) : null}
                  </div>

                  {escalateId === m.id ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/45 bg-[var(--color-surface)] p-2.5">
                      <select
                        value={escCategory}
                        onChange={(e) => setEscCategory(e.target.value)}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      >
                        <option value="CONDITION_CHANGE_REPORTED">CONDITION_CHANGE_REPORTED</option>
                        <option value="OPERATIONAL_DELAY">OPERATIONAL_DELAY</option>
                        <option value="ROUTE_HAZARD">ROUTE_HAZARD</option>
                        <option value="EQUIPMENT_ISSUE">EQUIPMENT_ISSUE</option>
                        <option value="HANDOVER_DELAY">HANDOVER_DELAY</option>
                        <option value="OTHER">OTHER</option>
                      </select>
                      <input
                        type="text"
                        value={escNote}
                        onChange={(e) => setEscNote(e.target.value)}
                        placeholder="Short operational note (no diagnosis)..."
                        className="min-w-[200px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void submitEscalation(m.id)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-coral)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Send Alert
                      </button>
                    </div>
                  ) : null}

                  {timelineMissionId === m.id ? (
                    <div className="mt-2 space-y-1.5 border-t border-[var(--color-border)] pt-2">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                        Mission Black Box · 5-Question Record (Read-Only)
                      </p>
                      {timeline.length === 0 ? (
                        <p className="text-[11px] text-[var(--color-ink-muted)]">No events recorded yet.</p>
                      ) : (
                        timeline.map((ev) => (
                          <div key={ev.id} className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-[11px]">
                            <dl className="grid gap-1 sm:grid-cols-2 lg:grid-cols-5">
                              <div>
                                <dt className="font-mono text-[9px] uppercase text-[var(--color-ink-muted)]">What</dt>
                                <dd className="font-mono font-bold text-[var(--color-navy)]">{ev.event_type}</dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[9px] uppercase text-[var(--color-ink-muted)]">When</dt>
                                <dd className="font-mono text-[var(--color-ink)]">{formatIstTime(ev.event_occurred_at)}</dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[9px] uppercase text-[var(--color-ink-muted)]">Who</dt>
                                <dd className="text-[var(--color-ink)]">{ev.actor_role ?? 'Not recorded'}</dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[9px] uppercase text-[var(--color-ink-muted)]">Why</dt>
                                <dd className="text-[var(--color-ink)]">{ev.reason ?? 'Not recorded'}</dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[9px] uppercase text-[var(--color-ink-muted)]">Changed</dt>
                                <dd className="font-mono text-[var(--color-ink)]">
                                  {ev.new_state
                                    ? `${ev.previous_state ?? '—'} → ${ev.new_state}`
                                    : 'Not recorded'}
                                </dd>
                              </div>
                            </dl>
                          </div>
                        ))
                      )}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ))
        )}
      </div>
      {!loading ? (
        <ShowMoreToggle
          expanded={missionsExpanded}
          onToggle={() => setMissionsExpanded((prev) => !prev)}
          totalCount={missions.length}
          initialCount={INITIAL_MISSIONS_COUNT}
          tone="light"
          controlsId="mission-operations-list"
          sectionLabel="mission lifecycle records"
        />
      ) : null}
    </section>
  );
}
