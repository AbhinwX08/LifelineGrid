import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardAssistantWidget } from '../components/chatbot/DashboardAssistantWidget';
import { PatientCareOrbitCard } from '../components/patient/PatientCareOrbitCard';
import { PatientClinicalHistoryPanel } from '../components/patient/PatientClinicalHistoryPanel';
import { PatientEmergencyContactsCard } from '../components/patient/PatientEmergencyContactsCard';
import { PatientHealthOverviewCard } from '../components/patient/PatientHealthOverviewCard';
import { PatientHealthView } from '../components/patient/PatientHealthView';
import {
  fetchMyLatestVitalsApi,
  type PatientVitalsLatestPayload,
} from '../services/vitals.service';
import { PatientHeroSection } from '../components/patient/PatientHeroSection';
import { PatientMedicalRecordsCard } from '../components/patient/PatientMedicalRecordsCard';
import { PatientNearbyHospitalsCard } from '../components/patient/PatientNearbyHospitalsCard';
import {
  PatientSidebar,
  type PatientSectionId,
} from '../components/patient/PatientSidebar';
import { PatientStayPreparedCard } from '../components/patient/PatientStayPreparedCard';
import { PatientTrackingAndSharingPanel } from '../components/patient/PatientTrackingAndSharingPanel';
import { PatientCancellationCard } from '../components/lifecycle/PatientCancellationCard';
import {
  PatientContactsView,
  PatientEmergencyView,
  PatientHospitalsView,
  PatientNotificationsView,
  PatientRecordsView,
  PatientSettingsView,
} from '../components/patient/PatientSubViews';
import {
  PatientTopBar,
  type ConnectionState,
} from '../components/patient/PatientTopBar';
import { useAuth } from '../context/AuthContext';
import { fetchReadiness } from '../services/health.service';
import {
  fetchOperationalBoardApi,
  type OperationalMissionRow,
} from '../services/mission-lifecycle.service';
import {
  createEmergencyContactApi,
  deleteEmergencyContactApi,
  fetchEmergencyContactsApi,
  fetchNearbyHospitalsApi,
  fetchPatientNotificationsApi,
  fetchPatientProfileApi,
  updateEmergencyContactApi,
  updatePatientProfileApi,
  type EmergencyContactRecord,
  type NearbyHospitalRecord,
  type PatientNotificationRecord,
  type PatientProfileRecord,
} from '../services/patient.service';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import '../styles/patient-dashboard.css';

const TERMINAL_STAGES = new Set(['MISSION_COMPLETED', 'MISSION_CANCELLED', 'CLOSED']);

export function PatientDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeSection, setActiveSection] = useState<PatientSectionId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [profile, setProfile] = useState<PatientProfileRecord | null>(null);
  const [missions, setMissions] = useState<OperationalMissionRow[]>([]);
  const [contacts, setContacts] = useState<EmergencyContactRecord[]>([]);
  const [hospitals, setHospitals] = useState<NearbyHospitalRecord[]>([]);
  const [locationProvided, setLocationProvided] = useState(false);
  const [routingNote, setRoutingNote] = useState(
    'Enable browser location to sort registered hospitals by straight-line distance.'
  );
  const [notifications, setNotifications] = useState<PatientNotificationRecord[]>([]);
  const [deliveryMode, setDeliveryMode] = useState('IN_APP_ONLY');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const readStorageKey = `lg_patient_read_notifs_${user?.id ?? 'anon'}`;
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(readStorageKey);
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });
  const [vitals, setVitals] = useState<PatientVitalsLatestPayload | null>(null);
  const [vitalsError, setVitalsError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('degraded');
  const [connectionLabel, setConnectionLabel] = useState('Checking…');

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [healthRes, profileRes, missionsRes, contactsRes, hospRes, notifRes, vitalsRes] =
        await Promise.allSettled([
          fetchReadiness(signal),
          fetchPatientProfileApi(signal),
          fetchOperationalBoardApi('ALL', signal),
          fetchEmergencyContactsApi(signal),
          fetchNearbyHospitalsApi(null, signal),
          fetchPatientNotificationsApi(signal),
          fetchMyLatestVitalsApi(signal),
        ]);

      if (signal?.aborted) return;

      if (!navigator.onLine) {
        setConnectionState('offline');
        setConnectionLabel('Offline');
      } else if (healthRes.status === 'fulfilled') {
        const dbStatus = healthRes.value.database?.status;
        if (dbStatus === 'connected') {
          setConnectionState('connected');
          setConnectionLabel('Connected');
        } else {
          setConnectionState('degraded');
          setConnectionLabel('Degraded');
        }
      } else {
        setConnectionState('offline');
        setConnectionLabel('Unavailable');
      }

      if (profileRes.status === 'fulfilled') setProfile(profileRes.value);
      if (missionsRes.status === 'fulfilled') setMissions(missionsRes.value);
      if (contactsRes.status === 'fulfilled') setContacts(contactsRes.value);
      if (hospRes.status === 'fulfilled') {
        setHospitals(hospRes.value.hospitals);
        setLocationProvided(hospRes.value.locationProvided);
        setRoutingNote(hospRes.value.routingNote);
      }
      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value.notifications);
        setDeliveryMode(notifRes.value.deliveryMode);
      }
      if (vitalsRes.status === 'fulfilled') {
        setVitals(vitalsRes.value);
        setVitalsError(null);
      } else if (!signal?.aborted) {
        setVitalsError(
          vitalsRes.reason instanceof Error
            ? vitalsRes.reason.message
            : 'Unable to load latest vitals.'
        );
      }
    } catch (err) {
      if (!signal?.aborted) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load patient dashboard.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);

    const onOnline = () => void loadAll();
    const onOffline = () => {
      setConnectionState('offline');
      setConnectionLabel('Offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      controller.abort();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadAll]);

  // Real-time multiplexed workspace SSE: auto-refresh patient dashboard on authorized events
  const { state: sseState } = useWorkspaceSse(
    () => {
      void loadAll();
    },
    { onResyncRequired: () => void loadAll() }
  );

  useEffect(() => {
    if (sseState === 'LIVE CONNECTION') return;
    const interval = window.setInterval(() => void loadAll(), 30_000);
    return () => window.clearInterval(interval);
  }, [sseState, loadAll]);

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setRoutingNote('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const data = await fetchNearbyHospitalsApi({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
          setHospitals(data.hospitals);
          setLocationProvided(data.locationProvided);
          setRoutingNote(data.routingNote);
        } catch {
          setRoutingNote('Unable to refresh hospitals with your location.');
        }
      },
      () => {
        setRoutingNote('Location permission denied. Showing registered network hospitals without distance.');
      },
      { timeout: 8000 }
    );
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const markNotificationRead = useCallback(
    (id: string) => {
      setReadNotificationIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        try {
          localStorage.setItem(readStorageKey, JSON.stringify([...next]));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [readStorageKey]
  );

  const markAllNotificationsRead = useCallback(() => {
    const next = new Set(notifications.map((n) => n.id));
    setReadNotificationIds(next);
    try {
      localStorage.setItem(readStorageKey, JSON.stringify([...next]));
    } catch {
      // Ignore storage quota errors
    }
  }, [notifications, readStorageKey]);

  const handleNotificationClick = useCallback((n: PatientNotificationRecord) => {
    const text = `${n.title} ${n.message}`.toLowerCase();
    if (text.includes('hospital') || text.includes('referral')) {
      setActiveSection('hospitals');
    } else if (text.includes('contact') || text.includes('family')) {
      setActiveSection('contacts');
    } else if (text.includes('vital') || text.includes('record')) {
      setActiveSection('records');
    } else {
      setActiveSection('emergency');
    }
  }, []);

  const activeMission =
    missions.find((m) => !TERMINAL_STAGES.has(m.canonicalStage)) ?? null;
  const displayName = profile?.display_name ?? user?.displayName ?? 'Patient';
  const unreadCount = notifications.reduce(
    (acc, n) => acc + (readNotificationIds.has(n.id) ? 0 : 1),
    0
  );

  return (
    <div className="lg-patient-shell flex min-h-screen flex-col lg:flex-row">
      <PatientSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        unreadCount={unreadCount}
        patientName={displayName}
        patientRefCode={profile?.patient_ref_code ?? null}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((prev) => !prev)}
        onLogout={() => void handleLogout()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <PatientTopBar
          patientName={displayName}
          connectionState={connectionState}
          connectionLabel={connectionLabel}
          unreadCount={unreadCount}
          notifications={notifications}
          readNotificationIds={readNotificationIds}
          onMarkNotificationRead={markNotificationRead}
          onMarkAllNotificationsRead={markAllNotificationsRead}
          onNotificationClick={handleNotificationClick}
          onEmergencySupport={() => setActiveSection('emergency')}
          onOpenSettings={() => setActiveSection('settings')}
        />

        <main className="min-w-0 flex-1 space-y-4 p-4 sm:p-5 lg:p-6">
          {loadError ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#d7263d]/35 bg-[#fce8e9] px-4 py-3 text-xs font-semibold text-[#b42332]"
            >
              {loadError}
            </div>
          ) : null}

          {activeSection === 'overview' ? (
            <>
              <PatientHeroSection
                activeMission={activeMission}
                loadingMission={loading}
                onRequestEmergency={() => navigate('/intake')}
                onFindHospitals={() => setActiveSection('hospitals')}
                onOpenEmergencySection={() => setActiveSection('emergency')}
              />

              {/* Middle Row: Health Overview | Nearby Hospitals | Your Care Orbit */}
              <div className="grid gap-4 *:min-w-0 md:grid-cols-2 xl:grid-cols-3">
                <PatientHealthOverviewCard
                  vitals={vitals}
                  loading={loading}
                  error={vitalsError}
                  onViewDetails={() => setActiveSection('records')}
                />
                <PatientNearbyHospitalsCard
                  hospitals={hospitals}
                  loading={loading}
                  locationProvided={locationProvided}
                  onRequestLocation={handleRequestLocation}
                  onViewAll={() => setActiveSection('hospitals')}
                  onSelectHospital={(hospitalId) => {
                    setSelectedHospitalId(hospitalId);
                    setActiveSection('hospitals');
                  }}
                />
                <div className="md:col-span-2 xl:col-span-1">
                  <PatientCareOrbitCard
                    patientName={displayName}
                    onNavigate={setActiveSection}
                  />
                </div>
              </div>

              {/* Bottom Row: Recent Medical Records | Emergency Contacts | Stay Prepared */}
              <div className="grid gap-4 *:min-w-0 md:grid-cols-2 xl:grid-cols-3">
                <PatientMedicalRecordsCard
                  missions={missions}
                  onViewAll={() => setActiveSection('records')}
                />
                <PatientEmergencyContactsCard
                  contacts={contacts}
                  loading={loading}
                  onAddContact={() => setActiveSection('contacts')}
                  onManage={() => setActiveSection('contacts')}
                />
                <div className="h-full md:col-span-2 xl:col-span-1">
                  <PatientStayPreparedCard
                    onUpdateInfo={() => setActiveSection('settings')}
                  />
                </div>
              </div>
            </>
          ) : null}

          {activeSection === 'emergency' ? (
            <div className="space-y-4">
              <PatientCancellationCard
                missionId={activeMission?.id ?? missions[0]?.id ?? null}
                missionCode={activeMission?.missionCode ?? missions[0]?.missionCode ?? null}
                missionState={activeMission?.currentState ?? missions[0]?.currentState ?? null}
              />
              <PatientTrackingAndSharingPanel
                missionId={activeMission?.id ?? missions[0]?.id ?? null}
              />
              <PatientEmergencyView missions={missions} />
            </div>
          ) : null}

          {activeSection === 'records' ? (
            <div className="space-y-5">
              <PatientHealthView
                vitals={vitals}
                onRefreshLatest={() => {
                  void fetchMyLatestVitalsApi()
                    .then((v) => {
                      setVitals(v);
                      setVitalsError(null);
                    })
                    .catch(() => undefined);
                }}
              />
              <PatientRecordsView missions={missions} hasVitals={Boolean(vitals?.hasReadings)} />
            </div>
          ) : null}

          {activeSection === 'hospitals' ? (
            <PatientHospitalsView
              hospitals={hospitals}
              routingNote={routingNote}
              onRequestLocation={handleRequestLocation}
              selectedHospitalId={selectedHospitalId}
              onSelectHospital={setSelectedHospitalId}
            />
          ) : null}

          {activeSection === 'contacts' ? (
            <PatientContactsView
              contacts={contacts}
              onAdd={async (payload) => {
                await createEmergencyContactApi(payload);
                setContacts(await fetchEmergencyContactsApi());
              }}
              onSetPrimary={async (id) => {
                await updateEmergencyContactApi(id, { isPrimary: true });
                setContacts(await fetchEmergencyContactsApi());
              }}
              onDelete={async (id) => {
                await deleteEmergencyContactApi(id);
                setContacts(await fetchEmergencyContactsApi());
              }}
            />
          ) : null}

          {activeSection === 'notifications' ? (
            <PatientNotificationsView
              notifications={notifications}
              deliveryMode={deliveryMode}
            />
          ) : null}

          {activeSection === 'settings' ? (
            <PatientSettingsView
              profile={profile}
              fallbackName={displayName}
              onSave={async (payload) => {
                const updated = await updatePatientProfileApi(payload);
                setProfile(updated);
              }}
            />
          ) : null}

          {activeSection === 'overview' || activeSection === 'records' ? (
            <div className="mt-4">
              <PatientClinicalHistoryPanel />
            </div>
          ) : null}
        </main>
      </div>
      <DashboardAssistantWidget />
    </div>
  );
}
