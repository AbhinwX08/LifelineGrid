import { useEffect, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudOff,
  CloudRain,
  CloudSun,
  LogOut,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { fetchTricityWeather, type WeatherSnapshot } from '../../services/public-stats.service';
import { APP_TIMEZONE, formatIstClockParts, formatIstTime } from '../../utils/datetime';
import { CrewSunArcWidget } from './CrewSunArcWidget';
import { pickNearestWeather, wmoWeatherLabel } from './weatherHelpers';
import {
  fetchVehicleScoreDetailApi,
  type AmbulanceScoreDto,
} from '../../services/ambulance-scoring.service';
import { AmbulanceScoreBreakdownModal } from './AmbulanceScoreBreakdownModal';
import { getScoreCategoryBadgeClass } from './AmbulanceScoreGauge';

export type CrewConnectionLabel = 'Connected' | 'Reconnecting' | 'Offline' | 'Data unavailable';

interface CrewTopBarProps {
  connectionState: CrewConnectionLabel;
  crewName: string;
  crewEmail?: string | null;
  crewRole?: string | null;
  organizationName?: string | null;
  teamCode: string | null;
  vehicleCode: string | null;
  unreadNotifications: number;
  locationLat?: number | null;
  locationLng?: number | null;
  locationLabel?: string | null;
  hasMultipleWorkspaces: boolean;
  onRefresh: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AC';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function WeatherIcon({ code }: { code: number | null }) {
  if (code === 0 || code === 1) return <Sun className="h-4 w-4 text-[#ffd38f]" aria-hidden="true" />;
  if (code === 2) return <CloudSun className="h-4 w-4 text-[#ffd38f]" aria-hidden="true" />;
  if (code === 45 || code === 48) return <CloudFog className="h-4 w-4 text-[#a9c2d0]" aria-hidden="true" />;
  if (code !== null && code >= 51 && code <= 57) {
    return <CloudDrizzle className="h-4 w-4 text-[#38bdf8]" aria-hidden="true" />;
  }
  if (code !== null && ((code >= 61 && code <= 67) || (code >= 80 && code <= 82))) {
    return <CloudRain className="h-4 w-4 text-[#38bdf8]" aria-hidden="true" />;
  }
  if (code !== null && code >= 95) {
    return <CloudLightning className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />;
  }
  return <Cloud className="h-4 w-4 text-[#a9c2d0]" aria-hidden="true" />;
}

export function CrewTopBar({
  connectionState,
  crewName,
  crewEmail,
  crewRole,
  organizationName,
  teamCode,
  vehicleCode,
  unreadNotifications,
  locationLat,
  locationLng,
  locationLabel,
  hasMultipleWorkspaces,
  onRefresh,
  onOpenNotifications,
  onOpenSettings,
  onSignOut,
}: CrewTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [unitScore, setUnitScore] = useState<AmbulanceScoreDto | null>(null);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);

  useEffect(() => {
    if (!vehicleCode) return;
    const controller = new AbortController();
    fetchVehicleScoreDetailApi(vehicleCode, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setUnitScore(res.score);
      })
      .catch(() => {
        // Non-blocking topbar enhancement
      });
    return () => controller.abort();
  }, [vehicleCode]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const loadWeather = (force = false, signal?: AbortSignal) => {
    setWeatherLoading(true);
    setWeatherError(null);
    fetchTricityWeather(force, signal)
      .then((payload) => {
        if (signal?.aborted) return;
        const picked = pickNearestWeather(payload.locations ?? [], locationLat, locationLng);
        setWeather(picked);
        if (!picked) setWeatherError('No weather station data returned');
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setWeatherError(err instanceof Error ? err.message : 'Provider unreachable');
      })
      .finally(() => {
        if (!signal?.aborted) setWeatherLoading(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    loadWeather(false, controller.signal);
    const interval = window.setInterval(() => loadWeather(false), 10 * 60_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationLat, locationLng]);

  const { time: istTime, zone: istZone, date: istDate } = formatIstClockParts(now);

  const connClasses =
    connectionState === 'Connected'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : connectionState === 'Reconnecting'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';

  const cleanName = crewName.replace(/\s*\[DEMO\]/gi, '');

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-2.5 backdrop-blur-md xl:flex-nowrap lg:px-5">
      {/* Left: RELAY Vehicle Identity + Connection Status */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
            <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
              {vehicleCode ? `RELAY — ${vehicleCode}` : 'RELAY Crew Cockpit'}
            </h1>
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${connClasses}`}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connectionState === 'Connected'
                    ? 'bg-[#00c99a]'
                    : connectionState === 'Reconnecting'
                      ? 'bg-[#ffb547]'
                      : 'bg-[#ff4d61]'
                }`}
                aria-hidden="true"
              />
              <span>{connectionState}</span>
            </span>
          </div>
          <p className="max-w-[300px] truncate font-mono text-[10px] text-[#9eb8c7]">
            {[
              crewEmail,
              crewRole?.replaceAll('_', ' '),
              organizationName?.replace(/\s*\[DEMO\]/gi, ''),
            ]
              .filter(Boolean)
              .join(' · ') || 'Real-Time Guidance. Safer Care.'}
          </p>
        </div>

        <Link
          to="/relay/fleet"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#17445b] bg-[#0a2133] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#7ef2f7] no-underline hover:border-[#27e8f2]/60 hover:text-white"
        >
          Fleet
        </Link>

        {unitScore && vehicleCode ? (
          <button
            type="button"
            onClick={() => setScoreModalOpen(true)}
            data-testid="workspace-score-pill"
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition hover:brightness-110 ${getScoreCategoryBadgeClass(unitScore.performanceCategory, true)}`}
          >
            <span>Score {Math.round(unitScore.overallScore)}</span>
            <span className="opacity-80">· #{unitScore.fleetRank}/{unitScore.fleetTotal}</span>
          </button>
        ) : null}

        {scoreModalOpen && vehicleCode ? (
          <AmbulanceScoreBreakdownModal
            vehicleCode={vehicleCode}
            initialScore={unitScore}
            onClose={() => setScoreModalOpen(false)}
          />
        ) : null}
      </div>

      {/* Middle: Live Sun Arc (interactive daylight timeline) + Live Weather (Open-Meteo) */}
      <div className="order-3 flex w-full flex-wrap items-center gap-2 lg:order-none lg:w-auto lg:flex-nowrap lg:gap-2.5">
        <CrewSunArcWidget
          place={locationLabel ?? weather?.label ?? null}
          latitude={locationLat ?? weather?.latitude ?? null}
          longitude={locationLng ?? weather?.longitude ?? null}
          timeZone={weather?.timezone || APP_TIMEZONE}
          now={now}
          istTime={istTime}
          istZone={istZone}
          istDate={istDate}
        />

        <div className="relative">
          <button
            type="button"
            onClick={() => setWeatherOpen((p) => !p)}
            aria-expanded={weatherOpen}
            aria-label="Toggle weather details"
            className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#17445b] bg-[#0a2133] px-3 py-1.5 text-left transition-colors hover:border-[#38bfc4]/60"
          >
            {weather && !weatherError ? (
              <>
                <WeatherIcon code={weather.weatherCode} />
                <div className="leading-tight">
                  <p className="font-mono text-xs font-bold text-[#eaf7fc] tabular-nums">
                    {Math.round(weather.temperatureC)}°C{' '}
                    <span className="font-sans text-[10.5px] font-medium text-[#a9c2d0]">
                      · {wmoWeatherLabel(weather.weatherCode)}
                    </span>
                  </p>
                  <p className="font-mono text-[9.5px] text-[#91a7b6]">
                    Wind {weather.windSpeedKph ?? '—'} km/h · RH {weather.relativeHumidityPct ?? '—'}%
                  </p>
                </div>
                <ChevronDown className="h-3 w-3 text-[#91a7b6]" aria-hidden="true" />
              </>
            ) : weatherLoading ? (
              <span className="text-[11px] text-[#91a7b6]">Loading weather…</span>
            ) : (
              <>
                <CloudOff className="h-3.5 w-3.5 shrink-0 text-[#91a7b6]" aria-hidden="true" />
                <span className="text-[11px] text-[#91a7b6]">Weather unavailable</span>
              </>
            )}
          </button>

          {weatherOpen ? (
            <div className="absolute top-full left-0 z-40 mt-2 w-64 rounded-xl border border-[#17445b] bg-[#061a2b] p-3 text-xs shadow-2xl sm:left-auto sm:right-0">
              <div className="flex items-center justify-between gap-2 border-b border-[#17445b]/70 pb-2">
                <span className="font-display font-bold text-[#eaf7fc]">
                  {weather ? weather.label : 'Regional Weather'}
                </span>
                <button
                  type="button"
                  onClick={() => loadWeather(true)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#17445b] px-2 py-0.5 font-mono text-[10px] text-[#7ef2f7] hover:border-[#38bfc4]"
                >
                  <RefreshCw className={`h-2.5 w-2.5 ${weatherLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Retry
                </button>
              </div>
              {weather ? (
                <dl className="mt-2 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <dt className="text-[#91a7b6]">Condition</dt>
                    <dd className="font-semibold text-[#eaf7fc]">{wmoWeatherLabel(weather.weatherCode)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#91a7b6]">Temperature</dt>
                    <dd className="font-mono text-[#eaf7fc]">{weather.temperatureC.toFixed(1)}°C</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#91a7b6]">Precipitation</dt>
                    <dd className="font-mono text-[#eaf7fc]">{weather.precipitationMm ?? 0} mm</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#91a7b6]">Wind</dt>
                    <dd className="font-mono text-[#eaf7fc]">{weather.windSpeedKph ?? '—'} km/h</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#91a7b6]">Updated</dt>
                    <dd className="font-mono text-[#91a7b6]">{formatIstTime(weather.fetchedAt)}</dd>
                  </div>
                  <p className="mt-1.5 border-t border-[#17445b]/60 pt-1.5 font-mono text-[9.5px] text-[#91a7b6]">
                    Source: Open-Meteo (CC BY 4.0){weather.isStaleFallback ? ' · Cached fallback' : ''}
                  </p>
                </dl>
              ) : (
                <p className="mt-2 text-[11px] text-[#ff9aa6]">
                  {weatherError ?? 'Weather data unavailable.'}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Right: Refresh + Notifications + Crew Profile */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh crew workspace"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#0a2133] text-[#a9c2d0] hover:border-[#38bfc4]/60 hover:text-[#38bfc4]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onOpenSettings();
          }}
          aria-label="Open ambulance crew settings"
          title="Settings"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#0a2133] text-[#a9c2d0] transition-colors hover:border-[#38bfc4]/60 hover:text-[#38bfc4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label={`Open notifications (${unreadNotifications} unread)`}
          className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#0a2133] text-[#a9c2d0] hover:border-[#38bfc4]/60 hover:text-[#38bfc4]"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unreadNotifications > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#e11d48] px-1 font-mono text-[9px] font-bold text-white">
              {unreadNotifications > 99 ? '99+' : unreadNotifications}
            </span>
          ) : null}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Crew profile menu"
            aria-expanded={menuOpen}
            className="flex cursor-pointer items-center gap-2 rounded-full border border-[#17445b] bg-[#0a2133] py-1 pr-2.5 pl-1 hover:border-[#38bfc4]/55"
          >
            <span className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-[#38bfc4]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]">
              {getInitials(cleanName)}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[120px] truncate text-xs font-bold text-[#eaf7fc]">
                {teamCode ?? cleanName}
              </span>
              <span className="block font-mono text-[10px] text-[#38bfc4]">
                {vehicleCode ?? 'Unassigned'}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#91a7b6]" aria-hidden="true" />
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-[#17445b] bg-[#061a2b] p-2 shadow-2xl">
              <p className="truncate px-2 py-1 text-xs font-bold text-[#eaf7fc]">{cleanName}</p>
              <p className="px-2 pb-2 font-mono text-[10px] text-[#91a7b6]">
                AMBULANCE_CREW · {vehicleCode ?? 'No unit'}
              </p>
              {hasMultipleWorkspaces ? (
                <Link
                  to="/select-workspace"
                  onClick={() => setMenuOpen(false)}
                  className="mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#7ef2d4] no-underline hover:bg-[#00c99a]/15"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Switch Workspace</span>
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#ff9aa6] hover:bg-[#ff4d61]/15"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
