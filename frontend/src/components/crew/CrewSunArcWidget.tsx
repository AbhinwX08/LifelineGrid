import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Sunrise, Sunset } from 'lucide-react';
import { SunArc, sunArcElevation, sunArcPhaseLabel, sunArcSkyAt } from '../ui/sun-arc';
import { computeSolarTimes } from './solar';

interface CrewSunArcWidgetProps {
  place: string | null;
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  timeZone: string;
  now: Date;
  istTime: string;
  istZone: string;
  istDate: string;
  variant?: 'dark' | 'light';
}

const MINI_W = 84;
const MINI_H = 38;
const MINI_HORIZON = 26;
const DAY = 1440;

function formatMinutes12h(minutes: number): string {
  const t = ((Math.round(minutes) % DAY) + DAY) % DAY;
  const h = Math.floor(t / 60);
  const mm = String(t % 60).padStart(2, '0');
  return `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

export function CrewSunArcWidget({
  place,
  latitude,
  longitude,
  timeZone,
  now,
  istTime,
  istZone,
  istDate,
  variant = 'dark',
}: CrewSunArcWidgetProps) {
  const isLight = variant === 'light';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, '');

  // Anchor NOAA calculation to current day + coords + timezone (recomputes once per minute, not every second)
  const minuteBucket = Math.floor(now.getTime() / 60_000);
  const solar = useMemo(
    () => computeSolarTimes(latitude, longitude, new Date(minuteBucket * 60_000), timeZone),
    [latitude, longitude, minuteBucket, timeZone]
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const resolvedPlace = place?.trim() || 'Active Location';

  const miniPath = useMemo(() => {
    if (!solar) return '';
    let d = '';
    for (let m = 0; m <= DAY; m += 40) {
      const e = sunArcElevation(m, solar.sunriseMinutes, solar.sunsetMinutes);
      const px = (m / DAY) * MINI_W;
      const py = MINI_HORIZON - (e > 0 ? e * 18 : e * 5);
      d += `${m ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    return d;
  }, [solar]);

  if (!solar) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border border-[#17445b] bg-[#0a2133] px-3 py-1.5">
        <div className="text-left leading-tight">
          <p className="font-mono text-xs font-bold text-[#eaf7fc] tabular-nums">
            {istTime} <span className="text-[10px] font-semibold text-[#38bfc4]">{istZone}</span>
          </p>
          <p className="text-[10px] text-[#91a7b6]">Solar times unavailable · {istDate}</p>
        </div>
      </div>
    );
  }

  const elev = sunArcElevation(solar.nowMinutes, solar.sunriseMinutes, solar.sunsetMinutes);
  const phase = sunArcPhaseLabel(elev);
  const skyTop = sunArcSkyAt(elev, 'top');
  const skyMid = sunArcSkyAt(elev, 'mid');
  const skyLow = sunArcSkyAt(elev, 'low');
  const sunColor = sunArcSkyAt(elev, 'sun');
  const seaColor = sunArcSkyAt(elev, 'near');
  const sunX = (solar.nowMinutes / DAY) * MINI_W;
  const sunY = MINI_HORIZON - (elev > 0 ? elev * 18 : elev * 5);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={
          isLight
            ? 'flex cursor-pointer items-center gap-2.5 rounded-full border border-[#cce6e0] bg-white/80 py-1 pr-3 pl-1.5 text-left shadow-xs transition-colors hover:border-[#077d73]/60 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#077d73]'
            : 'flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#17445b] bg-[#0a2133] py-1 pr-2.5 pl-1.5 text-left transition-colors hover:border-[#38bfc4]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bfc4]'
        }
      >
        {/* Compact live sky & sun-arc preview */}
        <svg
          viewBox={`0 0 ${MINI_W} ${MINI_H}`}
          className={`h-[34px] w-[74px] shrink-0 overflow-hidden ${
            isLight
              ? 'rounded-full border border-[#cce6e0]'
              : 'rounded-lg border border-white/10'
          }`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}ms`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={skyTop} />
              <stop offset="0.58" stopColor={skyMid} />
              <stop offset="1" stopColor={skyLow} />
            </linearGradient>
            <clipPath id={`${uid}mu`}>
              <rect width={MINI_W} height={MINI_HORIZON} />
            </clipPath>
          </defs>
          <rect width={MINI_W} height={MINI_HORIZON} fill={`url(#${uid}ms)`} />
          <path
            d={miniPath}
            fill="none"
            stroke="#fff"
            strokeOpacity={0.45}
            strokeWidth={1.1}
            strokeDasharray="1.2 2.4"
            strokeLinecap="round"
          />
          <g clipPath={`url(#${uid}mu)`}>
            <circle cx={sunX} cy={sunY} r={5.5} fill={sunColor} opacity={0.35} />
            <circle cx={sunX} cy={sunY} r={3} fill={sunColor} />
          </g>
          <rect y={MINI_HORIZON} width={MINI_W} height={MINI_H - MINI_HORIZON} fill={seaColor} />
          <line x1={0} y1={MINI_HORIZON} x2={MINI_W} y2={MINI_HORIZON} stroke="#fff" strokeOpacity={0.28} strokeWidth={0.7} />
          {elev <= 0 ? (
            <circle cx={sunX} cy={sunY} r={2.2} fill={sunColor} opacity={0.45} />
          ) : null}
        </svg>

        <div className="min-w-0 leading-tight">
          <span className="sr-only">
            Open interactive Sun Arc daylight timeline for {resolvedPlace}.{' '}
          </span>
          <p
            className={`font-mono text-xs leading-none font-bold tabular-nums ${
              isLight ? 'text-[#0e2a35]' : 'text-[#eaf7fc]'
            }`}
          >
            {istTime}{' '}
            <span
              className={`text-[10px] font-semibold ${
                isLight ? 'text-[#077d73]' : 'text-[#38bfc4]'
              }`}
            >
              {istZone}
            </span>
          </p>
          <p
            className={`mt-1 flex items-center gap-1.5 text-[10px] tabular-nums ${
              isLight ? 'text-[#52707a]' : 'text-[#91a7b6]'
            }`}
          >
            <span className={`font-semibold ${isLight ? 'text-[#1c4b56]' : 'text-[#b8dbe9]'}`}>
              {phase}
            </span>
            <span aria-hidden="true">·</span>
            <span className="hidden xl:inline">{istDate}</span>
            <span className="xl:hidden">{formatMinutes12h(solar.sunsetMinutes)}</span>
          </p>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
            isLight
              ? open
                ? 'rotate-180 text-[#077d73]'
                : 'text-[#52707a]'
              : open
                ? 'rotate-180 text-[#38bfc4]'
                : 'text-[#91a7b6]'
          }`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={`Daylight timeline for ${resolvedPlace}`}
          className="fixed inset-x-3 top-[68px] z-50 mx-auto w-auto max-w-[344px] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mx-0 sm:mt-2 sm:w-[340px]"
        >
          <div className="rounded-[24px] border border-[#1d546e]/80 bg-[#051828]/95 p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <SunArc
              place={resolvedPlace}
              sunrise={solar.sunriseMinutes}
              sunset={solar.sunsetMinutes}
              now={solar.nowMinutes}
              clock={12}
              className="max-w-none"
            />
            <div className="mt-2 flex items-center justify-between px-2 pb-1 font-mono text-[10px] text-[#91a7b6]">
              <span className="inline-flex items-center gap-1">
                <Sunrise className="h-3 w-3 text-[#ffd38f]" aria-hidden="true" />
                Rise {formatMinutes12h(solar.sunriseMinutes)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Sunset className="h-3 w-3 text-[#f0806c]" aria-hidden="true" />
                Set {formatMinutes12h(solar.sunsetMinutes)}
              </span>
            </div>
            <p className="px-2 pb-1 text-center text-[9.5px] text-[#7c99aa]">
              Drag sun to preview daylight · Real clock & mission timestamps unchanged
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
