import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { LifelineLogo } from '../components/brand/LifelineLogo';
import { FacilityExterior3DViewer } from '../components/hospital/FacilityExterior3DViewer';
import { HospitalFacilityCard } from '../components/hospital/HospitalFacilityCard';
import {
  fetchHospitalDirectoryApi,
  type HospitalDirectoryItemDto,
} from '../services/hospital-directory.service';
import { formatIstDateTime } from '../utils/datetime';
import { focusOpenerIfMatchesPath, openWorkspaceInNewTab } from '../utils/open-workspace-tab';

type StatusFilter = 'ALL' | 'OPERATIONAL' | 'PENDING_REFERRALS' | 'VERIFIED' | 'ATTENTION';

export function HospitalDirectoryPage() {
  const [hospitals, setHospitals] = useState<HospitalDirectoryItemDto[]>([]);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('ALL');

  const [preview3D, setPreview3D] = useState<HospitalDirectoryItemDto | null>(null);
  const [detailItem, setDetailItem] = useState<HospitalDirectoryItemDto | null>(null);
  const [popupBlocked, setPopupBlocked] = useState<{ label: string; url: string } | null>(null);

  const loadDirectory = useCallback(async (signal?: AbortSignal, silent = false) => {
    if (silent) setRefreshing(true);
    try {
      const data = await fetchHospitalDirectoryApi(signal);
      if (signal?.aborted) return;
      setHospitals(data.hospitals);
      setCapturedAt(data.capturedAt);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load registered hospital facilities from the backend.'
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDirectory(controller.signal);
    return () => controller.abort();
  }, [loadDirectory]);

  useEffect(() => {
    if (!preview3D && !detailItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreview3D(null);
        setDetailItem(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview3D, detailItem]);

  const counts = useMemo(() => {
    const operational = hospitals.filter((h) => h.operatingStatus === 'OPERATIONAL').length;
    const pendingReferrals = hospitals.reduce((s, h) => s + h.referralsSummary.pending, 0);
    const verified = hospitals.filter((h) => h.trustnetStatus === 'VERIFIED_CURRENT').length;
    return { total: hospitals.length, operational, pendingReferrals, verified };
  }, [hospitals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hospitals.filter((h) => {
      if (filter === 'OPERATIONAL' && h.operatingStatus !== 'OPERATIONAL') return false;
      if (filter === 'PENDING_REFERRALS' && h.referralsSummary.pending === 0) return false;
      if (filter === 'VERIFIED' && h.trustnetStatus !== 'VERIFIED_CURRENT') return false;
      if (
        filter === 'ATTENTION' &&
        h.operatingStatus === 'OPERATIONAL' &&
        h.trustnetStatus === 'VERIFIED_CURRENT' &&
        h.edCapacity.ledgerConfigured &&
        !h.edCapacity.isStale
      ) {
        return false;
      }
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.facilityCode.toLowerCase().includes(q) ||
        h.facilityType.toLowerCase().includes(q) ||
        h.addressLine.toLowerCase().includes(q)
      );
    });
  }, [hospitals, search, filter]);

  const handleOpenDashboard = (hospital: HospitalDirectoryItemDto) => {
    setPopupBlocked(null);
    const targetUrl = hospital.isAuthorizedForCurrentUser
      ? `/hospital/${encodeURIComponent(hospital.facilityCode)}`
      : `/hospital/signup/${encodeURIComponent(hospital.facilityCode)}`;
    const tabKey = hospital.isAuthorizedForCurrentUser
      ? `hospital:dashboard:${hospital.facilityCode}`
      : `hospital:signup:${hospital.facilityCode}`;
    const opened = openWorkspaceInNewTab(targetUrl, tabKey);
    if (!opened) {
      setPopupBlocked({
        label: hospital.name.replace(/\s*\[DEMO\]/i, ''),
        url: targetUrl,
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#03111d] text-[#eaf7fc]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#17445b] bg-[#051828]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              onClick={(e) => {
                if (focusOpenerIfMatchesPath('/')) e.preventDefault();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1d546e] bg-[#082236] px-2.5 py-1.5 text-xs font-semibold text-[#cde3f0] transition hover:border-[#27e8f2] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </Link>
            <LifelineLogo size={34} />
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#27e8f2]">
                HAVEN · Multi-Hospital Directory
              </p>
              <h1 className="font-display text-base font-extrabold tracking-tight text-white sm:text-lg">
                Registered Receiving Hospitals
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {capturedAt ? (
              <span className="hidden rounded-lg border border-white/10 bg-[#041522] px-2.5 py-1 font-mono text-[10px] text-[#8db2c6] md:inline">
                Synced {formatIstDateTime(capturedAt)}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => void loadDirectory(undefined, true)}
              disabled={refreshing}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#1d546e] bg-[#082236] px-3 py-1.5 text-xs font-semibold text-[#cde3f0] transition hover:border-[#27e8f2] hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {/* Summary Strip */}
        <section className="flex flex-col gap-4 rounded-2xl border border-[#17445b] bg-[#061b2c] p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-xl font-bold text-white">Select a Hospital Facility Workspace</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9ebdce]">
              Every facility card loads live operational metadata, TRUSTNET verification posture, ED capacity freshness, and incoming referrals directly from PostgreSQL. Each facility has its own isolated HAVEN workspace and unique 3D exterior model.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:shrink-0">
            <div className="rounded-xl border border-[#17445b] bg-[#041522] px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-white">{counts.total}</p>
              <p className="text-[10px] uppercase tracking-wider text-[#82a7bc]">Registered</p>
            </div>
            <div className="rounded-xl border border-[#17445b] bg-[#041522] px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-emerald-300">{counts.operational}</p>
              <p className="text-[10px] uppercase tracking-wider text-[#82a7bc]">Operational</p>
            </div>
            <div className="rounded-xl border border-[#17445b] bg-[#041522] px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-amber-300">{counts.pendingReferrals}</p>
              <p className="text-[10px] uppercase tracking-wider text-[#82a7bc]">Pending Refs</p>
            </div>
            <div className="rounded-xl border border-[#17445b] bg-[#041522] px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-cyan-300">{counts.verified}</p>
              <p className="text-[10px] uppercase tracking-wider text-[#82a7bc]">Verified</p>
            </div>
          </div>
        </section>

        {popupBlocked ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-amber-500/12 px-4 py-2.5 text-xs text-amber-100"
          >
            <span>Popup blocked while opening {popupBlocked.label}. Click to open directly:</span>
            <Link
              to={popupBlocked.url}
              className="rounded-lg border border-amber-300/45 bg-amber-500/20 px-3 py-1 font-bold text-white hover:bg-amber-500/35"
            >
              Open {popupBlocked.label}
            </Link>
          </div>
        ) : null}

        {/* Search & Filters */}
        <section className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#82a7bc]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by hospital name, code (e.g. HOSP-GREEN-05), or type…"
              aria-label="Search registered hospitals"
              className="w-full rounded-xl border border-[#17445b] bg-[#061b2c] py-2 pr-3 pl-9 text-xs text-white placeholder-[#7398ad] outline-none focus:border-[#27e8f2]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter hospitals">
            {(
              [
                ['ALL', 'All Facilities'],
                ['OPERATIONAL', 'Operational'],
                ['PENDING_REFERRALS', 'Has Pending Referrals'],
                ['VERIFIED', 'Verified Current'],
                ['ATTENTION', 'Needs Attention'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  filter === id
                    ? 'border-[#27e8f2] bg-[#0c354f] text-white'
                    : 'border-[#17445b] bg-[#061b2c] text-[#9ebdce] hover:border-[#27e8f2]/45 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* States & Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-[420px] animate-pulse rounded-2xl border border-[#17445b] bg-[#061b2c]"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-2xl border border-rose-400/40 bg-rose-500/12 p-8 text-center text-xs text-rose-100"
          >
            <p className="font-bold text-white">Failed to load hospital directory</p>
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadDirectory()}
              className="cursor-pointer rounded-lg border border-rose-300/50 bg-rose-500/25 px-4 py-1.5 font-semibold text-white hover:bg-rose-500/40"
            >
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#17445b] bg-[#061b2c] p-10 text-center text-xs text-[#9ebdce]">
            <Building2 className="h-8 w-8 text-[#5c869e]" aria-hidden="true" />
            <p className="font-bold text-white">No hospitals match your filter</p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilter('ALL');
              }}
              className="mt-1 cursor-pointer rounded-lg border border-[#1d546e] bg-[#082236] px-3 py-1.5 font-semibold text-[#7ef2f7] hover:border-[#27e8f2]"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((hosp) => (
              <HospitalFacilityCard
                key={hosp.id}
                hospital={hosp}
                onOpenDashboard={handleOpenDashboard}
                onViewDetails={setDetailItem}
                onPreview3D={setPreview3D}
              />
            ))}
          </div>
        )}
      </main>

      {/* Interactive 3D Preview Modal (only ONE live WebGL context mounted on demand) */}
      {preview3D ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Interactive 3D model of ${preview3D.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setPreview3D(null)}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-[#27e8f2]/45 bg-[#041522] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreview3D(null)}
              aria-label="Close 3D preview"
              className="absolute top-3 right-3 z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#051828]/90 text-white hover:bg-[#0d3350]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <FacilityExterior3DViewer
              facilityCode={preview3D.facilityCode}
              facilityName={preview3D.name}
              operatingStatus={preview3D.operatingStatus}
            />
          </div>
        </div>
      ) : null}

      {/* Facility Details Modal */}
      {detailItem ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${detailItem.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setDetailItem(null)}
        >
          <div
            className="w-full max-w-xl space-y-4 rounded-2xl border border-[#1d546e] bg-[#061b2c] p-5 text-xs text-[#d6eaf5] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] font-bold text-[#27e8f2]">{detailItem.facilityCode}</p>
                <h2 className="text-lg font-bold text-white">
                  {detailItem.name.replace(/\s*\[DEMO\]/i, '')}
                </h2>
                <p className="text-[11px] text-[#8db2c6]">{detailItem.addressLine}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                aria-label="Close facility details"
                className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-[#a9c2d0] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-[#17445b] bg-[#041522] p-3">
                <p className="text-[10px] uppercase text-[#82a7bc]">TRUSTNET Verification</p>
                <p className="mt-1 flex items-center gap-1.5 font-bold text-white">
                  {detailItem.trustnetStatus === 'VERIFIED_CURRENT' ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  )}
                  {detailItem.trustnetStatus}
                </p>
              </div>
              <div className="rounded-xl border border-[#17445b] bg-[#041522] p-3">
                <p className="text-[10px] uppercase text-[#82a7bc]">Incoming Referrals</p>
                <p className="mt-1 flex items-center gap-1.5 font-bold text-white">
                  <Siren className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  {detailItem.referralsSummary.pending} pending · {detailItem.referralsSummary.total} total
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#82a7bc]">
                Registered Capabilities
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detailItem.capabilities.map((cap) => (
                  <span
                    key={cap.code}
                    className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                      cap.verificationState === 'VERIFIED_CURRENT'
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                        : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {cap.name} · {cap.verificationState}
                  </span>
                ))}
              </div>
            </div>

            {detailItem.demoEmail ? (
              <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-3">
                <p className="text-[10px] font-bold uppercase text-cyan-200">
                  Authorized Demo Login
                </p>
                <p className="mt-1 font-mono text-xs text-white">{detailItem.demoEmail}</p>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = detailItem;
                  setDetailItem(null);
                  setPreview3D(target);
                }}
                className="cursor-pointer rounded-xl border border-[#1d546e] bg-[#082236] px-3.5 py-2 text-xs font-semibold text-[#7ef2f7] hover:border-[#27e8f2]"
              >
                Open 3D Exterior
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailItem;
                  setDetailItem(null);
                  handleOpenDashboard(target);
                }}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-[#0e7490] to-[#1d4ed8] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
              >
                Open Hospital Dashboard
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
