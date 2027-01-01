import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardAssistantWidget } from '../components/chatbot/DashboardAssistantWidget';
import { SyntheticDemoNotice } from '../components/ui/SyntheticDemoNotice';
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
import {
  DispatcherNotificationDrawer,
} from '../components/dispatcher/DispatcherNotificationDrawer';
import type {
  PresentedNotification,
  RawDispatcherNotification,
} from '../components/dispatcher/notificationPresenter';
import { DispatcherRecommendationCard } from '../components/dispatcher/DispatcherRecommendationCard';
import {
  DispatcherSidebar,
  type DispatcherSectionId,
} from '../components/dispatcher/DispatcherSidebar';
import {
  DispatcherTopBar,
  type DispatchSystemStatus,
} from '../components/dispatcher/DispatcherTopBar';
import {
  TrustnetVerificationDrawer,
  TrustnetVerificationFloatingButton,
} from '../components/dispatcher/TrustnetVerificationDrawer';
import { DispatcherFamilyRequestsPanel } from '../components/family/DispatcherFamilyRequestsPanel';
import { OperationalTrends } from '../components/analytics/OperationalTrends';
import { MissionOperationsPanel } from '../components/missions/MissionOperationsPanel';
import { DispatcherCancellationReviewPanel } from '../components/lifecycle/DispatcherCancellationReviewPanel';
import { MissionViabilityPanel } from '../components/missions/MissionViabilityPanel';
import { RouteIntelligencePanel } from '../components/routing/RouteIntelligencePanel';
import { DispatcherReferralPanel } from '../components/referrals/DispatcherReferralPanel';
import { HospitalTrustHistoryCard } from '../components/hospital/HospitalTrustHistoryCard';
import { TrustnetPassportPanel } from '../components/trustnet/TrustnetPassportPanel';
import { useAuth } from '../context/AuthContext';
import { apiGet } from '../services/http-client';
import {
  fetchCommandCentreMapApi,
  fetchCommandCentreOverviewApi,
  fetchCommandCentreTrendsApi,
  type CommandCentreMapData,
  type CommandCentreOverview,
  type MapMission,
  type OperationalTrendsPayload,
} from '../services/command-centre.service';
import { fetchReadiness } from '../services/health.service';
import {
  fetchTrustnetResourcesApi,
  type TrustnetResourceItem,
} from '../services/trustnet.service';
import '../styles/dispatcher-dashboard.css';

interface DbNotificationRow {
  id: string;
  event_type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
  care_mission_id: string | null;
}

export function DispatcherDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeSection, setActiveSection] = useState<DispatcherSectionId>('command');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [verificationDrawerOpen, setVerificationDrawerOpen] = useState(false);
  const [focusedResourceCode, setFocusedResourceCode] = useState<string | null>(null);
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [dbNotifications, setDbNotifications] = useState<DbNotificationRow[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const storageKey = `lg_dispatcher_read_notifs_${user?.id ?? 'anon'}`;
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });

  const [overview, setOverview] = useState<CommandCentreOverview | null>(null);
  const [mapData, setMapData] = useState<CommandCentreMapData | null>(null);
  const [weeklyTrends, setWeeklyTrends] = useState<OperationalTrendsPayload | null>(null);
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
      setNotifLoading(true);
      setNotifError(null);
      const [healthRes, ovRes, mapRes, tnRes, trendsRes, notifRes] = await Promise.allSettled([
        fetchReadiness(signal),
        fetchCommandCentreOverviewApi(signal),
        fetchCommandCentreMapApi(undefined, signal),
        fetchTrustnetResourcesApi(signal),
        fetchCommandCentreTrendsApi('Weekly', signal),
        apiGet<{ notifications: DbNotificationRow[] }>('/referrals/notifications/me', signal),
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

      if (trendsRes.status === 'fulfilled') {
        setWeeklyTrends(trendsRes.value);
      }

      if (notifRes.status === 'fulfilled') {
        setDbNotifications(notifRes.value.data.notifications ?? []);
      } else {
        setNotifError('Unable to fetch in-app notifications right now.');
      }
      setNotifLoading(false);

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

  // Build raw notification records strictly from DB notifications + live snapshot records
  const rawDispatcherNotifications = useMemo<RawDispatcherNotification[]>(() => {
    const items: RawDispatcherNotification[] = [];

    for (const n of dbNotifications) {
      items.push({
        id: `db-${n.id}`,
        eventType: n.event_type,
        rawTitle: n.title,
        rawBody: n.body,
        timestamp: n.created_at,
        source: 'DB_NOTIFICATION',
        missionId: n.care_mission_id,
      });
    }

    for (const m of missions.filter((x) => x.hasActiveEscalation).slice(0, 8)) {
      items.push({
        id: `esc-${m.id}`,
        eventType: 'MISSION_ESCALATED',
        rawTitle: `Incident escalated: ${m.missionCode}`,
        rawBody: `${m.canonicalStage} · ${m.locationLabel}`,
        timestamp: m.lastEventAt,
        source: 'LIVE_OPERATIONAL',
        isEscalated: true,
        missionId: m.id,
        missionCode: m.missionCode,
        zoneCode: m.zoneCode,
        zoneName: m.zoneName,
      });
    }

    for (const r of trustnetResources
      .filter((x) => x.verification_status === 'SUSPENDED' || x.verification_status === 'STALE')
      .slice(0, 10)) {
      const isSusp = r.verification_status === 'SUSPENDED';
      items.push({
        id: `tn-${r.passport_id}-${r.verification_status}`,
        eventType: isSusp ? 'TRUSTNET_SUSPENDED' : 'TRUSTNET_STALE',
        rawTitle: isSusp ? 'Resource verification suspended' : 'Resource evidence stale',
        rawBody: `${r.resource_code} requires verification review (${r.status_reason}).`,
        timestamp: r.verification_timestamp,
        source: 'LIVE_OPERATIONAL',
        isSuspended: isSusp,
        isStale: !isSusp,
        resourceCode: r.resource_code,
        verificationReason: r.suspension_reason ?? r.status_reason,
        evidenceReference: r.evidence_reference,
      });
    }

    for (const h of hospitals
      .filter(
        (x) =>
          x.activePendingReferrals > 0 ||
          x.capacityConfirmationState === 'DIVERTING' ||
          x.capacityConfirmationState === 'CONSTRAINED'
      )
      .slice(0, 6)) {
      items.push({
        id: `hosp-${h.id}-${h.capacityConfirmationState}-${h.activePendingReferrals}`,
        eventType: 'HOSPITAL_CAPACITY_UPDATE',
        rawTitle: h.name,
        rawBody:
          h.activePendingReferrals > 0
            ? `${h.activePendingReferrals} pending referral(s) · Capacity: ${h.capacityConfirmationState}`
            : `Capacity state updated: ${h.capacityConfirmationState}`,
        timestamp: h.lastUpdatedAt,
        source: 'LIVE_OPERATIONAL',
        hospitalName: h.name,
        pendingReferrals: h.activePendingReferrals,
        capacityState: h.capacityConfirmationState,
      });
    }

    if (systemStatus !== 'online' || (kpis?.districtCoverageWarnings ?? 0) > 0) {
      items.push({
        id: `sys-${systemStatus}-${kpis?.districtCoverageWarnings ?? 0}`,
        eventType: systemStatus !== 'online' ? 'SYSTEM_HEALTH_WARNING' : 'DISTRICT_COVERAGE_WARNING',
        rawTitle:
          systemStatus !== 'online'
            ? `System health ${systemStatus}`
            : `${kpis?.districtCoverageWarnings} district coverage warning(s)`,
        rawBody:
          systemStatus !== 'online'
            ? systemDetail
            : 'Review reserve ambulance thresholds across Tricity zones.',
        timestamp: lastUpdatedAt?.toISOString() ?? null,
        source: 'LIVE_OPERATIONAL',
        coverageWarnings: kpis?.districtCoverageWarnings ?? 0,
      });
    }

    return items;
  }, [dbNotifications, missions, trustnetResources, hospitals, systemStatus, systemDetail, kpis?.districtCoverageWarnings, lastUpdatedAt]);

  const unreadAlerts = useMemo(
    () => rawDispatcherNotifications.reduce((acc, n) => acc + (readNotifIds.has(n.id) ? 0 : 1), 0),
    [rawDispatcherNotifications, readNotifIds]
  );

  const persistReadIds = useCallback(
    (next: Set<string>) => {
      setReadNotifIds(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage quota errors
      }
    },
    [storageKey]
  );

  const handleMarkNotifRead = useCallback(
    (id: string) => {
      if (readNotifIds.has(id)) return;
      const next = new Set(readNotifIds);
      next.add(id);
      persistReadIds(next);
    },
    [readNotifIds, persistReadIds]
  );

  const handleMarkAllNotifsRead = useCallback(() => {
    const next = new Set(readNotifIds);
    for (const n of rawDispatcherNotifications) next.add(n.id);
    persistReadIds(next);
  }, [readNotifIds, rawDispatcherNotifications, persistReadIds]);

  const handleNavigateNotificationTarget = useCallback(
    (target: PresentedNotification['destination']) => {
      if (target.kind === 'mission' && target.missionId) {
        setSelectedMissionId(target.missionId);
        setActiveSection('command');
      } else if (target.kind === 'verification') {
        setFocusedResourceCode(target.resourceCode ?? null);
        setVerificationDrawerOpen(true);
      } else if (target.kind === 'hospitals') {
        setActiveSection('hospitals');
      } else if (target.kind === 'reports') {
        setActiveSection('reports');
      } else {
        setActiveSection('incidents');
      }
    },
    []
  );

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
          connectionModeLabel={sseState === 'LIVE CONNECTION' ? 'Live SSE' : 'Polling'}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          unreadCount={unreadAlerts}
          lastUpdatedAt={lastUpdatedAt}
          onRefresh={() => void loadAll()}
          onOpenNotifications={() => setNotificationsDrawerOpen(true)}
          onOpenSettings={() => setActiveSection('settings')}
          onSignOut={() => void handleSignOut()}
        />

        <main className="min-w-0 flex-1 space-y-3.5 overflow-x-clip p-3.5 pb-20 lg:p-4 lg:pb-20">
          <SyntheticDemoNotice variant="dispatcher" />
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
                ambulances={ambulances}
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
                weeklyTrends={weeklyTrends}
                onNavigate={setActiveSection}
              />

              {/* Main 3-Column Operations Grid */}
              <div className="grid min-w-0 grid-cols-1 gap-3.5 xl:grid-cols-[270px_minmax(0,1fr)_286px]">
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

                <div className="flex min-w-0 flex-col gap-3.5">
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
              <TrustnetPassportPanel
                entityFilter="AMBULANCE"
                title="Fleet TRUSTNET Evidence Passports"
                subtitle="Ambulance, crew, and equipment verification records — entity-scoped to fleet units only."
              />
              <RecommendationPanel />
            </div>
          ) : null}

          {activeSection === 'hospitals' ? (
            <div className="lg-dispatch-subview-wrap space-y-5">
              <DispatcherReferralPanel />
              {hospitals.length > 0 ? (
                <section className="lg-dispatch-panel space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
                        Hospital Trust History (Read-Only)
                      </h2>
                      <p className="text-[11px] text-[#96b3c4]">
                        Factual operational verification history authorized for dispatch review.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-3">
                    {hospitals.slice(0, 3).map((h) => (
                      <HospitalTrustHistoryCard
                        key={h.id}
                        hospitalId={h.id}
                        passportStatus={h.trustnetState ?? null}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
              <TrustnetPassportPanel
                entityFilter="HOSPITAL"
                title="Hospital TRUSTNET Evidence Passports"
                subtitle="Facility capability and availability verification records — entity-scoped to hospitals only."
              />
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
                Persisted DB metrics · No patient PII.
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
              <DispatcherCancellationReviewPanel />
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

      {/* Floating bottom-right Verification trigger */}
      <TrustnetVerificationFloatingButton
        resources={trustnetResources}
        onClick={() => {
          setFocusedResourceCode(selectedMission?.assignedAmbulanceCode ?? null);
          setVerificationDrawerOpen(true);
        }}
      />

      {/* Right-side TRUSTNET Verification Drawer */}
      <TrustnetVerificationDrawer
        open={verificationDrawerOpen}
        onClose={() => setVerificationDrawerOpen(false)}
        resources={trustnetResources}
        focusedResourceCode={focusedResourceCode}
        onOpenFullRegistry={() => setActiveSection('fleet')}
      />

      {/* Right-side Notification Management Drawer */}
      <DispatcherNotificationDrawer
        open={notificationsDrawerOpen}
        onClose={() => setNotificationsDrawerOpen(false)}
        rawNotifications={rawDispatcherNotifications}
        loading={notifLoading}
        error={notifError}
        onRetry={() => void loadAll()}
        readIds={readNotifIds}
        onMarkRead={handleMarkNotifRead}
        onMarkAllRead={handleMarkAllNotifsRead}
        onNavigateTarget={handleNavigateNotificationTarget}
      />
      <DashboardAssistantWidget />
    </div>
  );
}
