import { Activity, Droplets, Gauge, HeartPulse, Thermometer, Wind } from 'lucide-react';

export function CrewBodyAndVitalsPanel() {
  return (
    <section className="lg-crew-panel grid min-w-0 gap-3 p-4 sm:grid-cols-[minmax(130px,0.9fr)_minmax(150px,1.1fr)]">
      {/* Neutral human-body outline — strictly NO diagnostic markers or fabricated highlights */}
      <div className="flex flex-col items-center justify-between">
        <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2 py-0.5 text-center font-mono text-[9px] font-bold text-[#a9c2d0]">
          NEUTRAL OUTLINE
        </span>

        <div className="flex flex-1 items-center justify-center py-2">
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 bottom-1 h-8 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,213,232,0.34)_0%,transparent_72%)]"
            />
            <svg
              viewBox="0 0 180 260"
              className="relative h-[224px] w-auto max-w-full sm:h-[250px]"
              role="img"
              aria-label="Neutral human body outline information display with no diagnostic markers"
            >
            <defs>
              <linearGradient id="crewBodyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(39,232,242,0.24)" />
                <stop offset="100%" stopColor="rgba(0,119,145,0.08)" />
              </linearGradient>
            </defs>

            {/* Hologram base rings */}
            <ellipse cx="90" cy="244" rx="54" ry="8" fill="none" stroke="rgba(39,232,242,0.42)" strokeWidth="1.2" />
            <ellipse cx="90" cy="244" rx="34" ry="5" fill="rgba(0,213,232,0.16)" stroke="rgba(39,232,242,0.65)" strokeWidth="1.1" />

            {/* Neutral body silhouette — zero red highlights or inferred injury */}
            <circle cx="90" cy="30" r="16" fill="url(#crewBodyFill)" stroke="#27e8f2" strokeWidth="1.4" />
            <path
              d="M81 46h18l6 10 21 8c6 2 10 8 10 15l-4 58c-.5 5-4 8-8 8-3 0-6-3-6-7l2-50-7-2v12l-5 130c0 6-5 11-11 11-5 0-9-4-9-9l-3-72h-4l-3 72c0 5-4 9-9 9-6 0-11-5-11-11l-5-130V86l-7 2 2 50c0 4-3 7-6 7-4 0-7.5-3-8-8l-4-58c0-7 4-13 10-15l21-8 6-10Z"
              fill="url(#crewBodyFill)"
              stroke="#27e8f2"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
          </div>
        </div>

        <p className="text-center font-mono text-[9px] text-[#96b3c4]">
          No diagnostic markers loaded
        </p>
      </div>

      {/* Vital Signs — strictly honest unavailable state */}
      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Vital Signs</h2>
          </div>
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            Offline
          </span>
        </div>

        <p className="mt-2 rounded-lg border border-dashed border-[#17445b] bg-[#061a2b]/80 px-2.5 py-1.5 text-[10px] font-medium text-[#a9c2d0]">
          Live device data unavailable
        </p>

        <ul className="mt-2.5 flex-1 space-y-2">
          {[
            { label: 'Heart Rate', unit: 'bpm', icon: HeartPulse, color: '#ff7888' },
            { label: 'SpO₂', unit: '%', icon: Droplets, color: '#38e8ff' },
            { label: 'Temp', unit: '°C', icon: Thermometer, color: '#7ef2d4' },
            { label: 'BP', unit: 'mmHg', icon: Gauge, color: '#c4b5fd' },
            { label: 'Resp. Rate', unit: '/min', icon: Wind, color: '#a9c2d0' },
          ].map(({ label, unit, icon: Icon, color }) => (
            <li
              key={label}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/90 px-2.5 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden="true" />
                <div className="min-w-0 leading-tight">
                  <p className="font-mono text-sm font-bold text-[#eaf7fc]">
                    — <span className="text-[10px] font-normal text-[#96b3c4]">{unit}</span>
                  </p>
                  <p className="text-[9px] text-[#96b3c4]">{label}</p>
                </div>
              </div>
              <svg viewBox="0 0 48 14" className="h-3.5 w-12 shrink-0" aria-hidden="true">
                <line
                  x1="0"
                  y1="7"
                  x2="48"
                  y2="7"
                  stroke="#2a556e"
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                />
              </svg>
            </li>
          ))}
        </ul>

        <p className="mt-2 text-center font-mono text-[9px] text-[#96b3c4]">
          Dashed line is decorative · No monitor connected
        </p>
      </div>
    </section>
  );
}
