import type { PerformanceCategory } from '../../services/ambulance-scoring.service';

interface AmbulanceScoreGaugeProps {
  score: number;
  category: PerformanceCategory;
  size?: number;
  dark?: boolean;
}

function palette(category: PerformanceCategory, dark: boolean) {
  switch (category) {
    case 'EXCELLENT':
      return {
        stroke: dark ? '#2dd4bf' : '#0f766e',
        track: dark ? 'rgba(45,212,191,0.18)' : 'rgba(15,118,110,0.14)',
        text: dark ? 'text-teal-200' : 'text-[#0b534d]',
        badge: dark
          ? 'border-teal-400/40 bg-teal-400/15 text-teal-200'
          : 'border-[#0f766e]/30 bg-[#e6f6f3] text-[#0b534d]',
      };
    case 'GOOD':
      return {
        stroke: dark ? '#38bdf8' : '#1d4ed8',
        track: dark ? 'rgba(56,189,248,0.18)' : 'rgba(29,78,216,0.14)',
        text: dark ? 'text-sky-200' : 'text-[#173f8f]',
        badge: dark
          ? 'border-sky-400/40 bg-sky-400/15 text-sky-200'
          : 'border-[#1d4ed8]/30 bg-[#e8f1fd] text-[#173f8f]',
      };
    case 'AVERAGE':
      return {
        stroke: dark ? '#fbbf24' : '#b45309',
        track: dark ? 'rgba(251,191,36,0.18)' : 'rgba(180,83,9,0.15)',
        text: dark ? 'text-amber-200' : 'text-[#92400e]',
        badge: dark
          ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
          : 'border-[#b45309]/30 bg-[#fef3e4] text-[#92400e]',
      };
    default:
      return {
        stroke: dark ? '#fb7185' : '#be123c',
        track: dark ? 'rgba(251,113,133,0.18)' : 'rgba(190,18,60,0.14)',
        text: dark ? 'text-rose-200' : 'text-[#9f1239]',
        badge: dark
          ? 'border-rose-400/40 bg-rose-400/15 text-rose-200'
          : 'border-[#be123c]/35 bg-[#fdebed] text-[#9f1239]',
      };
  }
}

export function getScoreCategoryBadgeClass(category: PerformanceCategory, dark = false): string {
  return palette(category, dark).badge;
}

export function AmbulanceScoreGauge({
  score,
  category,
  size = 54,
  dark = false,
}: AmbulanceScoreGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const colors = palette(category, dark);

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Overall performance score ${clamped} out of 100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.track}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <span className={`absolute font-mono text-[13px] font-extrabold leading-none ${colors.text}`}>
        {clamped}
      </span>
    </div>
  );
}
