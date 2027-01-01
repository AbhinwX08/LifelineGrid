import { useCallback, useEffect, useRef, useState } from 'react';
import { DashboardAssistantWidget } from '../components/chatbot/DashboardAssistantWidget';
import { CrewMaintenancePanel } from '../components/crew/CrewMaintenancePanel';
import { MissionPatientVitalsStrip } from '../components/vitals/VitalsDisplay';
import { formatIstDateTime } from '../utils/datetime';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BriefcaseMedical,
  CheckCircle2,
  ClipboardList,
  MapPin,
  MessageSquare,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMissionSse } from '../hooks/useMissionSse';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import { ApiClientError } from '../services/http-client';
import { fetchReadiness } from '../services/health.service';
import {
  fetchCrewWorkspaceApi,
  fetchVehicleBoundCrewWorkspaceApi,
  sendCrewMissionNoteApi,
  type CrewWorkspacePayload,
} from '../services/crew.service';
import {
  acknowledgeMissionApi,
  escalateMissionApi,
  initiateHandoverApi,
  recordArrivalApi,
  transitionMissionApi,
} from '../services/mission-lifecycle.service';
import {
  reportShiftIssueApi,
  submitOneTapCheckInApi,
} from '../services/trustnet.service';
import { CrewSidebar, type CrewSectionId } from '../components/crew/CrewSidebar';
import { CrewTopBar, type CrewConnectionLabel } from '../components/crew/CrewTopBar';
import { CrewPrimaryActionBar } from '../components/crew/CrewPrimaryActionBar';
import { CrewBodyAndVitalsPanel } from '../components/crew/CrewBodyAndVitalsPanel';
import { CrewMissionMapPanel } from '../components/crew/CrewMissionMapPanel';
import { RouteIntelligencePanel } from '../components/routing/RouteIntelligencePanel';
import { CrewSecondaryDrawer } from '../components/crew/CrewSecondaryDrawer';
import { CrewClinicalCoordinationPanel } from '../components/crew/CrewClinicalCoordinationPanel';
import type { PatientVitalsLatestPayload } from '../services/vitals.service';
import '../styles/crew-dashboard.css';

export function AmbulanceDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { ambulanceId } = useParams<{ ambulanceId?: string }>();

  const [activeSection, setActiveSection] = useState<CrewSectionId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workspace, setWorkspace] = useState<CrewWorkspacePayload | null>(null);
  const [latestVitals, setLatestVitals] = useState<PatientVitalsLatestPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vehicleAccessDenied, setVehicleAccessDenied] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [apiHealthy, setApiHealthy] = useState<'ok' | 'degraded' | 'down'>('ok');

  // Modals: issue reporting, escalation, support/control message
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueCategory, setIssueCategory] = useState<
    'OXYGEN_READINESS' | 'STRETCHER_ISSUE' | 'EQUIPMENT_ISSUE' | 'VEHICLE_ISSUE' | 'CREW_AVAILABILITY' | 'OTHER'
  >('EQUIPMENT_ISSUE');
  const [issueSeverity, setIssueSeverity] = useState<'MINOR' | 'MODERATE' | 'CRITICAL_SAFETY'>('MINOR');
  const [issueNote, setIssueNote] = useState('');

  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escCategory, setEscCategory] = useState('CONDITION_CHANGE_REPORTED');
  const [escNote, setEscNote] = useState('');

  const [commText, setCommText] = useState('');
  const [commKind, setCommKind] = useState<'CONTROL_MESSAGE' | 'SUPPORT_REQUEST' | 'HANDOVER_NOTE'>('CONTROL_MESSAGE');

  const loadWorkspace = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [ws, ready] = await Promise.all([
          ambulanceId
            ? fetchVehicleBoundCrewWorkspaceApi(ambulanceId, signal)
            : fetchCrewWorkspaceApi(signal),
          fetchReadiness(signal).catch(() => null),
        ]);
        if (signal?.aborted) return;
        setWorkspace(ws);
        setVehicleAccessDenied(null);
        setError(null);
        setApiHealthy(!ready ? 'degraded' : ready.database.status === 'connected' ? 'ok' : 'degraded');
      } catch (err) {
        if (signal?.aborted) return;
        if (
          err instanceof ApiClientError &&
          (err.statusCode === 403 || err.statusCode === 404) &&
          ambulanceId
        ) {
          // NEVER silently fall back to another vehicle (e.g. AMB-C3).
          setWorkspace(null);
          setVehicleAccessDenied(err.message);
          setError(null);
          setApiHealthy('ok');
        } else {
          setApiHealthy('down');
          setError(err instanceof Error ? err.message : 'Unable to load ambulance crew workspace.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [ambulanceId]
  );

  const missionId = workspace?.activeMission?.id ?? null;

  // Coalesce & deduplicate dual workspace + mission SSE updates so rapid bursts
  // trigger one authoritative backend refresh instead of duplicate requests.
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const reloadTimerRef = useRef<number | null>(null);

  const scheduleReloadForEvent = useCallback(
    (eventId?: string) => {
      if (eventId) {
        const seen = seenEventIdsRef.current;
        if (seen.has(eventId)) return;
        if (seen.size >= 200) {
          const oldest = seen.values().next().value;
          if (oldest !== undefined) seen.delete(oldest);
        }
        seen.add(eventId);
      }
      if (reloadTimerRef.current !== null) return;
      reloadTimerRef.current = window.setTimeout(() => {
        reloadTimerRef.current = null;
        void loadWorkspace();
      }, 120);
    },
    [loadWorkspace]
  );

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setLatestVitals(null);
  }, [missionId]);

  // Workspace-level SSE ensures idle crews (missionId === null) receive newly assigned
  // missions, shift updates, and reassignments immediately without polling lag.
  const { state: workspaceSseState } = useWorkspaceSse(
    (event) => {
      scheduleReloadForEvent(event.eventId);
    },
    {
      onResyncRequired: () => {
        void loadWorkspace();
      },
    }
  );

  // Mission-scoped SSE stays active alongside workspace SSE for active mission updates.
  const { state: missionSseState } = useMissionSse(missionId, (event) => {
    const maybeEventId =
      event && typeof event === 'object' && 'eventId' in event && typeof (event as { eventId?: unknown }).eventId === 'string'
        ? (event as { eventId: string }).eventId
        : undefined;
    scheduleReloadForEvent(maybeEventId);
  });

  const sseState =
    workspaceSseState === 'LIVE CONNECTION' || missionSseState === 'LIVE CONNECTION'
      ? 'LIVE CONNECTION'
      : workspaceSseState === 'RECONNECTING' || missionSseState === 'RECONNECTING'
        ? 'RECONNECTING'
        : workspaceSseState;

  useEffect(() => {
    const controller = new AbortController();
    void loadWorkspace(controller.signal);
    const pollMs = sseState === 'LIVE CONNECTION' ? 60_000 : 25_000;
    const t = window.setInterval(() => void loadWorkspace(), pollMs);
    return () => {
      controller.abort();
      window.clearInterval(t);
    };
  }, [loadWorkspace, sseState]);

  const connectionLabel: CrewConnectionLabel =
    typeof navigator !== 'undefined' && !navigator.onLine
      ? 'Offline'
      : apiHealthy === 'down'
        ? 'Data unavailable'
        : sseState === 'RECONNECTING'
          ? 'Reconnecting'
          : apiHealthy === 'degraded'
            ? 'Reconnecting'
            : 'Connected';

  async function runAction(label: string, fn: () => Promise<unknown>) {
    setActionBusy(true);
    setError(null);
    setToast(null);
    try {
      await fn();
      setToast(label);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleShiftYes() {
    const shiftId = workspace?.activeShift?.shift_id;
    if (!shiftId) return;
    await runAction('Shift readiness acknowledged in TRUSTNET.', () =>
      submitOneTapCheckInApi(shiftId, `crew-ui-${shiftId}-${Date.now()}`)
    );
  }

  async function handleIssueSubmit(e: React.FormEvent) {
    e.preventDefault();
    const shiftId = workspace?.activeShift?.shift_id;
    if (!shiftId) return;
    await runAction('Operational issue logged to TRUSTNET.', async () => {
      await reportShiftIssueApi(shiftId, {
        issueCategory,
        severity: issueSeverity,
        explanation: issueNote.trim() || undefined,
      });
      setIssueOpen(false);
      setIssueNote('');
    });
  }

  async function handleEscalateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = workspace?.activeMission?.id;
    if (!id || escNote.trim().length < 3) return;
    await runAction('Mission escalation submitted to dispatcher & hospital.', async () => {
      await escalateMissionApi(id, { category: escCategory, note: escNote.trim() });
      setEscalateOpen(false);
      setEscNote('');
    });
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    const id = workspace?.activeMission?.id;
    if (!id || commText.trim().length < 3) return;
    await runAction('In-app message recorded (external SMS/email not configured).', async () => {
      await sendCrewMissionNoteApi(id, {
        body: commText.trim(),
        kind: commKind,
        ...(workspace?.vehicle?.vehicleCode
          ? { ambulanceId: workspace.vehicle.vehicleCode }
          : {}),
      });
      setCommText('');
    });
  }

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  const mission = workspace?.activeMission ?? null;
  const unreadCount = (workspace?.notifications ?? []).filter((n) => !n.is_read).length;

  return (
    <div className="lg-crew-shell flex min-h-screen flex-col lg:flex-row">
      <CrewSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        unreadNotifications={unreadCount}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((p) => !p)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <CrewTopBar
          connectionState={connectionLabel}
          crewName={workspace?.crew.displayName ?? user?.displayName ?? 'Crew Member'}
          crewEmail={workspace?.crew.email ?? user?.email ?? null}
          crewRole={workspace?.crew.certificationRole ?? null}
          organizationName={workspace?.crew.organizationName ?? workspace?.crew.operatorName ?? null}
          teamCode={workspace?.crew.crewCode ?? null}
          vehicleCode={workspace?.vehicle?.vehicleCode ?? null}
          unreadNotifications={unreadCount}
          locationLat={mission?.pickup.latitude ?? workspace?.vehicle?.latitude ?? null}
          locationLng={mission?.pickup.longitude ?? workspace?.vehicle?.longitude ?? null}
          locationLabel={mission?.pickup.locationLabel ?? null}
          hasMultipleWorkspaces={(user?.memberships.length ?? 0) > 1}
          onRefresh={() => void loadWorkspace()}
          onOpenNotifications={() => setActiveSection('communication')}
          onOpenSettings={() => setActiveSection('settings')}
          onSignOut={() => void handleSignOut()}
        />

        <main className="min-w-0 flex-1 space-y-4 p-4 lg:p-5">
          {toast ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#00c99a]/45 bg-[#00c99a]/15 px-4 py-2.5 text-xs text-[#99f6e4]">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {toast}
              </span>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setToast(null)}
                className="cursor-pointer rounded p-0.5 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {error ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-4 py-3 text-xs text-[#fecdd3]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {vehicleAccessDenied ? (
            <section
              role="alert"
              data-testid="relay-vehicle-access-denied"
              className="mx-auto max-w-xl space-y-4 rounded-2xl border border-[#ff4d61]/50 bg-[#2a161c]/85 p-6 text-[#fecdd3]"
            >
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-6 w-6 shrink-0 text-[#ff7888]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                  Vehicle Access Denied
                </h2>
              </div>
              <p className="text-sm">{vehicleAccessDenied}</p>
              <p className="text-xs text-[#f3cdd2]">
                Your session is strictly bound to its server-assigned ambulance. RELAY will never switch to another vehicle automatically.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  to="/relay/fleet"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white no-underline hover:brightness-110"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Return to Fleet Selection
                </Link>
              </div>
            </section>
          ) : loading || !workspace ? (
            <div className="space-y-4" role="status" aria-label="Loading Ambulance Crew Dashboard">
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                <div className="lg-crew-panel min-h-[132px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none lg:col-span-7" />
                <div className="lg-crew-panel min-h-[132px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none lg:col-span-5" />
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="lg-crew-panel min-h-[480px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none xl:col-span-7" />
                <div className="lg-crew-panel min-h-[420px] animate-pulse rounded-2xl bg-[#082033]/70 motion-reduce:animate-none xl:col-span-5" />
              </div>
            </div>
          ) : activeSection === 'home' ? (
            /* 1. REDESIGNED COMPACT OPERATIONAL COCKPIT */
            <div className="space-y-4">
              {/* Prominent Primary Actions Above the Fold */}
              <CrewPrimaryActionBar
                mission={mission}
                workspace={workspace}
                actionBusy={actionBusy}
                onAcknowledge={() =>
                  mission &&
                  void runAction('Mission assignment acknowledged.', () =>
                    acknowledgeMissionApi(mission.id)
                  )
                }
                onTransition={(nextState) =>
                  mission &&
                  void runAction(`Mission transitioned to ${nextState}.`, () =>
                    transitionMissionApi(mission.id, {
                      nextState,
                      expectedVersion: mission.versionNumber,
                    })
                  )
                }
                onArrival={() =>
                  mission &&
                  void runAction('Arrival at receiving hospital confirmed.', () =>
                    recordArrivalApi(mission.id)
                  )
                }
                onInitiateHandover={() =>
                  mission &&
                  void runAction('Handover initiated; awaiting hospital acknowledgement.', () =>
                    initiateHandoverApi(mission.id)
                  )
                }
                onShiftReadyYes={() => void handleShiftYes()}
                onShiftReadyNo={() => setIssueOpen(true)}
                onOpenEscalate={() => setEscalateOpen(true)}
                onOpenMissionDetails={() => setActiveSection('mission')}
              />

              {/* Two-Column Main Area: Enlarged Anatomy LEFT (7/12) + Compact Map & Location RIGHT (5/12) */}
              <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-12">
                <div id="crew-vitals-panel" className="min-w-0 xl:col-span-7">
                  <CrewBodyAndVitalsPanel
                    mission={mission}
                    onViewPatientDetails={() => setActiveSection('patient')}
                    onVitalsChange={setLatestVitals}
                  />
                </div>

                <div className="min-w-0 space-y-3 xl:col-span-5">
                  <CrewMissionMapPanel mission={mission} vehicle={workspace.vehicle} compact />

                  {/* Compact Location Summary beneath the short landscape map */}
                  <section
                    aria-label="Compact location summary"
                    className="lg-crew-panel space-y-2.5 rounded-2xl border border-[#17445b] bg-[#0b2030]/95 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                        <MapPin className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                        Location Summary
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveSection('navigation')}
                        className="cursor-pointer font-mono text-[10px] font-bold text-[#7ef2f7] hover:underline"
                      >
                        Full Map →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="min-w-0 rounded-lg border border-[#17445b]/70 bg-[#061826] px-2.5 py-2">
                        <p className="font-mono text-[9px] uppercase text-[#8ba7b8]">Vehicle Unit</p>
                        <p className="truncate font-mono font-bold text-[#eaf7fc]">
                          {workspace.vehicle?.vehicleCode ?? 'Unassigned'}
                        </p>
                        <p className="truncate font-mono text-[10px] text-[#9eb8c7]">
                          {workspace.vehicle?.latitude != null && workspace.vehicle?.longitude != null
                            ? `${workspace.vehicle.latitude.toFixed(4)}, ${workspace.vehicle.longitude.toFixed(4)}`
                            : 'Coords unavailable'}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-lg border border-[#17445b]/70 bg-[#061826] px-2.5 py-2">
                        <p className="font-mono text-[9px] uppercase text-[#8ba7b8]">Incident / Pickup</p>
                        <p className="truncate font-semibold text-[#eaf7fc]">
                          {mission?.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? 'Awaiting dispatch'}
                        </p>
                        <p className="truncate text-[10px] text-[#9eb8c7]">
                          {mission?.zoneName?.replace(/\s*\[DEMO\]/gi, '') ??
                            workspace.vehicle?.zoneName?.replace(/\s*\[DEMO\]/gi, '') ??
                            '—'}
                        </p>
                      </div>
                    </div>
                  </section>
                </div>
              </div>

              {/* Progressive Disclosure Drawer (Timeline, Crew 3D, Orbital, TRUSTNET Evidence, Maintenance, Diagnostics) */}
              <CrewSecondaryDrawer
                mission={mission}
                workspace={workspace}
                ambulanceId={ambulanceId ?? workspace.vehicle?.vehicleCode ?? null}
                vitals={latestVitals}
                actionBusy={actionBusy}
                onAcknowledge={() =>
                  mission &&
                  void runAction('Mission assignment acknowledged.', () =>
                    acknowledgeMissionApi(mission.id)
                  )
                }
                onTransition={(nextState) =>
                  mission &&
                  void runAction(`Mission transitioned to ${nextState}.`, () =>
                    transitionMissionApi(mission.id, {
                      nextState,
                      expectedVersion: mission.versionNumber,
                    })
                  )
                }
                onArrival={() =>
                  mission &&
                  void runAction('Arrival at receiving hospital confirmed.', () =>
                    recordArrivalApi(mission.id)
                  )
                }
                onInitiateHandover={() =>
                  mission &&
                  void runAction('Handover initiated; awaiting hospital acknowledgement.', () =>
                    initiateHandoverApi(mission.id)
                  )
                }
                onShiftReadyYes={() => void handleShiftYes()}
                onShiftReadyNo={() => setIssueOpen(true)}
                onOpenNavigation={() => setActiveSection('navigation')}
                onOpenCommunication={() => setActiveSection('communication')}
                onOpenSupport={() => {
                  setCommKind('SUPPORT_REQUEST');
                  setActiveSection('communication');
                }}
                onOpenEscalate={() => setEscalateOpen(true)}
                onOpenMissionDetails={() => setActiveSection('mission')}
                onOpenPatient={() => setActiveSection('patient')}
                onOpenVitals={() => {
                  document.getElementById('crew-vitals-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                onOpenCrew={() => setActiveSection('settings')}
                onOpenClinicalCoordination={() => setActiveSection('clinical-coordination')}
              />
            </div>
          ) : activeSection === 'mission' ? (
            /* 2. ACTIVE MISSION DETAIL & EVENT LOG */
            <div className="space-y-4">
              {mission?.id ? (
                <MissionPatientVitalsStrip
                  missionId={mission.id}
                  missionCodeLabel={mission.missionCode}
                  dark
                />
              ) : null}
              <section className="lg-crew-panel p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                    <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                      {mission ? `${mission.missionCode} — Full Mission Detail` : 'No Active Mission'}
                    </h2>
                  </div>
                  {mission ? (
                    <span className="rounded-full border border-[#27e8f2]/45 bg-[#00d5e8]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#27e8f2]">
                      {mission.currentState} · v{mission.versionNumber}
                    </span>
                  ) : null}
                </div>

                {!mission ? (
                  <p className="mt-4 text-xs text-[#96b3c4]">
                    Your unit currently has no assigned mission.
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                        <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Pickup</p>
                        <p className="mt-1 font-bold text-[#eaf7fc]">
                          {mission.pickup.locationLabel ?? '—'}
                        </p>
                        <p className="text-[11px] text-[#a9c2d0]">
                          {mission.pickup.landmarkDescription ?? 'No landmark recorded'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                        <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Destination</p>
                        <p className="mt-1 font-bold text-[#7ef2d4]">
                          {mission.destination
                            ? mission.destination.name.replace(/\s*\[DEMO\]/gi, '')
                            : 'Awaiting hospital acceptance'}
                        </p>
                        <p className="text-[11px] text-[#a9c2d0]">
                          Referral: {mission.destination?.referralStatus ?? 'NONE'} · Capacity:{' '}
                          {mission.destination?.capacityConfirmationState ?? 'UNCONFIRMED'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                        <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Handover</p>
                        <p className="mt-1 font-bold text-[#eaf7fc]">
                          {mission.handover?.handover_status ?? 'Not initiated'}
                        </p>
                        <p className="text-[11px] text-[#a9c2d0]">
                          {mission.handover?.handover_notes ?? 'No handover notes recorded yet.'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
                      <h3 className="font-display text-xs font-bold text-[#eaf7fc]">
                        Auditable Event Timeline ({mission.timeline.length})
                      </h3>
                      <ol className="mt-3 space-y-2 border-l border-[#1e5c78] pl-3">
                        {mission.timeline.map((ev) => (
                          <li key={ev.id} className="relative text-xs">
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 -left-[16.5px] h-2 w-2 rounded-full bg-[#27e8f2]"
                            />
                            <div className="flex flex-wrap justify-between gap-2">
                              <span className="font-mono font-bold text-[#eaf7fc]">
                                {ev.event_type.replaceAll('_', ' ')}
                              </span>
                              <span className="font-mono text-[11px] text-[#96b3c4]">
                                {formatIstDateTime(ev.event_occurred_at)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#a9c2d0]">
                              {ev.reason ?? 'Recorded state update.'} · {ev.actor_role ?? 'SYSTEM'}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </section>
            </div>
          ) : activeSection === 'navigation' ? (
            /* 3. DEDICATED NAVIGATION VIEW (full height + route intelligence) */
            <div className="space-y-4">
              <CrewMissionMapPanel mission={mission} vehicle={workspace.vehicle} compact={false} />
              {mission?.id && (
                <RouteIntelligencePanel
                  missionId={mission.id}
                  canManageRoute
                  canRequestTrafficAssistance={false}
                />
              )}
            </div>
          ) : activeSection === 'patient' ? (
            /* 4. DEDICATED PATIENT INFORMATION VIEW */
            <section className="lg-crew-panel p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
                <div className="flex items-center gap-2">
                  <UserRound className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    Authorized Patient Information
                  </h2>
                </div>
                <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#a9c2d0]">
                  ASSIGNED MISSION ONLY
                </span>
              </div>

              {!mission?.patient ? (
                <p className="mt-4 text-xs text-[#96b3c4]">
                  No authorized patient profile linked to an active mission.
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  <p className="rounded-xl border border-[#ffb547]/40 bg-[#2a2114]/60 p-3 text-xs text-[#fde68a]">
                    {mission.patient.verificationNote} Empty clinical fields do not mean negative findings.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                    {[
                      ['Display Name', mission.patient.displayName?.replace(/\s*\[DEMO\]/gi, '') ?? '—'],
                      ['Reference Code', mission.patient.refCode],
                      ['Preferred Language', mission.patient.preferredLanguage ?? '—'],
                      ['Age', 'Not recorded'],
                      ['Blood Group', 'Not recorded'],
                      ['Known Allergies', 'Not recorded'],
                      ['Medical History', 'Not recorded'],
                      ['Known Conditions', 'Not recorded'],
                      ['Coordination Notes', mission.patient.coordinationNotes ?? 'None recorded'],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                        <p className="font-mono text-[10px] uppercase text-[#96b3c4]">{k}</p>
                        <p className="mt-1 font-semibold text-[#eaf7fc]">{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ) : activeSection === 'clinical-coordination' ? (
            /* DEDICATED SHARED CLINICAL COORDINATION WORKSPACE */
            <CrewClinicalCoordinationPanel
              missionId={mission?.id ?? null}
              onUpdated={() => void loadWorkspace()}
            />
          ) : activeSection === 'communication' ? (
            /* 5. COMMUNICATION WORKSPACE */
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="lg-crew-panel lg-form-surface p-5">
                <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
                  <MessageSquare className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    Send Control / Support Message
                  </h2>
                </div>

                <p className="mt-3 rounded-lg border border-dashed border-[#ffb547]/45 bg-[#2a2114]/60 p-2.5 text-[11px] text-[#fde68a]">
                  In-app messaging is active. External SMS, voice calling, email, and push delivery are{' '}
                  <strong>not configured</strong> in this deployment.
                </p>

                <form onSubmit={(e) => void handleSendMessage(e)} className="mt-3 space-y-3">
                  <label className="block text-xs text-[#a9c2d0]">
                    Message Type
                    <select
                      value={commKind}
                      onChange={(e) => setCommKind(e.target.value as typeof commKind)}
                      className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
                    >
                      <option value="CONTROL_MESSAGE">Dispatcher / Control Message</option>
                      <option value="SUPPORT_REQUEST">Support Request</option>
                      <option value="HANDOVER_NOTE">Handover Note</option>
                    </select>
                  </label>
                  <label className="block text-xs text-[#a9c2d0]">
                    Message Body
                    <textarea
                      value={commText}
                      onChange={(e) => setCommText(e.target.value)}
                      rows={3}
                      minLength={3}
                      required
                      disabled={!mission || actionBusy}
                      placeholder="Write operational message linked to assigned mission…"
                      className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={!mission || actionBusy || commText.trim().length < 3}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Send In-App Message</span>
                  </button>
                </form>

                <div className="mt-4 space-y-2 border-t border-[#17445b]/80 pt-3">
                  <h3 className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">
                    Mission Messages ({mission?.notes.length ?? 0})
                  </h3>
                  {(mission?.notes ?? []).length === 0 ? (
                    <p className="text-xs text-[#96b3c4]">No messages recorded on this mission yet.</p>
                  ) : (
                    (mission?.notes ?? []).map((n) => (
                      <div key={n.id} className="rounded-lg border border-[#17445b]/70 bg-[#061c2c] p-2.5 text-xs">
                        <p className="text-[#eaf7fc]">{n.body}</p>
                        <p className="mt-1 font-mono text-[10px] text-[#96b3c4]">
                          {n.author_name.replace(/\s*\[DEMO\]/gi, '')} · In-app delivered · External unavailable
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="lg-crew-panel p-5">
                <h2 className="border-b border-[#17445b]/80 pb-3 font-display text-base font-bold text-[#eaf7fc]">
                  Notifications History ({workspace.notifications.length})
                </h2>
                {workspace.notifications.length === 0 ? (
                  <p className="mt-4 text-xs text-[#96b3c4]">No notifications yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {workspace.notifications.map((n) => (
                      <li key={n.id} className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3 text-xs">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-bold text-[#eaf7fc]">{n.title}</span>
                          <span className="font-mono text-[9px] text-[#ffd38f]">{n.channel}</span>
                        </div>
                        <p className="mt-1 text-[#c6dce8]">{n.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : activeSection === 'health-kit' ? (
            /* 6. HEALTH KIT — provenance-separated patient readiness record */
            <section className="lg-crew-panel p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
                <div className="flex items-center gap-2">
                  <BriefcaseMedical className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    Health Kit — Field Data &amp; Provenance
                  </h2>
                </div>
                <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#a9c2d0]">
                  NON-DIAGNOSTIC
                </span>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4 text-xs">
                  <h3 className="font-display font-bold text-[#7ef2d4]">Available Verified Coordination Data</h3>
                  <ul className="mt-2 space-y-1.5 text-[#c6dce8]">
                    <li>• Mission Code: {mission?.missionCode ?? 'None'}</li>
                    <li>• Patient Ref: {mission?.patient?.refCode ?? 'Unlinked'}</li>
                    <li>• Language: {mission?.patient?.preferredLanguage ?? 'Not recorded'}</li>
                    <li>• Handover Notes: {mission?.handover?.handover_notes ?? 'None recorded yet'}</li>
                  </ul>
                </div>

                <div className="rounded-xl border border-[#ffb547]/40 bg-[#2a2114]/50 p-4 text-xs">
                  <h3 className="font-display font-bold text-[#ffd38f]">Unavailable / Missing Clinical Sources</h3>
                  <ul className="mt-2 space-y-1.5 text-[#fde68a]">
                    <li>• Live vitals monitor stream: not connected</li>
                    <li>• Known allergies &amp; medications: not recorded (do not assume negative)</li>
                    <li>• EHR / ABDM patient history: not connected</li>
                    <li>• Automated clinical decision support: intentionally disabled</li>
                  </ul>
                </div>
              </div>
            </section>
          ) : (
            /* 7. SETTINGS & READINESS */
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="lg-crew-panel p-5">
                <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
                  <ShieldCheck className="h-4.5 w-4.5 text-[#7ef2d4]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    Crew Profile, Vehicle &amp; TRUSTNET Shift
                  </h2>
                </div>
                <dl className="mt-4 space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Crew Member</dt>
                    <dd className="font-semibold text-[#eaf7fc]">
                      {workspace.crew.displayName.replace(/\s*\[DEMO\]/gi, '')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Role</dt>
                    <dd className="font-mono text-[#27e8f2]">{workspace.crew.certificationRole}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Assigned Unit</dt>
                    <dd className="font-mono text-[#eaf7fc]">
                      {workspace.vehicle?.vehicleCode ?? 'Unassigned'} (
                      {workspace.vehicle?.registrationReference ?? '—'})
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">TRUSTNET Status</dt>
                    <dd className="font-mono text-[#7ef2d4]">{workspace.trustnet.verification_status}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Operator</dt>
                    <dd className="text-[#eaf7fc]">
                      {workspace.crew.operatorName.replace(/\s*\[DEMO\]/gi, '')}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="lg-crew-panel p-5">
                <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
                  <Settings className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    External Integrations Status
                  </h2>
                </div>
                <ul className="mt-4 space-y-2 text-xs">
                  {[
                    ['Live Vehicle GPS', workspace.integrations.liveGpsConfigured],
                    ['Live Vital Signs Hardware', workspace.integrations.liveVitalsConfigured],
                    ['Live Road Routing & Traffic', workspace.integrations.liveRoutingConfigured],
                    ['Weather Provider', workspace.integrations.weatherProviderConfigured],
                    ['External SMS / Voice / Push', workspace.integrations.externalMessagingConfigured],
                    ['3D Map Engine', workspace.integrations.map3dEnabled],
                  ].map(([label, enabled]) => (
                    <li
                      key={String(label)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2"
                    >
                      <span className="text-[#c6dce8]">{String(label)}</span>
                      <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                        {enabled ? 'CONFIGURED' : 'NOT CONFIGURED'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          {activeSection !== 'home' && !vehicleAccessDenied ? (
            <div className="mt-4">
              <CrewMaintenancePanel ambulanceId={ambulanceId ?? workspace?.vehicle?.vehicleCode ?? null} />
            </div>
          ) : null}
        </main>
      </div>

      {/* Report Vehicle Issue Modal (TRUSTNET NO) */}
      {issueOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Report operational vehicle issue"
        >
          <form onSubmit={(e) => void handleIssueSubmit(e)} className="lg-crew-panel-glow w-full max-w-md space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Report Vehicle / Readiness Issue</h2>
              <button type="button" onClick={() => setIssueOpen(false)} aria-label="Close issue modal" className="cursor-pointer rounded p-1 text-[#96b3c4] hover:bg-white/10">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <label className="block text-xs text-[#a9c2d0]">
              Category
              <select
                value={issueCategory}
                onChange={(e) => setIssueCategory(e.target.value as typeof issueCategory)}
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
              >
                <option value="OXYGEN_READINESS">Oxygen readiness</option>
                <option value="STRETCHER_ISSUE">Stretcher issue</option>
                <option value="EQUIPMENT_ISSUE">Equipment issue</option>
                <option value="VEHICLE_ISSUE">Vehicle issue</option>
                <option value="CREW_AVAILABILITY">Crew availability</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="block text-xs text-[#a9c2d0]">
              Severity
              <select
                value={issueSeverity}
                onChange={(e) => setIssueSeverity(e.target.value as typeof issueSeverity)}
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
              >
                <option value="MINOR">Minor (no auto-suspend)</option>
                <option value="MODERATE">Moderate (supervisor review)</option>
                <option value="CRITICAL_SAFETY">Critical safety (immediate restriction)</option>
              </select>
            </label>
            <label className="block text-xs text-[#a9c2d0]">
              Details (optional)
              <textarea
                value={issueNote}
                onChange={(e) => setIssueNote(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIssueOpen(false)} className="cursor-pointer rounded-lg border border-[#17445b] px-3 py-1.5 text-xs text-[#c6dce8]">
                Cancel
              </button>
              <button type="submit" disabled={actionBusy} className="cursor-pointer rounded-lg bg-[#c81e36] px-3.5 py-1.5 text-xs font-bold text-white">
                Submit Issue
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Escalate Mission Modal */}
      {escalateOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Escalate active mission"
        >
          <form onSubmit={(e) => void handleEscalateSubmit(e)} className="lg-crew-panel-glow w-full max-w-md space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#ff9aa6]">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Escalate Active Mission
              </h2>
              <button type="button" onClick={() => setEscalateOpen(false)} aria-label="Close escalation modal" className="cursor-pointer rounded p-1 text-[#96b3c4] hover:bg-white/10">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-[#a9c2d0]">
              Alerts the dispatcher and receiving hospital via the append-only timeline and in-app notifications.
            </p>
            <label className="block text-xs text-[#a9c2d0]">
              Reason
              <select
                value={escCategory}
                onChange={(e) => setEscCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
              >
                <option value="CONDITION_CHANGE_REPORTED">Patient condition change reported</option>
                <option value="ROUTE_HAZARD">Route hazard / delay</option>
                <option value="EQUIPMENT_ISSUE">Equipment issue</option>
                <option value="OPERATIONAL_DELAY">Operational delay</option>
                <option value="HANDOVER_DELAY">Handover delay</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="block text-xs text-[#a9c2d0]">
              Operational Observation
              <textarea
                value={escNote}
                onChange={(e) => setEscNote(e.target.value)}
                rows={3}
                required
                minLength={3}
                placeholder="Describe objective operational reason for escalation…"
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEscalateOpen(false)} className="cursor-pointer rounded-lg border border-[#17445b] px-3 py-1.5 text-xs text-[#c6dce8]">
                Cancel
              </button>
              <button type="submit" disabled={actionBusy || escNote.trim().length < 3} className="cursor-pointer rounded-lg bg-[#c81e36] px-3.5 py-1.5 text-xs font-bold text-white">
                Send Escalation
              </button>
            </div>
          </form>
        </div>
      ) : null}
      <DashboardAssistantWidget />
    </div>
  );
}
