import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceSse } from '../hooks/useWorkspaceSse';
import {
  fetchRelayFleetVehiclesApi,
  type RelayCrewOptionDto,
  type RelayFleetVehicleDto,
} from '../services/crew.service';
import { formatIstTime } from '../utils/datetime';
import { focusOpenerIfMatchesPath, openWorkspaceInNewTab } from '../utils/open-workspace-tab';
import { LifelineLogo } from '../components/brand/LifelineLogo';
import { AmbulanceFleetCard } from '../components/crew/AmbulanceFleetCard';
import { AmbulanceCategory3DViewer } from '../components/crew/AmbulanceCategory3DViewer';
import { AmbulanceScoreBreakdownModal } from '../components/crew/AmbulanceScoreBreakdownModal';
import { FleetScoreComparisonTable } from '../components/crew/FleetScoreComparisonTable';
import {
  fetchFleetScoresApi,
  fetchMissionSuitabilityScoresApi,
  type AmbulanceScoreDto,
  type MissionSuitabilityCandidateDto,
} from '../services/ambulance-scoring.service';
import { apiGet } from '../services/http-client';

type FilterMode = 'ALL' | 'READY' | 'ASSIGNED' | 'ATTENTION';

function AuthenticatedFleetSseBridge({ onEvent }: { onEvent: () => void }) {
  useWorkspaceSse(
    (event) => {
      if (
        event.eventType.startsWith('ambulance.') ||
        event.eventType.startsWith('resource.') ||
        event.eventType.startsWith('trustnet.') ||
        event.eventType.startsWith('mission.') ||
        event.eventType.startsWith('crew.')
      ) {
        onEvent();
      }
    },
    { onResyncRequired: onEvent }
  );
  return null;
}

export function RelayFleetSelectionPage() {
  const { user } = useAuth();
  const [vehicles, setVehicles] = useState<RelayFleetVehicleDto[]>([]);
  const [demoModeEnabled, setDemoModeEnabled] = useState(true);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('ALL');
  const [preview3D, setPreview3D] = useState<RelayFleetVehicleDto | null>(null);
  const [scores, setScores] = useState<AmbulanceScoreDto[]>([]);
  const [breakdownTarget, setBreakdownTarget] = useState<AmbulanceScoreDto | null>(null);
  const [missions, setMissions] = useState<Array<{ id: string; missionCode: string; label: string }>>([]);
  const [selectedMissionId, setSelectedMissionId] = useState<string>('');
  const [missionSuitability, setMissionSuitability] = useState<MissionSuitabilityCandidateDto[] | null>(null);
  const [suitLoading, setSuitLoading] = useState(false);
  const [popupBlockedLogin, setPopupBlockedLogin] = useState<{
    vehicleCode: string;
    crewName: string;
    url: string;
  } | null>(null);
  const reloadTimerRef = useRef<number | null>(null);

  const loadFleet = useCallback(async (signal?: AbortSignal, silent = false) => {
    if (silent) setRefreshing(true);
    try {
      const [data, scoresData] = await Promise.all([
        fetchRelayFleetVehiclesApi(signal),
        fetchFleetScoresApi(signal).catch(() => null),
      ]);
      if (signal?.aborted) return;
      setVehicles(data.vehicles);
      if (scoresData) setScores(scoresData.scores);
      setDemoModeEnabled(data.demoModeEnabled);
      setCapturedAt(data.capturedAt);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load configured ambulance fleet from the backend.'
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const scheduleSilentReload = useCallback(() => {
    if (reloadTimerRef.current !== null) return;
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = null;
      void loadFleet(undefined, true);
    }, 200);
  }, [loadFleet]);

  useEffect(() => {
    const controller = new AbortController();
    void loadFleet(controller.signal);

    // Non-PII operational polling fallback (works pre-login and when SSE reconnects).
    const interval = window.setInterval(() => {
      void loadFleet(undefined, true);
    }, 10_000);

    const onFocus = () => void loadFleet(undefined, true);
    window.addEventListener('focus', onFocus);

    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, [loadFleet]);

  // Close interactive 3D preview modal on Escape
  useEffect(() => {
    if (!preview3D) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview3D(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview3D]);

  // For authenticated Dispatchers / Admins, load recent missions for Mission-Specific Suitability scoring
  const canEvaluateMission = Boolean(user && (user.activeRole === 'DISPATCHER' || user.activeRole === 'ADMIN'));
  useEffect(() => {
    if (!canEvaluateMission) return;
    const controller = new AbortController();
    apiGet<{ missions: Array<{ id: string; mission_code?: string; missionCode?: string; current_state?: string }> }>(
      '/missions?limit=15',
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        const items = (res.data?.missions ?? []).map((m) => ({
          id: m.id,
          missionCode: m.missionCode ?? m.mission_code ?? m.id.slice(0, 8),
          label: `${m.missionCode ?? m.mission_code ?? m.id.slice(0, 8)} · ${(m.current_state ?? '').replaceAll('_', ' ')}`,
        }));
        setMissions(items);
      })
      .catch(() => {
        // Optional dispatcher enhancement — fleet remains fully functional without it
      });
    return () => controller.abort();
  }, [canEvaluateMission]);

  useEffect(() => {
    if (!selectedMissionId || !canEvaluateMission) {
      setMissionSuitability(null);
      return;
    }
    const controller = new AbortController();
    setSuitLoading(true);
    fetchMissionSuitabilityScoresApi(selectedMissionId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setMissionSuitability(res.candidates);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMissionSuitability(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSuitLoading(false);
      });
    return () => controller.abort();
  }, [selectedMissionId, canEvaluateMission]);

  const scoreByAmbId = useMemo(() => {
    const m = new Map<string, AmbulanceScoreDto>();
    for (const s of scores) m.set(s.ambulanceId, s);
    return m;
  }, [scores]);

  const selectedMissionLabel = useMemo(
    () => missions.find((m) => m.id === selectedMissionId)?.label ?? null,
    [missions, selectedMissionId]
  );

  const counts = useMemo(() => {
    let ready = 0;
    let assigned = 0;
    let attention = 0;
    let available = 0;
    let returning = 0;
    let unavailable = 0;
    let crewReady = 0;

    for (const v of vehicles) {
      if (v.eligibilitySummary === 'READY_AVAILABLE') ready += 1;
      else if (v.eligibilitySummary === 'ASSIGNED_ACTIVE') assigned += 1;
      else attention += 1;

      if (v.operationalStatus === 'AVAILABLE') available += 1;
      else if (v.operationalStatus === 'RETURNING') returning += 1;
      else if (v.operationalStatus === 'SUSPENDED' || v.operationalStatus === 'OUT_OF_SERVICE') {
        unavailable += 1;
      }

      if (!v.isCheckinExpired && v.checkinStatus === 'RENEWED') {
        crewReady += 1;
      }
    }
    return { all: vehicles.length, ready, assigned, attention, available, returning, unavailable, crewReady };
  }, [vehicles]);

  const totalCrewCount = useMemo(
    () => vehicles.reduce((acc, v) => acc + v.crewCount, 0),
    [vehicles]
  );

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of vehicles) {
      map.set(v.category, (map.get(v.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [vehicles]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (filterMode === 'READY' && v.eligibilitySummary !== 'READY_AVAILABLE') return false;
      if (filterMode === 'ASSIGNED' && v.eligibilitySummary !== 'ASSIGNED_ACTIVE') return false;
      if (
        filterMode === 'ATTENTION' &&
        (v.eligibilitySummary === 'READY_AVAILABLE' || v.eligibilitySummary === 'ASSIGNED_ACTIVE')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        v.vehicleCode.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.operatorName.toLowerCase().includes(q) ||
        (v.zoneName ?? '').toLowerCase().includes(q) ||
        v.operationalStatus.toLowerCase().includes(q) ||
        (v.activeMissionCode ?? '').toLowerCase().includes(q) ||
        v.crewOptions.some(
          (c) =>
            c.displayName.toLowerCase().includes(q) ||
            (c.email ?? '').toLowerCase().includes(q) ||
            c.certificationRole.toLowerCase().includes(q)
        )
      );
    });
  }, [vehicles, search, filterMode]);

  const handleSelectCrew = (vehicle: RelayFleetVehicleDto, crew: RelayCrewOptionDto) => {
    if (!crew.demoEligible) return;
    const targetUrl = `/relay/signup/${encodeURIComponent(vehicle.vehicleCode)}?crew=${encodeURIComponent(crew.crewMemberId)}`;
    const opened = openWorkspaceInNewTab(targetUrl);
    setPopupBlockedLogin(
      opened
        ? null
        : {
            vehicleCode: vehicle.vehicleCode,
            crewName: crew.displayName.replace(/\s*\[DEMO\]/gi, ''),
            url: targetUrl,
          }
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fdf8f3] via-[#f7f3ee] to-[#eff4fb] px-4 py-6 text-[#1a2234] sm:px-6 lg:px-8">
      {user ? <AuthenticatedFleetSseBridge onEvent={scheduleSilentReload} /> : null}

      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header — aligned with the pastel workspace card language */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#ebd7c4] bg-gradient-to-r from-[#fff8f2] via-[#fdf0e4] to-[#f2f6ff] px-5 py-4 shadow-[0_14px_30px_-22px_rgba(30,41,59,0.28)]">
          <div className="flex items-center gap-3.5">
            <LifelineLogo size={42} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#f9dcc2] px-2.5 py-0.5 text-[11px] font-bold text-[#8a3d06]">
                  RELAY · Ambulance Fleet
                </span>
                {demoModeEnabled ? (
                  <span className="rounded-full border border-[#d97706]/35 bg-white/85 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#92400e]">
                    DEMO FLEET · {vehicles.length} Units · {categoryCounts.length} Categories · {totalCrewCount} Crew
                  </span>
                ) : null}
              </div>
              <h1 className="mt-1 font-display text-xl font-extrabold tracking-tight text-[#162033] sm:text-2xl">
                Ambulance Fleet Directory
              </h1>
              <p className="text-xs text-[#4f566b] sm:text-[13px]">
                Inspect every registered unit, preview category-distinct 3D vehicles, and launch the dedicated crew workspace.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadFleet(undefined, true)}
              disabled={refreshing}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#d7c0aa] bg-white/90 px-3.5 py-2 text-xs font-bold text-[#6e3a10] hover:bg-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <Link
              to="/"
              onClick={(e) => {
                if (focusOpenerIfMatchesPath('/')) {
                  e.preventDefault();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1e3a5f] px-4 py-2 text-xs font-bold text-white no-underline hover:bg-[#162c49]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Landing Page
            </Link>
          </div>
        </header>

        {/* Real Backend Fleet Overview Stats Strip */}
        <main id="main-content" className="space-y-5">
        <section
          aria-label="Live fleet overview statistics"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          {[
            { label: 'Total Registered', value: counts.all, sub: `${categoryCounts.length} vehicle types`, tone: 'text-[#162033]' },
            { label: 'Available', value: counts.available, sub: `${counts.ready} dispatch-ready`, tone: 'text-[#0b534d]' },
            { label: 'Assigned / Active', value: counts.assigned, sub: 'On live missions', tone: 'text-[#173f8f]' },
            { label: 'Returning', value: counts.returning, sub: 'Clearing / return', tone: 'text-[#92400e]' },
            { label: 'Unavailable', value: counts.unavailable, sub: 'Suspended / OOS', tone: 'text-[#9f1239]' },
            { label: 'Crew Ready', value: counts.crewReady, sub: `${totalCrewCount} crew accounts`, tone: 'text-[#0b534d]' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#e6dcd2] bg-white/90 px-4 py-3 shadow-2xs"
            >
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                {stat.label}
              </p>
              <p className={`mt-1 font-display text-2xl font-extrabold leading-none ${stat.tone}`}>
                {loading ? '—' : stat.value}
              </p>
              <p className="mt-1 text-[11px] text-[#64748b]">{stat.sub}</p>
            </div>
          ))}
        </section>

        {/* Honest provenance & shared-cookie session note */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e4dcd4] bg-white/85 px-4 py-2.5 text-xs text-[#4b5568]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#1d4ed8]" aria-hidden="true" />
            <span>
              All ambulance cards, TrustNet states, check-in status, and active mission codes come directly from PostgreSQL (non-PII summary). Selecting a unit opens its prefilled vehicle-bound sign-in in a new tab without defaulting to AMB-C3.
            </span>
          </div>
          {capturedAt ? (
            <span className="shrink-0 font-mono text-[10.5px] font-semibold text-[#6b7280]">
              Updated {formatIstTime(capturedAt)}
            </span>
          ) : null}
        </div>

        {popupBlockedLogin ? (
          <div
            role="alert"
            data-testid="fleet-login-popup-blocked"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b45309]/45 bg-[#fef3e4] px-4 py-3 text-xs text-[#92400e]"
          >
            <span>
              Pop-up blocked when opening login for {popupBlockedLogin.vehicleCode} ({popupBlockedLogin.crewName}). This fleet tab stayed open.
            </span>
            <a
              href={popupBlockedLogin.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setPopupBlockedLogin(null)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#a84e0a] px-3.5 py-1.5 text-xs font-bold text-white no-underline hover:bg-[#8c3f07]"
            >
              <span>Open {popupBlockedLogin.vehicleCode} Login</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        ) : null}

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter ambulances by readiness">
            {(
              [
                ['ALL', `All (${counts.all})`],
                ['READY', `Ready (${counts.ready})`],
                ['ASSIGNED', `Active / Assigned (${counts.assigned})`],
                ['ATTENTION', `Attention (${counts.attention})`],
              ] as const
            ).map(([mode, label]) => {
              const active = filterMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterMode(mode)}
                  className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                      : 'border-[#ddd2c8] bg-white/90 text-[#334155] hover:border-[#1e3a5f]/50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <label className="relative w-full sm:w-80">
            <span className="sr-only">Filter vehicles, missions, or crew identities</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748b]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search AMB-C3, ICU, NEONATAL, crew..."
              className="w-full rounded-full border border-[#ddd2c8] bg-white py-2 pr-4 pl-9 text-xs text-[#1a2234] placeholder-[#8290a3] focus:border-[#1e3a5f] focus:outline-none"
            />
          </label>
        </div>

        {/* Main Content States */}
        {loading ? (
          <div
            className="grid gap-5 md:grid-cols-2"
            role="status"
            aria-label="Loading configured ambulance fleet"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="min-h-[260px] animate-pulse rounded-[26px] border border-[#e6dcd2] bg-white/70 motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-3xl border border-[#be123c]/35 bg-[#fdebed] p-6 text-sm text-[#881337]"
          >
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Failed to load ambulance fleet</span>
            </div>
            <p className="text-xs">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadFleet();
              }}
              className="cursor-pointer rounded-full bg-[#1e3a5f] px-4 py-2 text-xs font-bold text-white hover:bg-[#162c49]"
            >
              Retry Loading Fleet
            </button>
          </div>
        ) : filteredVehicles.length === 0 ? (
          <div className="rounded-3xl border border-[#e6dcd2] bg-white/90 p-10 text-center">
            <Ambulance className="mx-auto h-10 w-10 text-[#1e3a5f]/50" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-bold text-[#1a2234]">
              {vehicles.length === 0
                ? 'No configured ambulances available'
                : 'No vehicles match your current filter'}
            </h2>
            <p className="mt-1 text-xs text-[#5b6275]">
              {vehicles.length === 0
                ? 'Ensure synthetic ambulances are seeded in the active backend database.'
                : 'Clear your search query or select All to inspect every configured unit.'}
            </p>
            {vehicles.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterMode('ALL');
                }}
                className="mt-4 cursor-pointer rounded-full bg-[#1e3a5f] px-4 py-2 text-xs font-bold text-white hover:bg-[#162c49]"
              >
                Reset Filters
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2" data-testid="relay-fleet-grid">
            {filteredVehicles.map((vehicle) => (
              <AmbulanceFleetCard
                key={vehicle.ambulanceId}
                vehicle={vehicle}
                score={scoreByAmbId.get(vehicle.ambulanceId) ?? null}
                onSelectCrew={handleSelectCrew}
                onPreview3D={setPreview3D}
                onViewScore={(_v, s) => setBreakdownTarget(s)}
              />
            ))}
          </div>
        )}

        {/* Dedicated Fleet Performance Comparison & Ranking Section */}
        {scores.length > 0 ? (
          <div className="space-y-3 pt-2">
            {canEvaluateMission && missions.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d6e2f0] bg-[#f4f8fd] px-4 py-3 text-xs text-[#1e3a5f]">
                <span className="font-bold">
                  Mission-Specific Suitability Evaluation (Dispatcher / Admin):
                </span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Select mission for suitability ranking"
                    value={selectedMissionId}
                    onChange={(e) => setSelectedMissionId(e.target.value)}
                    className="rounded-full border border-[#b9cde6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#162033]"
                  >
                    <option value="">No mission selected (Overall score only)</option>
                    {missions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  {suitLoading ? <span className="font-mono text-[10px]">Evaluating…</span> : null}
                </div>
              </div>
            ) : null}

            <FleetScoreComparisonTable
              scores={scores}
              missionSuitability={missionSuitability}
              missionLabel={selectedMissionLabel}
              onInspectBreakdown={(s) => setBreakdownTarget(s)}
            />
          </div>
        ) : null}
        </main>
      </div>

      {/* Explainable 8-Criterion Score Breakdown & Audit History Modal */}
      {breakdownTarget ? (
        <AmbulanceScoreBreakdownModal
          vehicleCode={breakdownTarget.vehicleCode}
          initialScore={breakdownTarget}
          onClose={() => setBreakdownTarget(null)}
        />
      ) : null}

      {/* Interactive 3D Vehicle Modal (single WebGL context mounted strictly on demand) */}
      {preview3D ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Interactive 3D preview for ${preview3D.vehicleCode}`}
          data-testid="ambulance-3d-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreview3D(null);
          }}
        >
          <div className="relative w-full max-w-3xl overflow-hidden rounded-3xl border border-white/15 bg-[#041522] p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  {preview3D.vehicleCode} — {preview3D.categoryDisplayName}
                </h2>
                <p className="text-[11px] text-[#9ebdce]">
                  {preview3D.operatorName.replace(/\s*\[DEMO\]/gi, '')} ·{' '}
                  {(preview3D.zoneName ?? 'Unassigned zone').replace(/\s*\[DEMO\]/gi, '')} · TrustNet:{' '}
                  {preview3D.trustnetStatus}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close 3D preview"
                onClick={() => setPreview3D(null)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <AmbulanceCategory3DViewer
              vehicleCode={preview3D.vehicleCode}
              category={preview3D.category}
              status={preview3D.operationalStatus}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
