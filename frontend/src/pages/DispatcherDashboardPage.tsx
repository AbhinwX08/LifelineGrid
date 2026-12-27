import { useCallback, useEffect, useState } from 'react';
import { MissionPatientVitalsStrip } from '../components/vitals/VitalsDisplay';
import { useNavigate } from 'react-router-dom';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import { RecommendationPanel } from '../components/allocation/RecommendationPanel';
import { TricityCommandCentre } from '../components/command-centre/TricityCommandCentre';
import { DispatcherActiveIncidentsPanel } from '../components/dispatcher/DispatcherActiveIncidentsPanel';
import { DispatcherBottomRow } from '../components/dispatcher/DispatcherBottomRow';
import { DispatcherDarkMapPanel } from '../components/dispatcher/DispatcherDarkMapPanel';
import { DispatcherHospitalCapacityCard } from '../components/dispatcher/DispatcherHospitalCapacityCard';
import { DispatcherKpiRow } from '../components/dispatcher/DispatcherKpiRow';
import { DispatcherRecommendationCard } from '../components/dispatcher/DispatcherRecommendationCard';
import {
  DispatcherSidebar,
  type DispatcherSectionId,
} from '../components/dispatcher/DispatcherSidebar';
import {
  DispatcherTopBar,
  type DispatchSystemStatus,
} from '../components/dispatcher/DispatcherTopBar';
import { DispatcherFamilyRequestsPanel } from '../components/family/DispatcherFamilyRequestsPanel';
import { OperationalTrends } from '../components/analytics/OperationalTrends';
import { MissionOperationsPanel } from '../components/missions/MissionOperationsPanel';
import { MissionViabilityPanel } from '../components/missions/MissionViabilityPanel';
import { RouteIntelligencePanel } from '../components/routing/RouteIntelligencePanel';
import { DispatcherReferralPanel } from '../components/referrals/DispatcherReferralPanel';
import { TrustnetPassportPanel } from '../components/trustnet/TrustnetPassportPanel';
import { useAuth } from '../context/AuthContext';
import {
  fetchCommandCentreMapApi,
  fetchCommandCentreOverviewApi,
  type CommandCentreMapData,
  type CommandCentreOverview,
  type MapMission,
} from '../services/command-centre.service';
import { fetchReadiness } from '../services/health.service';
import {
  fetchTrustnetResourcesApi,
  type TrustnetResourceItem,
} from '../services/trustnet.service';
import '../styles/dispatcher-dashboard.css';

export function DispatcherDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeSection, setActiveSection] = useState<DispatcherSectionId>('command');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [overview, setOverview] = useState<CommandCentreOverview | null>(null);
  const [mapData, setMapData] = useState<CommandCentreMapData | null>(null);
  const [trustnetResources, setTrustnetResources] = useState<TrustnetResourceItem[]>([]);
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [systemStatus, setSystemStatus] = useState<DispatchSystemStatus>('degraded');
  const [systemDetail, setSystemDetail] = useState('Checking API…');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    setLoadError(null);
    try {
      const [healthRes, ovRes, mapRes, tnRes] = await Promise.allSettled([
        fetchReadiness(signal),
        fetchCommandCentreOverviewApi(signal),
        fetchCommandCentreMapApi(undefined, signal),
        fetchTrustnetResourcesApi(signal),
      ]);
      if (signal?.aborted) return;

      if (!navigator.onLine) {
        setSystemStatus('offline');
        setSystemDetail('Browser offline');
      } else if (healthRes.status === 'fulfilled') {
        const db = healthRes.value.database;
        if (db.status === 'connected' && db.postgisAvailable) {
          setSystemStatus('online');
          setSystemDetail('API + PostGIS healthy');
        } else if (db.status === 'connected') {
          setSystemStatus('degraded');
          setSystemDetail(`${db.engine} (no PostGIS)`);
        } else {
          setSystemStatus('offline');
          setSystemDetail('Database unreachable');
        }
      } else {
        setSystemStatus('offline');
        setSystemDetail('Health probe failed');
      }

      if (ovRes.status === 'fulfilled') {
        setOverview(ovRes.value);
      } else {
        setLoadError('Unable to load Command Centre KPIs.');
      }

      if (mapRes.status === 'fulfilled') {
        setMapData(mapRes.value);
        setSelectedMissionId((prev) => {
          if (prev && mapRes.value.missions.some((m) => m.id === prev)) return prev;
          const escalated = mapRes.value.missions.find((m) => m.hasActiveEscalation);
          return escalated?.id ?? mapRes.value.missions[0]?.id ?? null;
        });
      }

      if (tnRes.status === 'fulfilled') {
        setTrustnetResources(tnRes.value);
      }

      setLastUpdatedAt(new Date());
    } finally {
      if (!signal?.aborted) setLoading(false);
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

    // Fallback 30s polling only when multiplexed SSE stream is not live
    const interval =
      sseState === 'LIVE CONNECTION'
        ? null
        : window.setInterval(() => void loadAll(), 30_000);
    const onOffline = () => {
      setSystemStatus('offline');
      setSystemDetail('Browser offline');
    };
    const onOnline = () => void loadAll();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      controller.abort();
      if (interval !== null) window.clearInterval(interval);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [loadAll, sseState]);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const missions: MapMission[] = mapData?.missions ?? [];
  const ambulances = mapData?.ambulances ?? [];
  const hospitals = mapData?.hospitals ?? [];
  const selectedMission =
    missions.find((m) => m.id === selectedMissionId) ?? null;

  const kpis = overview?.kpis;
  const hospitalsVerified = hospitals.filter(
    (h) => h.trustnetState === 'VERIFIED_CURRENT'
  ).length;
  const unreadAlerts =
    (kpis?.escalatedMissions ?? 0) + (kpis?.familySecondReferralRequests ?? 0);

  return (
    <div className="lg-dispatch-shell flex min-h-screen flex-col lg:flex-row">
      <DispatcherSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((v) => !v)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <DispatcherTopBar
          dispatcherName={user?.displayName ?? 'Dispatcher'}
          systemStatus={systemStatus}
          systemDetail={systemDetail}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          unreadCount={unreadAlerts}
          lastUpdatedAt={lastUpdatedAt}
          onRefresh={() => void loadAll()}
          onOpenSettings={() => setActiveSection('settings')}
          onSignOut={() => void handleSignOut()}
        />

        <main className="min-w-0 flex-1 space-y-3.5 p-3.5 lg:p-4">
          {loadError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-4 py-2.5 text-xs font-semibold text-[#ff9aa6]"
            >
              {loadError}
            </div>
          ) : null}

          {activeSection === 'command' ? (
            <>
              <DispatcherKpiRow
                activeIncidents={kpis?.activeMissions ?? missions.length}
                escalatedCount={kpis?.escalatedMissions ?? 0}
                availableAmbulances={kpis?.operationallyAvailableAmbulances ?? 0}
                totalAmbulances={kpis?.totalRegisteredAmbulances ?? ambulances.length}
                verifiedReadyAmbulances={kpis?.verifiedReadyAmbulances ?? 0}
                hospitalsVerified={hospitalsVerified}
                hospitalsTotal={hospitals.length}
                networkHealthLabel={
                  systemStatus === 'online'
                    ? 'Healthy'
                    : systemStatus === 'degraded'
                      ? 'Degraded'
                      : 'Unavailable'
                }
                networkHealthDetail={systemDetail}
                networkHealthTone={
                  systemStatus === 'online'
                    ? 'ok'
                    : systemStatus === 'degraded'
                      ? 'warn'
                      : 'bad'
                }
                onNavigate={setActiveSection}
              />

              {/* Main 3-Column Operations Grid */}
              <div className="grid gap-3.5 xl:grid-cols-[270px_minmax(0,1fr)_286px]">
                <DispatcherActiveIncidentsPanel
                  missions={missions}
                  selectedMissionId={selectedMissionId}
                  searchQuery={searchQuery}
                  onSelectMission={(m) => setSelectedMissionId(m.id)}
                  onViewAll={() => setActiveSection('incidents')}
                />

                {mapData ? (
                  <DispatcherDarkMapPanel
                    mapData={mapData}
                    selectedMission={selectedMission}
                    onSelectMission={(m) => setSelectedMissionId(m.id)}
                  />
                ) : (
                  <div className="lg-dispatch-panel flex h-[400px] items-center justify-center text-xs text-[#96b3c4]">
                    {loading ? 'Loading Tricity Command Map…' : 'Map snapshot unavailable.'}
                  </div>
                )}

                <div className="flex flex-col gap-3.5">
                  <DispatcherRecommendationCard
                    selectedMission={selectedMission}
                    onDispatched={() => void loadAll()}
                  />
                  <DispatcherHospitalCapacityCard
                    hospitals={hospitals}
                    onViewDetails={() => setActiveSection('hospitals')}
                  />
                </div>
              </div>

              <DispatcherBottomRow
                ambulances={ambulances}
                selectedMission={selectedMission}
                trustnetResources={trustnetResources}
                onOpenFleet={() => setActiveSection('fleet')}
              />
            </>
          ) : null}

          {activeSection === 'incidents' ? (
            <div className="lg-dispatch-subview-wrap space-y-5">
              {selectedMissionId && (
                <>
                  <MissionPatientVitalsStrip
                    missionId={selectedMissionId}
                    missionCodeLabel={selectedMission?.missionCode ?? null}
                    dark
                  />
                  <div className="grid gap-4 xl:grid-cols-2">
                    <MissionViabilityPanel missionId={selectedMissionId} canReevaluate />
                    <RouteIntelligencePanel
                      missionId={selectedMissionId}
                      canManageRoute
                      canRequestTrafficAssistance
                    />
                  </div>
                </>
              )}
              <MissionOperationsPanel workspaceType="DISPATCHER" />
              <DispatcherFamilyRequestsPanel />
              <RecommendationPanel />
            </div>
          ) : null}

          {activeSection === 'fleet' ? (
            <div className="lg-dispatch-subview-wrap space-y-5">
              <TrustnetPassportPanel />
              <RecommendationPanel />
            </div>
          ) : null}

          {activeSection === 'hospitals' ? (
            <div className="lg-dispatch-subview-wrap space-y-5">
              <DispatcherReferralPanel />
              <TrustnetPassportPanel />
            </div>
          ) : null}

          {activeSection === 'analytics' ? (
            <div className="min-w-0 space-y-5">
              <OperationalTrends />
              <div className="lg-dispatch-subview-wrap min-w-0 overflow-hidden">
                <TricityCommandCentre onNavigateSection={() => setActiveSection('incidents')} />
              </div>
            </div>
          ) : null}

          {activeSection === 'reports' ? (
            <div className="lg-dispatch-panel space-y-4 p-6">
              <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                Operational Snapshot &amp; Audit Summary
              </h2>
              <p className="text-xs text-[#a9c2d0]">
                Authoritative metrics captured from persisted database records. No patient PII is displayed in dispatcher summary reports.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Active Missions</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#eaf7fc]">{kpis?.activeMissions ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Pending Referrals</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#ffb547]">{kpis?.pendingHospitalReferrals ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Accepted Referrals</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#00c99a]">{kpis?.acceptedHospitalReferrals ?? 0}</p>
                </div>
                <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
                  <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Coverage Warnings</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#ff4d61]">{kpis?.districtCoverageWarnings ?? 0}</p>
                </div>
              </div>
              <div className="lg-dispatch-subview-wrap pt-2">
                <MissionOperationsPanel workspaceType="DISPATCHER" />
              </div>
            </div>
          ) : null}

          {activeSection === 'settings' ? (
            <div className="lg-dispatch-panel max-w-2xl space-y-4 p-6">
              <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
                Dispatcher Profile &amp; Preferences
              </h2>
              <dl className="space-y-2 rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Dispatcher</dt>
                  <dd className="font-semibold text-[#eaf7fc]">{user?.displayName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Role Scope</dt>
                  <dd className="font-mono text-[#27e8f2]">{user?.activeWorkspace ?? 'DISPATCHER'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Refresh Mode</dt>
                  <dd className="font-mono text-[#ffd38f]">30s Authenticated Polling</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#96b3c4]">Notifications Channel</dt>
                  <dd className="font-mono text-[#7ef2d4]">IN_APP_ONLY (SMS/Email unconfigured)</dd>
                </div>
              </dl>
              <p className="text-[11px] text-[#96b3c4]">
                Admin-only platform governance, policy configuration, and user role controls are intentionally excluded from the Dispatcher workspace.
              </p>
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
