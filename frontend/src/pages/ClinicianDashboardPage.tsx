import { useCallback, useEffect, useState } from 'react';
import { formatIstDateTimeSeconds } from '../utils/datetime';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Pill,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMissionSse } from '../hooks/useMissionSse';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import { fetchReadiness } from '../services/health.service';
import {
  fetchMissionVitalsLatestApi,
  isDispatcherVitalsPayload,
  type PatientVitalsLatestPayload,
} from '../services/vitals.service';
import {
  addClinicianNoteApi,
  fetchClinicianOverviewApi,
  requestClinicianClarificationApi,
  type ClinicianOverviewPayload,
} from '../services/clinician.service';
import { ClinicianSidebar, type ClinicianSectionId } from '../components/clinician/ClinicianSidebar';
import { ClinicianTopBar } from '../components/clinician/ClinicianTopBar';
import { ClinicianPatientOverviewCard } from '../components/clinician/ClinicianPatientOverviewCard';
import { ClinicianPatientDetailsDrawer } from '../components/clinician/ClinicianPatientDetailsDrawer';
import { ClinicianMissionStatusBubble } from '../components/clinician/ClinicianMissionStatusBubble';
import { ClinicianBodySystemVisual } from '../components/clinician/ClinicianBodySystemVisual';
import { ClinicianVitalsAndAiColumn } from '../components/clinician/ClinicianVitalsAndAiColumn';
import {
  ClinicianBottomRow,
  ClinicianMiddleRow,
} from '../components/clinician/ClinicianLowerPanels';
import { ClinicianHandoverPanel } from '../components/clinician/ClinicianHandoverPanel';
import { ClinicianReviewPanel } from '../components/clinician/ClinicianReviewPanel';
import { ClinicianReferralPacketFolder } from '../components/clinician/ClinicianReferralPacketFolder';
import '../styles/clinician-dashboard.css';

export function ClinicianDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeSection, setActiveSection] = useState<ClinicianSectionId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('all');
  const [selectedReferralId, setSelectedReferralId] = useState<string | null>(null);
  const [patientDetailsOpen, setPatientDetailsOpen] = useState(false);

  // Independent View More / View Less states for data-heavy sections
  const SECTION_PREVIEW_LIMIT = 5;
  const [patientsExpanded, setPatientsExpanded] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [expandedQueues, setExpandedQueues] = useState<Record<string, boolean>>({});
  const toggleQueueExpanded = (queueKey: string) =>
    setExpandedQueues((prev) => ({ ...prev, [queueKey]: !prev[queueKey] }));

  // Single shared vitals state for both 3D Anatomy & Live Vitals (zero duplicate fetching)
  const [vitals, setVitals] = useState<PatientVitalsLatestPayload | null>(null);
  const [vitalsLoading, setVitalsLoading] = useState(false);
  const [vitalsError, setVitalsError] = useState<string | null>(null);

  const [overview, setOverview] = useState<ClinicianOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'online' | 'degraded' | 'offline'>('online');

  const [modalMode, setModalMode] = useState<'note' | 'clarification' | null>(null);
  const [modalText, setModalText] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    try {
      const [ov, ready] = await Promise.all([
        fetchClinicianOverviewApi(signal),
        fetchReadiness(signal).catch(() => null),
      ]);
      if (signal?.aborted) return;
      setOverview(ov);
      setError(null);
      setSelectedReferralId((prev) =>
        prev && ov.packets.some((p) => p.id === prev) ? prev : ov.packets[0]?.id ?? null
      );
      if (!ready) {
        setConnectionStatus('degraded');
      } else {
        setConnectionStatus(ready.database.status === 'connected' ? 'online' : 'degraded');
      }
    } catch (err) {
      if (signal?.aborted) return;
      setConnectionStatus('offline');
      setError(err instanceof Error ? err.message : 'Unable to load clinician workspace.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  const activeMissionId =
    overview?.packets.find((p) => p.id === selectedReferralId)?.care_mission_id ??
    overview?.packets[0]?.care_mission_id ??
    null;

  useMissionSse(activeMissionId, () => {
    void loadData();
  });

  const loadVitals = useCallback(
    async (signal?: AbortSignal) => {
      if (!activeMissionId) {
        setVitals(null);
        setVitalsError(null);
        return;
      }
      setVitalsLoading(true);
      setVitalsError(null);
      try {
        const res = await fetchMissionVitalsLatestApi(activeMissionId, signal);
        if (signal?.aborted) return;
        setVitals(isDispatcherVitalsPayload(res) ? null : res);
      } catch (err) {
        if (!signal?.aborted) {
          setVitalsError(err instanceof Error ? err.message : 'Unable to load vitals.');
        }
      } finally {
        if (!signal?.aborted) setVitalsLoading(false);
      }
    },
    [activeMissionId]
  );

  // Clear old patient vitals immediately and cancel late requests on patient switch
  useEffect(() => {
    setVitals(null);
    setVitalsError(null);
    if (!activeMissionId) return;
    const controller = new AbortController();
    void loadVitals(controller.signal);
    return () => controller.abort();
  }, [activeMissionId, loadVitals]);

  useWorkspaceSse(
    (ev) => {
      if (ev.eventType === 'patient.vitals.updated' && activeMissionId) {
        void loadVitals();
      }
    },
    { onResyncRequired: () => { if (activeMissionId) void loadVitals(); } }
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    const interval = window.setInterval(() => {
      void loadData();
    }, 30_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadData]);

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  async function handleQuickModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReferralId || !modalMode) return;
    setModalBusy(true);
    setModalError(null);
    try {
      if (modalMode === 'note') {
        await addClinicianNoteApi(selectedReferralId, modalText.trim());
        setToast('Care-team note appended to mission record.');
      } else {
        await requestClinicianClarificationApi(selectedReferralId, modalText.trim());
        setToast('Clarification request recorded.');
      }
      setModalText('');
      setModalMode(null);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setModalBusy(false);
    }
  }

  const packets = overview?.packets ?? [];
  const selectedPacket =
    packets.find((p) => p.id === selectedReferralId) ?? packets[0] ?? null;

  const taskBadgeCount =
    (overview?.counts.pendingReviews ?? 0) + (overview?.counts.openClarifications ?? 0);

  const openPacketInReview = (referralId?: string) => {
    if (referralId) setSelectedReferralId(referralId);
    setActiveSection('handovers');
  };

  return (
    <div className="lg-clin-shell flex min-h-screen flex-col lg:flex-row">
      <ClinicianSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        patientCount={overview?.counts.patients ?? 0}
        taskCount={taskBadgeCount}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((p) => !p)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <ClinicianTopBar
          connectionStatus={connectionStatus}
          departments={overview?.departments ?? []}
          selectedDepartmentId={selectedDepartmentId}
          onSelectDepartment={setSelectedDepartmentId}
          clinicianName={overview?.clinician.display_name ?? user?.displayName ?? 'Clinician'}
          specialty={overview?.clinician.specialty_area ?? 'Emergency Medicine'}
          pendingTasksCount={taskBadgeCount}
          notificationPackets={packets}
          onOpenPacket={(refId) => openPacketInReview(refId)}
          hasMultipleWorkspaces={(user?.memberships.length ?? 0) > 1}
          onOpenTasks={() => setActiveSection('tasks')}
          onOpenSettings={() => setActiveSection('settings')}
          onRefresh={() => void loadData()}
          onSignOut={() => void handleSignOut()}
        />

        <main className="min-w-0 flex-1 space-y-4 p-4 pb-16 lg:p-5 lg:pb-16">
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

          {loading ? (
            <div className="lg-clin-panel p-10 text-center text-sm text-[#96b3c4]">
              Loading Clinical Intelligence Workspace…
            </div>
          ) : activeSection === 'overview' ? (
            /* 1. CLINICAL OVERVIEW — matches Chatgpt Clinic.webp composition */
            <div className="space-y-4">
              <div className="grid min-w-0 items-stretch gap-4 xl:grid-cols-[310px_minmax(0,1fr)_350px]">
                {/* Left column: Patient Identity + Destination + Clinical Actions Orbital (eliminates empty gap) */}
                <div className="flex min-w-0 flex-col gap-3">
                  <ClinicianPatientOverviewCard
                    packets={packets}
                    selectedPacket={selectedPacket}
                    onSelectPacket={setSelectedReferralId}
                    onOpenPatientDetails={() => setPatientDetailsOpen(true)}
                  />
                  <ClinicianMiddleRow
                    selectedPacket={selectedPacket}
                    documentCount={overview?.documents.length ?? 0}
                    pendingTaskCount={taskBadgeCount}
                    onNavigate={setActiveSection}
                    onOpenNoteModal={() => {
                      setModalError(null);
                      setModalMode('note');
                    }}
                    onOpenClarificationModal={() => {
                      setModalError(null);
                      setModalMode('clarification');
                    }}
                    onOpenReview={() => openPacketInReview()}
                  />
                </div>

                {/* Center column: Heroic Interactive 3D Anatomy */}
                <ClinicianBodySystemVisual />

                {/* Right column: Primary Live Vitals + Compact VITALIS CHECK */}
                <div className="flex min-w-0 flex-col gap-3">
                  <ClinicianVitalsAndAiColumn
                    selectedPacket={selectedPacket}
                    vitals={vitals}
                    vitalsLoading={vitalsLoading}
                    vitalsError={vitalsError}
                    onRefreshVitals={() => void loadVitals()}
                    onOpenPacketReview={() => openPacketInReview()}
                  />
                </div>
              </div>

              <ClinicianPatientDetailsDrawer
                open={patientDetailsOpen}
                packet={selectedPacket}
                timeline={overview?.timeline ?? []}
                onClose={() => setPatientDetailsOpen(false)}
                onOpenPacketReview={() => openPacketInReview()}
              />

              <ClinicianBottomRow
                departments={overview?.departments ?? []}
                onNavigate={setActiveSection}
              />

              <ClinicianMissionStatusBubble
                packet={selectedPacket}
                timeline={overview?.timeline ?? []}
                onOpenPacketReview={() => openPacketInReview()}
              />
            </div>
          ) : activeSection === 'patients' ? (
            /* 2. MY PATIENTS */
            <section className="lg-clin-panel p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    My Authorized Patients &amp; Missions ({overview?.missions.length ?? 0})
                  </h2>
                </div>
                {(overview?.missions.length ?? 0) > SECTION_PREVIEW_LIMIT ? (
                  <button
                    type="button"
                    onClick={() => setPatientsExpanded((prev) => !prev)}
                    aria-expanded={patientsExpanded}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#27e8f2]/35 bg-[#092337] px-3 py-1 font-mono text-[10px] font-bold text-[#7ef2d4] transition-colors hover:border-[#27e8f2]/70 hover:bg-[#0d334c]"
                  >
                    <span>{patientsExpanded ? 'View Less' : 'View More'}</span>
                    {patientsExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                ) : null}
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#17445b] font-mono text-[10px] uppercase text-[#96b3c4]">
                      <th className="py-2 pr-4">Mission</th>
                      <th className="py-2 pr-4">Patient</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Severity</th>
                      <th className="py-2 pr-4">State</th>
                      <th className="py-2">Zone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#17445b]/60">
                    {(patientsExpanded
                      ? overview?.missions ?? []
                      : (overview?.missions ?? []).slice(0, SECTION_PREVIEW_LIMIT)
                    ).map((m) => (
                      <tr key={m.id} className="hover:bg-[#0d2b40]/50">
                        <td className="py-2.5 pr-4 font-mono font-bold text-[#27e8f2]">{m.mission_code}</td>
                        <td className="py-2.5 pr-4 text-[#eaf7fc]">
                          {m.patient_display_name
                            ? m.patient_display_name.replace(/\s*\[DEMO\]/gi, '')
                            : 'Unlinked'}
                          <span className="block font-mono text-[10px] text-[#96b3c4]">
                            {m.patient_ref_code ?? '—'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[#c6dce8]">{m.incident_category_name ?? '—'}</td>
                        <td className="py-2.5 pr-4 font-mono text-[#ffd38f]">{m.reported_severity ?? 'UNSPECIFIED'}</td>
                        <td className="py-2.5 pr-4 font-mono text-[#7ef2d4]">{m.current_state}</td>
                        <td className="py-2.5 text-[#a9c2d0]">{m.zone_name ? m.zone_name.replace(/\s*\[DEMO\]/gi, '') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!patientsExpanded && (overview?.missions.length ?? 0) > SECTION_PREVIEW_LIMIT ? (
                <p className="mt-3 text-center font-mono text-[10px] text-[#96b3c4]">
                  Showing {SECTION_PREVIEW_LIMIT} of {overview?.missions.length ?? 0} authorized patients &amp; missions
                </p>
              ) : null}
            </section>
          ) : activeSection === 'emergency' ? (
            /* 3. EMERGENCY CASES */
            <ClinicianReviewPanel
              key="emergency"
              packets={packets}
              selectedReferralId={selectedReferralId}
              onSelectReferralId={setSelectedReferralId}
              canReview={overview?.permissionSummary.canReview ?? false}
              onUpdated={() => void loadData()}
              filterMode="emergency"
              queueExpanded={Boolean(expandedQueues['emergency'])}
              onToggleQueueExpanded={() => toggleQueueExpanded('emergency')}
            />
          ) : activeSection === 'records' ? (
            /* 4. PATIENT RECORDS — Primary Frosted Clinical Referral Packet Folder + Review */
            <div className="space-y-4">
              <ClinicianReferralPacketFolder
                packets={packets}
                selectedReferralId={selectedReferralId}
                onSelectReferralId={setSelectedReferralId}
                onOpenFullReview={(refId) => openPacketInReview(refId)}
              />
              <ClinicianReviewPanel
                key="records"
                packets={packets}
                selectedReferralId={selectedReferralId}
                onSelectReferralId={setSelectedReferralId}
                canReview={overview?.permissionSummary.canReview ?? false}
                onUpdated={() => void loadData()}
                filterMode="all"
                queueExpanded={Boolean(expandedQueues['records'])}
                onToggleQueueExpanded={() => toggleQueueExpanded('records')}
              />
            </div>
          ) : activeSection === 'history' ? (
            /* 5. MEDICAL HISTORY / MISSION TIMELINE */
            <section className="lg-clin-panel p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
                <div className="flex items-center gap-2">
                  <History className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    Authorized Mission &amp; Care-Team History ({overview?.timeline.length ?? 0})
                  </h2>
                </div>
                {(overview?.timeline.length ?? 0) > SECTION_PREVIEW_LIMIT ? (
                  <button
                    type="button"
                    onClick={() => setHistoryExpanded((prev) => !prev)}
                    aria-expanded={historyExpanded}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#27e8f2]/35 bg-[#092337] px-3 py-1 font-mono text-[10px] font-bold text-[#7ef2d4] transition-colors hover:border-[#27e8f2]/70 hover:bg-[#0d334c]"
                  >
                    <span>{historyExpanded ? 'View Less' : 'View More'}</span>
                    {historyExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                ) : null}
              </div>
              <ol className="mt-4 space-y-3 border-l border-[#1e5c78] pl-4">
                {(historyExpanded
                  ? overview?.timeline ?? []
                  : (overview?.timeline ?? []).slice(0, SECTION_PREVIEW_LIMIT)
                ).map((ev) => (
                  <li key={ev.id} className="relative rounded-xl border border-[#17445b]/70 bg-[#061c2c]/90 p-3">
                    <span
                      aria-hidden="true"
                      className="absolute top-4 -left-[21.5px] h-2.5 w-2.5 rounded-full bg-[#27e8f2]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#eaf7fc]">
                        {ev.mission_code} · {ev.event_type.replaceAll('_', ' ')}
                      </span>
                      <span className="font-mono text-[11px] text-[#96b3c4]">
                        {formatIstDateTimeSeconds(ev.event_occurred_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#c6dce8]">
                      {ev.reason ?? 'State transition recorded.'}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-[#96b3c4]">
                      Actor: {ev.actor_role ?? 'SYSTEM'} · Visibility: {ev.visibility_scope}
                    </p>
                  </li>
                ))}
              </ol>
              {!historyExpanded && (overview?.timeline.length ?? 0) > SECTION_PREVIEW_LIMIT ? (
                <p className="mt-3 text-center font-mono text-[10px] text-[#96b3c4]">
                  Showing {SECTION_PREVIEW_LIMIT} of {overview?.timeline.length ?? 0} historical events
                </p>
              ) : null}
            </section>
          ) : activeSection === 'reports' ? (
            /* 7. DIAGNOSTIC REPORTS */
            <section className="lg-clin-panel p-6">
              <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
                <FileText className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                  Diagnostic Reports &amp; Referral Documents ({overview?.documents.length ?? 0})
                </h2>
              </div>
              {(overview?.documents.length ?? 0) === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-[#17445b] bg-[#061c2c] p-5 text-xs text-[#c6dce8]">
                  <p className="font-bold text-[#eaf7fc]">No external diagnostic PDFs or imaging studies attached</p>
                  <p className="mt-1 text-[#96b3c4]">
                    PACS/LIS diagnostic feeds are not configured in this deployment. Authorized clinicians can review
                    versioned referral packets directly in Handover Records.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveSection('handovers')}
                    className="mt-3 cursor-pointer rounded-lg bg-[#077d73] px-3 py-2 text-xs font-bold text-white"
                  >
                    Open Referral Packet Review
                  </button>
                </div>
              ) : (
                <ul className="mt-4 space-y-2">
                  {(overview?.documents ?? []).map((d) => (
                    <li key={d.id} className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3 text-xs">
                      <p className="font-bold text-[#eaf7fc]">{d.document_kind.replaceAll('_', ' ')}</p>
                      <p className="font-mono text-[10px] text-[#96b3c4]">
                        {d.mission_code} · {d.visibility_scope} · {d.storage_key}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : activeSection === 'medications' ? (
            /* 8. MEDICATION RECORDS — honest EHR boundary */
            <section className="lg-clin-panel p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
                <div className="flex items-center gap-2">
                  <Pill className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">Medication Records</h2>
                </div>
                <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-3 py-0.5 font-mono text-[10px] font-bold text-[#a9c2d0]">
                  EHR / ABDM NOT CONNECTED
                </span>
              </div>
              <p className="mt-4 max-w-2xl text-xs leading-relaxed text-[#c6dce8]">
                No medication history, allergy list, or prescription ledger is stored in the minimal emergency
                coordination database, and no external EHR/ABDM connector is active. Do not infer allergy absence
                from an empty list—confirm directly with the patient or receiving care team.
              </p>
            </section>
          ) : activeSection === 'handovers' ? (
            /* 9. HANDOVER RECORDS — full interactive ClinicianReviewPanel (AUDIT-ERR-01) + structured handover summary */
            <>
              <ClinicianReviewPanel
                key="handovers"
                packets={packets}
                selectedReferralId={selectedReferralId}
                onSelectReferralId={setSelectedReferralId}
                canReview={overview?.permissionSummary.canReview ?? false}
                onUpdated={() => void loadData()}
                filterMode="all"
                queueExpanded={Boolean(expandedQueues['handovers'])}
                onToggleQueueExpanded={() => toggleQueueExpanded('handovers')}
              />
              <ClinicianHandoverPanel
                referralId={selectedReferralId}
                onRecorded={() => void loadData()}
              />
            </>
          ) : activeSection === 'tasks' ? (
            /* 10. CLINICAL TASKS — pending packet reviews & open clarifications */
            <ClinicianReviewPanel
              key="tasks"
              packets={packets}
              selectedReferralId={selectedReferralId}
              onSelectReferralId={setSelectedReferralId}
              canReview={overview?.permissionSummary.canReview ?? false}
              onUpdated={() => void loadData()}
              filterMode="pending"
              queueExpanded={Boolean(expandedQueues['tasks'])}
              onToggleQueueExpanded={() => toggleQueueExpanded('tasks')}
            />
          ) : (
            /* 11. SETTINGS & CREDENTIALS */
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="lg-clin-panel p-5">
                <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
                  <ShieldCheck className="h-4.5 w-4.5 text-[#7ef2d4]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    Clinician Credentials &amp; Scopes
                  </h2>
                </div>
                <dl className="mt-4 space-y-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Display Name</dt>
                    <dd className="font-semibold text-[#eaf7fc]">
                      {overview?.clinician.display_name.replace(/\s*\[DEMO\]/gi, '')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Specialty</dt>
                    <dd className="text-[#eaf7fc]">{overview?.clinician.specialty_area}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">License Ref</dt>
                    <dd className="font-mono text-[#27e8f2]">{overview?.clinician.license_reference ?? '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Organization</dt>
                    <dd className="text-[#eaf7fc]">
                      {overview?.clinician.organization_name.replace(/\s*\[DEMO\]/gi, '')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#96b3c4]">Permission Scheme</dt>
                    <dd className="font-mono text-[#c4b5fd]">
                      {overview?.permissionSummary.matchedPermissionScheme}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 border-t border-[#17445b]/80 pt-3">
                  <h3 className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">
                    Active Clinical Authorizations
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(overview?.authorizations ?? []).map((a) => (
                      <span
                        key={a.id}
                        className="rounded-full border border-[#00c99a]/45 bg-[#00c99a]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#7ef2d4]"
                      >
                        {a.scope_code}
                      </span>
                    ))}
                  </div>
                </div>
              </section>

              <section className="lg-clin-panel p-5">
                <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
                  <Settings className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                    External Integrations Status
                  </h2>
                </div>
                <ul className="mt-4 space-y-2.5 text-xs">
                  {[
                    ['Live Vitals Telemetry', overview?.integrations.vitalsTelemetryConfigured],
                    ['Diagnostic Imaging / LIS', overview?.integrations.diagnosticImagingConfigured],
                    ['VITALIS AI Provider', overview?.integrations.aiAssistantConfigured],
                    ['Live Road Routing', overview?.integrations.liveRoutingConfigured],
                    ['External SMS / Email / Push', overview?.integrations.externalMessagingConfigured],
                  ].map(([name, active]) => (
                    <li
                      key={String(name)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2"
                    >
                      <span className="text-[#c6dce8]">{String(name)}</span>
                      <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                        {active ? 'CONFIGURED' : 'NOT CONFIGURED'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Quick Action Modal (Note or Clarification) */}
      {modalMode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={modalMode === 'note' ? 'Add Care-Team Note' : 'Request Clarification'}
        >
          <form
            onSubmit={(e) => void handleQuickModalSubmit(e)}
            className="lg-clin-panel-glow w-full max-w-md space-y-3 p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
                {modalMode === 'note' ? 'Add Care-Team Note' : 'Request Clarification'}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
                className="cursor-pointer rounded-lg p-1 text-[#96b3c4] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-[#96b3c4]">
              Target packet:{' '}
              <span className="font-mono text-[#27e8f2]">
                {selectedPacket ? `${selectedPacket.mission_code} (v${selectedPacket.current_packet_version})` : 'None selected'}
              </span>
            </p>
            {modalError ? (
              <p className="rounded-lg border border-[#ff4d61]/45 bg-[#ff4d61]/15 p-2 text-xs text-[#fecdd3]">
                {modalError}
              </p>
            ) : null}
            <textarea
              value={modalText}
              onChange={(e) => setModalText(e.target.value)}
              rows={4}
              required
              minLength={modalMode === 'note' ? 3 : 5}
              placeholder={
                modalMode === 'note'
                  ? 'Write coordination note visible to care team…'
                  : 'Specify the missing information needed before handover…'
              }
              className="w-full rounded-xl border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc] placeholder-[#7f9fb1] outline-none focus:border-[#27e8f2]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="cursor-pointer rounded-lg border border-[#17445b] px-3 py-1.5 text-xs font-semibold text-[#c6dce8] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalBusy || !selectedReferralId}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                {modalBusy ? 'Saving…' : modalMode === 'note' ? 'Save Note' : 'Send Request'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
