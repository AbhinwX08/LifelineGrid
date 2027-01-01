import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { DashboardAssistantWidget } from '../components/chatbot/DashboardAssistantWidget';
import { HospitalEquipmentRosterPanel } from '../components/hospital/HospitalEquipmentRosterPanel';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { MissionPatientVitalsStrip } from '../components/vitals/VitalsDisplay';
import { useNavigate, useParams } from 'react-router-dom';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import { HospitalBedLedgerPanel } from '../components/hospital/HospitalBedLedgerPanel';
import { HospitalBottomRow } from '../components/hospital/HospitalBottomRow';
import { HospitalCampusVisual } from '../components/hospital/HospitalCampusVisual';
import { FacilityExterior3DViewer } from '../components/hospital/FacilityExterior3DViewer';
import { HospitalDepartmentDirectory } from '../components/hospital/HospitalDepartmentDirectory';
import { HospitalNotificationDrawer } from '../components/hospital/HospitalNotificationDrawer';
import { HospitalOrbitalDrawers, type OrbitalDrawerType } from '../components/hospital/HospitalOrbitalDrawers';
import { HospitalTrustnetDrawer } from '../components/hospital/HospitalTrustnetDrawer';
import { HospitalTrustnetFloatingBubble } from '../components/hospital/HospitalTrustnetFloatingBubble';
import { isCapacitySnapshotStale } from '../components/hospital/hospitalFormatters';
import { HospitalKpiRow } from '../components/hospital/HospitalKpiRow';
import { HospitalRightColumn } from '../components/hospital/HospitalRightColumn';
import {
  HospitalSidebar,
  type HospitalSectionId,
} from '../components/hospital/HospitalSidebar';
import { HospitalTopBar } from '../components/hospital/HospitalTopBar';
import { HospitalTrustHistoryCard } from '../components/hospital/HospitalTrustHistoryCard';
import { MissionOperationsPanel } from '../components/missions/MissionOperationsPanel';
import { HospitalIncomingReferralsPanel } from '../components/referrals/HospitalIncomingReferralsPanel';
import { TrustnetPassportPanel } from '../components/trustnet/TrustnetPassportPanel';
import { TrustnetStatusBadge } from '../components/trustnet/TrustnetStatusBadge';
import {
  formatCategoryLabel,
  formatTrustnetStatusLabel,
} from '../components/trustnet/trustnetPresentation';
import { formatIstDateTime } from '../utils/datetime';
import { useAuth } from '../context/AuthContext';
import { fetchReadiness } from '../services/health.service';
import {
  fetchHospitalOverviewApi,
  recordDepartmentCapacityApi,
  type HospitalOverviewPayload,
} from '../services/hospital-ops.service';
import {
  fetchHospitalIncomingReferralsApi,
  type ReferralRecord,
} from '../services/referrals.service';
import '../styles/hospital-dashboard.css';

export function HospitalDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { facilityCode: routeFacilityCode } = useParams<{ facilityCode?: string }>();

  const [activeSection, setActiveSection] = useState<HospitalSectionId>('overview');
  const [managementTab, setManagementTab] = useState<'beds' | 'icu' | 'or'>('beds');
  const [orbitalDrawer, setOrbitalDrawer] = useState<OrbitalDrawerType>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelectSection = useCallback((section: HospitalSectionId) => {
    setOrbitalDrawer(null);
    if (section === 'beds' || section === 'icu' || section === 'or') {
      setManagementTab(section);
      setActiveSection('management');
      return;
    }
    setActiveSection(section);
  }, []);

  const [overview, setOverview] = useState<HospitalOverviewPayload | null>(null);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [connStatus, setConnStatus] = useState<'online' | 'degraded' | 'offline'>('degraded');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [directorySelectedId, setDirectorySelectedId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [trustnetOpen, setTrustnetOpen] = useState(false);
  const [openCapabilityId, setOpenCapabilityId] = useState<string | null>(null);

  // Append-only Bed Capacity Form state
  const [capDeptId, setCapDeptId] = useState('');
  const [capTotal, setCapTotal] = useState('20');
  const [capAvail, setCapAvail] = useState('5');
  const [capCrit, setCapCrit] = useState('2');
  const [capStatus, setCapStatus] = useState<'OPEN' | 'CONSTRAINED' | 'DIVERTING' | 'UNKNOWN'>('OPEN');
  const [capMsg, setCapMsg] = useState<string | null>(null);
  const [capErr, setCapErr] = useState<string | null>(null);
  const [savingCap, setSavingCap] = useState(false);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    setLoadError(null);
    try {
      const [healthRes, ovRes] = await Promise.allSettled([
        fetchReadiness(signal),
        fetchHospitalOverviewApi(signal),
      ]);
      if (signal?.aborted) return;

      if (!navigator.onLine) {
        setConnStatus('offline');
      } else if (healthRes.status === 'fulfilled') {
        const db = healthRes.value.database;
        setConnStatus(db.status === 'connected' && db.postgisAvailable ? 'online' : db.status === 'connected' ? 'degraded' : 'offline');
      } else {
        setConnStatus('offline');
      }

      if (ovRes.status === 'fulfilled') {
        setOverview(ovRes.value);
        if (typeof ovRes.value.unreadNotifications === 'number') {
          setUnreadNotifications(ovRes.value.unreadNotifications);
        }
        if (ovRes.value.departments[0]) {
          setCapDeptId((prev) => prev || ovRes.value.departments[0]!.department_id);
        }
        try {
          const refs = await fetchHospitalIncomingReferralsApi(ovRes.value.hospital.id, {}, signal);
          if (!signal?.aborted) setReferrals(refs);
        } catch {
          if (!signal?.aborted) setReferrals([]);
        }
      } else {
        setLoadError('Unable to load authorized hospital overview.');
      }
    } catch (err) {
      if (!signal?.aborted) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load hospital data.');
      }
    }
  }, []);

  const { state: sseState } = useWorkspaceSse(
    () => {
      void loadAll();
    },
    { onResyncRequired: () => void loadAll() }
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    const interval =
      sseState === 'LIVE CONNECTION'
        ? null
        : window.setInterval(() => void loadAll(), 30_000);
    return () => {
      controller.abort();
      if (interval !== null) window.clearInterval(interval);
    };
  }, [loadAll, sseState]);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  async function handleSaveCapacity(e: FormEvent) {
    e.preventDefault();
    setCapMsg(null);
    setCapErr(null);
    setSavingCap(true);
    try {
      await recordDepartmentCapacityApi({
        departmentId: capDeptId,
        totalBeds: Number(capTotal),
        availableBeds: Number(capAvail),
        criticalCareBedsAvailable: Number(capCrit),
        capacityStatus: capStatus,
      });
      setCapMsg('Capacity observation recorded (append-only snapshot, 4h validity).');
      await loadAll();
    } catch (err) {
      setCapErr(err instanceof Error ? err.message : 'Unable to record capacity snapshot.');
    } finally {
      setSavingCap(false);
    }
  }

  const depts = overview?.departments ?? [];
  const bedsWithData = depts.filter((d) => d.total_beds !== null && d.available_beds !== null);
  const totalBeds =
    bedsWithData.length > 0 ? bedsWithData.reduce((s, d) => s + (d.total_beds ?? 0), 0) : null;
  const availableBeds =
    bedsWithData.length > 0 ? bedsWithData.reduce((s, d) => s + (d.available_beds ?? 0), 0) : null;

  const activeIncoming = referrals.filter((r) =>
    ['PENDING', 'SUBMITTED', 'ACCEPTED', 'NEEDS_CLARIFICATION'].includes(r.status)
  );
  const pendingCount = referrals.filter((r) =>
    ['PENDING', 'SUBMITTED', 'NEEDS_CLARIFICATION'].includes(r.status)
  ).length;

  const authorizedFacilityCode = overview?.hospital.facility_code ?? null;
  const facilityMismatch =
    Boolean(routeFacilityCode) &&
    Boolean(authorizedFacilityCode) &&
    routeFacilityCode!.toUpperCase() !== authorizedFacilityCode!.toUpperCase();

  if (facilityMismatch && overview) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#03111d] p-6 text-center text-[#eaf7fc]">
        <div className="max-w-md space-y-3 rounded-2xl border border-rose-400/45 bg-[#061b2c] p-6 shadow-2xl">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-rose-300">
            Facility Isolation Enforced
          </p>
          <h1 className="text-lg font-extrabold text-white">Access Denied for {routeFacilityCode}</h1>
          <p className="text-xs leading-relaxed text-[#a9c2d0]">
            Your authenticated session belongs to{' '}
            <strong className="text-white">
              {overview.hospital.name.replace(/\s*\[DEMO\]/i, '')} ({overview.hospital.facility_code})
            </strong>
            . You cannot view or modify another hospital’s referrals, capacity, or audit records by changing the URL.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/hospital/${encodeURIComponent(overview.hospital.facility_code)}`, { replace: true })}
              className="cursor-pointer rounded-xl bg-gradient-to-r from-[#0e7490] to-[#1d4ed8] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
            >
              Open {overview.hospital.facility_code} Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigate('/hospital/directory')}
              className="cursor-pointer rounded-xl border border-[#1d546e] bg-[#082236] px-4 py-2 text-xs font-semibold text-[#cde3f0] hover:border-[#27e8f2]"
            >
              Hospital Directory
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lg-hosp-shell flex min-h-screen flex-col lg:flex-row">
      <HospitalSidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((v) => !v)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <HospitalTopBar
          hospitalName={overview?.hospital.name ?? 'Hospital Operations'}
          facilityCode={overview?.hospital.facility_code ?? null}
          hospitalLocation={
            overview?.hospital.address_line || overview?.hospital.jurisdiction_code || 'Registered Facility'
          }
          operatingStatus={overview?.hospital.operating_status ?? 'UNKNOWN'}
          lastUpdatedAt={overview?.hospital.last_updated_at ?? null}
          departments={depts}
          departmentCount={depts.length}
          connectionStatus={connStatus}
          pendingCount={pendingCount}
          unreadNotifications={unreadNotifications}
          userName={user?.displayName ?? 'Hospital Staff'}
          onRefresh={() => void loadAll()}
          onOpenNotifications={() => setNotifOpen(true)}
          onOpenSettings={() => handleSelectSection('settings')}
          onOpenDirectory={() => {
            setDirectorySelectedId(null);
            setDirectoryOpen(true);
          }}
          onSignOut={() => void handleSignOut()}
        />

        <main className="min-w-0 flex-1 space-y-3.5 p-3.5 pb-16 lg:p-4 lg:pb-16">
          {loadError ? (
            <div role="alert" className="rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-4 py-2.5 text-xs font-semibold text-[#ff9aa6]">
              {loadError}
            </div>
          ) : null}

          {activeSection === 'overview' ? (
            <>
              <HospitalKpiRow
                emergencyArrivals={activeIncoming.length}
                totalBeds={totalBeds}
                availableBeds={availableBeds}
                departmentCount={depts.length}
                anySnapshotStale={depts.some((d) => isCapacitySnapshotStale(d.expires_at))}
                handoverStats={overview?.handoverStats}
                onNavigate={setActiveSection}
              />

              <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_316px]">
                {!overview || overview.hospital.facility_code === 'HOSP-NORTH-02' ? (
                  <HospitalCampusVisual
                    hospitalName={overview?.hospital.name ?? 'Hospital Facility'}
                    operatingStatus={overview?.hospital.operating_status ?? 'UNKNOWN'}
                    lastUpdatedAt={overview?.hospital.last_updated_at ?? null}
                    departments={depts}
                    onSelectDepartment={(deptId) => {
                      setDirectorySelectedId(deptId);
                      setDirectoryOpen(true);
                    }}
                  />
                ) : (
                  <FacilityExterior3DViewer
                    facilityCode={overview.hospital.facility_code}
                    facilityName={overview.hospital.name}
                    operatingStatus={overview.hospital.operating_status}
                  />
                )}
                <HospitalRightColumn
                  departments={depts}
                  incomingReferrals={activeIncoming}
                  lastUpdatedAt={overview?.capturedAt ?? null}
                  onOpenEd={() => setActiveSection('incoming')}
                  onOpenIncoming={() => setActiveSection('incoming')}
                  onSelectDepartment={(deptId) => {
                    setDirectorySelectedId(deptId);
                    setDirectoryOpen(true);
                  }}
                />
              </div>

              {activeIncoming[0]?.careMissionId ? (
                <MissionPatientVitalsStrip
                  missionId={activeIncoming[0].careMissionId}
                  missionCodeLabel={activeIncoming[0].missionCode ?? null}
                  dark
                />
              ) : null}

              <HospitalBottomRow
                hospitalName={overview?.hospital.name ?? 'Hospital'}
                isSimulatedData={Boolean(overview?.dataProvenance?.isSimulated)}
                departments={depts}
                capabilities={overview?.capabilities ?? []}
                services={overview?.services ?? []}
                recentActivity={overview?.recentActivity ?? []}
                onNavigate={handleSelectSection}
                onSelectDepartment={(deptId) => {
                  setDirectorySelectedId(deptId);
                  setDirectoryOpen(true);
                }}
                onOpenRecentActivity={() => setOrbitalDrawer('recent-activity')}
                onOpenResourceAvailability={() => setOrbitalDrawer('resource-availability')}
              />
            </>
          ) : null}

          <HospitalDepartmentDirectory
            open={directoryOpen}
            hospitalName={overview?.hospital.name ?? 'Hospital Operations'}
            departments={depts}
            staff={overview?.staff ?? []}
            services={overview?.services ?? []}
            capabilities={overview?.capabilities ?? []}
            initialSelectedId={directorySelectedId}
            onClose={() => setDirectoryOpen(false)}
          />

          <HospitalNotificationDrawer
            open={notifOpen}
            onClose={() => setNotifOpen(false)}
            onUnreadChange={setUnreadNotifications}
            onNavigate={setActiveSection}
          />

          <HospitalTrustnetDrawer
            open={trustnetOpen}
            hospitalName={overview?.hospital.name ?? 'Hospital Operations'}
            trustnet={
              overview?.trustnet ?? {
                verification_status: 'UNKNOWN',
                verification_category: 'FACILITY_AVAILABILITY',
                evidence_reference: null,
                verification_timestamp: null,
                expiry_timestamp: null,
                status_reason: 'No TRUSTNET passport recorded.',
              }
            }
            capabilities={overview?.capabilities ?? []}
            onClose={() => setTrustnetOpen(false)}
          />

          <HospitalOrbitalDrawers
            openDrawer={orbitalDrawer}
            departments={depts}
            capabilities={overview?.capabilities ?? []}
            services={overview?.services ?? []}
            recentActivity={overview?.recentActivity ?? []}
            loadError={loadError}
            onClose={() => setOrbitalDrawer(null)}
            onSelectDepartment={(deptId) => {
              setDirectorySelectedId(deptId);
              setDirectoryOpen(true);
            }}
            onOpenFullResources={() => handleSelectSection('resources')}
            onOpenIncoming={() => handleSelectSection('incoming')}
          />

          <HospitalTrustnetFloatingBubble
            verificationStatus={overview?.trustnet.verification_status ?? 'UNKNOWN'}
            expiryTimestamp={overview?.trustnet.expiry_timestamp ?? null}
            capabilities={overview?.capabilities ?? []}
            onClick={() => setTrustnetOpen(true)}
          />

          {activeSection === 'incoming' ? (
            <div className="lg-hosp-subview-light space-y-4">
              <HospitalIncomingReferralsPanel />
            </div>
          ) : null}

          {activeSection === 'admissions' ? (
            <div className="space-y-4">
              <div className="lg-hosp-panel space-y-2 p-5">
                <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                  Patient Admissions &amp; Handovers
                </h2>
                <p className="text-xs text-[#a9c2d0]">
                  Mission-linked bed reservations and admission records are persisted in the synthetic hospital bed ledger below. External hospital HMIS/EMR admission feeds are not connected.
                </p>
              </div>
              <HospitalBedLedgerPanel
                departments={depts}
                acceptedReferrals={referrals
                  .filter(
                    (r) =>
                      Boolean(r.careMissionId) &&
                      (r.status === 'ACCEPTED' || r.status === 'HANDOVER_ACKNOWLEDGED')
                  )
                  .map((r) => ({
                    referralId: r.id,
                    careMissionId: r.careMissionId!,
                    missionCode: r.missionCode ?? r.careMissionId!,
                  }))}
              />
              <div className="lg-hosp-panel space-y-3 p-5">
                <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                  Incoming &amp; Completed Handovers
                </h3>
                <div className="lg-hosp-subview-light">
                  <MissionOperationsPanel workspaceType="HOSPITAL" />
                </div>
              </div>
            </div>
          ) : null}

          {activeSection === 'management' || activeSection === 'beds' || activeSection === 'icu' || activeSection === 'or' ? (
            <div className="space-y-4">
              <div className="lg-hosp-panel flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">Management</h2>
                  <p className="text-[11px] text-[#96b3c4]">
                    Manage beds, ICU, and operating rooms.
                  </p>
                </div>
                <div
                  role="tablist"
                  aria-label="Hospital Management modules"
                  className="inline-flex flex-wrap gap-1 rounded-xl border border-[#17445b] bg-[#061a2b] p-1"
                >
                  {(
                    [
                      { id: 'beds', label: 'Bed Management' },
                      { id: 'icu', label: 'ICU Management' },
                      { id: 'or', label: 'Operating Rooms' },
                    ] as const
                  ).map((tab) => {
                    const active = managementTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setManagementTab(tab.id)}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                          active
                            ? 'bg-[#077d73] text-white'
                            : 'text-[#a9c2d0] hover:bg-[#0d2b40] hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {managementTab === 'beds' ? (
                <div className="space-y-4">
                  <HospitalBedLedgerPanel departments={depts} />
                  <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
                    <div className="lg-hosp-panel p-5">
                      <h3 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                        Bed Management (Latest Reported Snapshots)
                      </h3>
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full text-left text-xs text-[#eaf7fc]">
                          <thead>
                            <tr className="border-b border-[#17445b] font-mono text-[10px] text-[#96b3c4] uppercase">
                              <th className="py-2 pr-3">Department</th>
                              <th className="py-2 pr-3">Total</th>
                              <th className="py-2 pr-3">Available</th>
                              <th className="py-2 pr-3">Critical Care</th>
                              <th className="py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#17445b]/60">
                            {depts.map((d) => (
                              <tr key={d.department_id}>
                                <td className="py-2.5 pr-3 font-semibold">{d.display_name}</td>
                                <td className="py-2.5 pr-3 font-mono">{d.total_beds ?? '—'}</td>
                                <td className="py-2.5 pr-3 font-mono text-[#7ef2d4]">{d.available_beds ?? '—'}</td>
                                <td className="py-2.5 pr-3 font-mono">{d.critical_care_beds_available ?? '—'}</td>
                                <td className="py-2.5 font-mono text-[10px]">{d.capacity_status ?? 'UNKNOWN'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <form onSubmit={handleSaveCapacity} className="lg-hosp-panel space-y-3 p-5">
                      <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                        Record Capacity Observation
                      </h3>
                      {capMsg ? (
                        <p role="status" className="rounded-lg bg-[#00c99a]/18 p-2 text-xs text-[#7ef2d4]">
                          {capMsg}
                        </p>
                      ) : null}
                      {capErr ? (
                        <p role="alert" className="rounded-lg bg-[#ff4d61]/18 p-2 text-xs text-[#ff9aa6]">
                          {capErr}
                        </p>
                      ) : null}
                      <label className="block text-xs text-[#a9c2d0]">
                        Department
                        <select
                          required
                          value={capDeptId}
                          onChange={(e) => setCapDeptId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]"
                        >
                          {depts.map((d) => (
                            <option key={d.department_id} value={d.department_id}>
                              {d.display_name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <label className="block text-xs text-[#a9c2d0]">
                          Total
                          <input type="number" min={0} value={capTotal} onChange={(e) => setCapTotal(e.target.value)} className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1.5 text-xs text-[#eaf7fc]" />
                        </label>
                        <label className="block text-xs text-[#a9c2d0]">
                          Available
                          <input type="number" min={0} value={capAvail} onChange={(e) => setCapAvail(e.target.value)} className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1.5 text-xs text-[#eaf7fc]" />
                        </label>
                        <label className="block text-xs text-[#a9c2d0]">
                          ICU Avail
                          <input type="number" min={0} value={capCrit} onChange={(e) => setCapCrit(e.target.value)} className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1.5 text-xs text-[#eaf7fc]" />
                        </label>
                      </div>
                      <label className="block text-xs text-[#a9c2d0]">
                        Status
                        <select value={capStatus} onChange={(e) => setCapStatus(e.target.value as typeof capStatus)} className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc]">
                          <option value="OPEN">OPEN</option>
                          <option value="CONSTRAINED">CONSTRAINED</option>
                          <option value="DIVERTING">DIVERTING</option>
                          <option value="UNKNOWN">UNKNOWN</option>
                        </select>
                      </label>
                      <button
                        type="submit"
                        disabled={savingCap || depts.length === 0}
                        className="w-full cursor-pointer rounded-full bg-[#00a99d] py-2 text-xs font-bold text-white hover:bg-[#077d73] disabled:opacity-50"
                      >
                        {savingCap ? 'Saving…' : 'Record Snapshot'}
                      </button>
                    </form>
                  </div>
                </div>
              ) : null}

              {managementTab === 'icu' ? (
                <div className="lg-hosp-panel p-6">
                  <h3 className="font-display text-lg font-extrabold text-[#eaf7fc]">ICU Management</h3>
                  <p className="mt-1 text-xs text-[#a9c2d0]">
                    Live ICU feed not connected. Showing latest reported snapshot.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {depts.map((d) => (
                      <div key={d.department_id} className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                        <p className="text-sm font-bold text-[#eaf7fc]">{d.display_name}</p>
                        <p className="mt-1 font-mono text-xs text-[#7ef2d4]">
                          Critical care beds avail: {d.critical_care_beds_available ?? '—'}
                        </p>
                        <p className="mt-1 text-[11px] text-[#96b3c4]">
                          Verification: {formatTrustnetStatusLabel(d.verification_state)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {managementTab === 'or' ? (
                <div className="lg-hosp-panel p-6">
                  <h3 className="font-display text-lg font-extrabold text-[#eaf7fc]">Operating Rooms</h3>
                  <p className="mt-2 rounded-xl border border-dashed border-[#17445b] p-6 text-center text-xs text-[#a9c2d0]">
                    Operating room schedule not connected.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeSection === 'departments' ? (
            <div className="lg-hosp-panel p-6">
              <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                Configured Departments ({depts.length})
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {depts.map((d) => (
                  <div key={d.department_id} className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                    <p className="font-mono text-[10px] text-[#27e8f2]">{d.department_code}</p>
                    <p className="mt-0.5 text-sm font-bold text-[#eaf7fc]">{d.display_name}</p>
                    <p className="mt-1 text-[11px] text-[#96b3c4]">
                      Status: {d.capacity_status ?? 'UNKNOWN'} · Beds: {d.available_beds ?? '—'} / {d.total_beds ?? '—'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeSection === 'resources' ? (
            <div className="space-y-4">
              <div className="lg-hosp-panel p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                    Capabilities &amp; Resources ({overview?.capabilities.length ?? 0})
                  </h2>
                  <p className="text-[11px] text-[#96b3c4]">
                    Select a row to view full record details.
                  </p>
                </div>
                <div className="mt-4 overflow-x-auto rounded-xl border border-[#17445b] bg-[#061a2b]">
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#17445b] bg-[#082034] text-[10px] uppercase tracking-wide text-[#89a8ba]">
                        <th className="px-4 py-2.5 font-mono font-bold">Capability</th>
                        <th className="px-4 py-2.5 font-mono font-bold">Category</th>
                        <th className="px-4 py-2.5 font-mono font-bold">Status</th>
                        <th className="px-4 py-2.5 text-right font-mono font-bold">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#17445b]/60">
                      {(overview?.capabilities ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#96b3c4]">
                            No capabilities recorded for this hospital.
                          </td>
                        </tr>
                      ) : (
                        (overview?.capabilities ?? []).map((c) => {
                          const isOpen = openCapabilityId === c.id;
                          return (
                            <Fragment key={c.id}>
                              <tr
                                onClick={() => setOpenCapabilityId((prev) => (prev === c.id ? null : c.id))}
                                className="cursor-pointer transition-colors hover:bg-[#082236]"
                              >
                                <td className="px-4 py-3 font-semibold text-[#eaf7fc]">
                                  {c.capability_name}
                                </td>
                                <td className="px-4 py-3 text-[#27e8f2] whitespace-nowrap">
                                  {formatCategoryLabel(c.capability_category)}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <TrustnetStatusBadge
                                    status={c.verification_state}
                                    tone="dark"
                                    sourceChannel={overview?.trustnet.source_channel}
                                    isSimulated={Boolean(overview?.dataProvenance?.isSimulated)}
                                  />
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenCapabilityId((prev) => (prev === c.id ? null : c.id));
                                    }}
                                    aria-expanded={isOpen}
                                    aria-controls={`cap-detail-${c.id}`}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1e5c78] bg-[#0a2a3b] px-2.5 py-1 text-[10.5px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/70"
                                  >
                                    <span>{isOpen ? 'Hide' : 'View'}</span>
                                    {isOpen ? (
                                      <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                    ) : (
                                      <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                    )}
                                  </button>
                                </td>
                              </tr>
                              {isOpen ? (
                                <tr id={`cap-detail-${c.id}`} className="bg-[#051827]">
                                  <td colSpan={4} className="px-4 py-3">
                                    <dl className="grid gap-2 text-[11px] sm:grid-cols-4">
                                      <div>
                                        <dt className="text-[#7fa0b3]">Capability Code</dt>
                                        <dd className="mt-0.5 font-mono text-[#eaf7fc]">{c.capability_code}</dd>
                                      </div>
                                      <div>
                                        <dt className="text-[#7fa0b3]">Original Category</dt>
                                        <dd className="mt-0.5 font-mono text-[#eaf7fc]">{c.capability_category}</dd>
                                      </div>
                                      <div>
                                        <dt className="text-[#7fa0b3]">Original Status</dt>
                                        <dd className="mt-0.5 font-mono text-[#eaf7fc]">{c.verification_state}</dd>
                                      </div>
                                      <div>
                                        <dt className="text-[#7fa0b3]">Last Verified (IST)</dt>
                                        <dd className="mt-0.5 font-mono text-[#eaf7fc]">
                                          {c.last_verified_at ? formatIstDateTime(c.last_verified_at) : '—'}
                                        </dd>
                                      </div>
                                    </dl>
                                  </td>
                                </tr>
                              ) : null}
                            </Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="lg-hosp-subview-light">
                <TrustnetPassportPanel
                  entityFilter="HOSPITAL"
                  title="Hospital Verification"
                  subtitle="Verification status for this hospital."
                />
              </div>
              {overview?.hospital.id ? (
                <HospitalTrustHistoryCard
                  hospitalId={overview.hospital.id}
                  passportStatus={overview.trustnet.verification_status}
                  sourceChannel={overview.trustnet.source_channel}
                  isSimulated={Boolean(overview.dataProvenance?.isSimulated)}
                />
              ) : null}
            </div>
          ) : null}

          {activeSection === 'reports' ? (
            <div className="space-y-4">
            <div className="lg-hosp-panel space-y-4 p-6">
              <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                Reports &amp; Analytics
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Pending</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#ffb547]">{overview?.referralsSummary.pending ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Review</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#35bceb]">{overview?.referralsSummary.needsClarification ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Accepted</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#00c99a]">{overview?.referralsSummary.accepted ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Declined</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#ff7888]">{overview?.referralsSummary.declined ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Handovers</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#eaf7fc]">{overview?.referralsSummary.handoverAcknowledged ?? 0}</p>
                </div>
              </div>
              <p className="text-[11px] text-[#96b3c4]">
                Based on saved referral records for this hospital.
              </p>
            </div>
            {overview?.hospital.id ? (
              <HospitalTrustHistoryCard
                hospitalId={overview.hospital.id}
                passportStatus={overview.trustnet.verification_status}
                sourceChannel={overview.trustnet.source_channel}
                isSimulated={Boolean(overview.dataProvenance?.isSimulated)}
              />
            ) : null}
            </div>
          ) : null}

          {activeSection === 'settings' ? (
            <div className="lg-hosp-panel max-w-2xl space-y-3 p-6">
              <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">Hospital Settings</h2>
              <dl className="space-y-2 rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Facility</dt>
                  <dd className="font-semibold text-[#eaf7fc]">{overview?.hospital.name ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Facility Code</dt>
                  <dd className="font-mono text-[#27e8f2]">{overview?.hospital.facility_code ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Jurisdiction</dt>
                  <dd className="font-mono text-[#eaf7fc]">{overview?.hospital.jurisdiction_code ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Verification Status</dt>
                  <dd className="text-[#7ef2d4]" title={`Status code: ${overview?.trustnet.verification_status ?? 'UNKNOWN'}`}>
                    {formatTrustnetStatusLabel(overview?.trustnet.verification_status)}
                  </dd>
                </div>
              </dl>
              <p className="text-[11px] text-[#96b3c4]">
                Role and organization settings are managed by Admin.
              </p>
            </div>
          ) : null}

          <div className="mt-4">
            <HospitalEquipmentRosterPanel />
          </div>
        </main>
      </div>
      <DashboardAssistantWidget />
    </div>
  );
}
