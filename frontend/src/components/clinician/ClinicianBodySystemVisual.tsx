import { useState } from 'react';
import {
  Activity,
  Bone,
  Brain,
  Droplets,
  Dumbbell,
  HeartPulse,
  MapPin,
  Wind,
} from 'lucide-react';

type BodySystemId =
  | 'cardiac'
  | 'respiratory'
  | 'digestive'
  | 'nervous'
  | 'skeletal'
  | 'muscular'
  | 'circulatory';

interface BodySystemDef {
  id: BodySystemId;
  label: string;
  icon: typeof HeartPulse;
  color: string;
  referenceTitle: string;
  referenceNote: string;
}

const BODY_SYSTEMS: readonly BodySystemDef[] = [
  {
    id: 'cardiac',
    label: 'Cardiac',
    icon: HeartPulse,
    color: '#ff6b7a',
    referenceTitle: 'Cardiovascular Reference',
    referenceNote: 'Schematic only. Connect an ECG or cardiac monitor before reviewing rhythm or rate.',
  },
  {
    id: 'respiratory',
    label: 'Respiratory',
    icon: Wind,
    color: '#38e8ff',
    referenceTitle: 'Pulmonary Reference',
    referenceNote: 'Schematic only. Verify airway status and SpO₂ directly with the bedside or crew team.',
  },
  {
    id: 'digestive',
    label: 'Digestive',
    icon: Activity,
    color: '#f5b041',
    referenceTitle: 'Gastrointestinal Reference',
    referenceNote: 'Schematic only. No abdominal imaging or lab values are loaded in this workspace.',
  },
  {
    id: 'nervous',
    label: 'Nervous',
    icon: Brain,
    color: '#b794ff',
    referenceTitle: 'Neurological Reference',
    referenceNote: 'Schematic only. Confirm GCS or neuro exam directly from authorized clinician notes.',
  },
  {
    id: 'skeletal',
    label: 'Skeletal',
    icon: Bone,
    color: '#d8eef8',
    referenceTitle: 'Musculoskeletal Frame',
    referenceNote: 'Schematic only. No X-ray, CT, or fracture findings are linked in this deployment.',
  },
  {
    id: 'muscular',
    label: 'Muscular',
    icon: Dumbbell,
    color: '#4de1b8',
    referenceTitle: 'Soft Tissue Reference',
    referenceNote: 'Schematic only. Document trauma mechanism inside care-team referral notes.',
  },
  {
    id: 'circulatory',
    label: 'Circulatory',
    icon: Droplets,
    color: '#5ca9ff',
    referenceTitle: 'Vascular Reference',
    referenceNote: 'Schematic only. Confirm blood pressure and perfusion from live bedside records.',
  },
];

interface ClinicianBodySystemVisualProps {
  hospitalName: string | null;
  locationLabel: string | null;
}

export function ClinicianBodySystemVisual({
  hospitalName,
  locationLabel,
}: ClinicianBodySystemVisualProps) {
  const [selected, setSelected] = useState<BodySystemId>('cardiac');
  const activeDef = BODY_SYSTEMS.find((s) => s.id === selected) ?? BODY_SYSTEMS[0]!;

  return (
    <section className="lg-clin-panel relative flex min-w-0 flex-col justify-between overflow-hidden p-4">
      {/* Educational non-diagnostic disclaimer badge */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-xs font-bold text-[#eaf7fc]">
          Body System Reference
        </span>
        <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#ffd38f]">
          EDUCATIONAL SCHEMATIC • NOT DIAGNOSTIC
        </span>
      </div>

      {/* Main schematic row: left selector pills + center SVG figure + right reference callout */}
      <div className="relative grid min-w-0 flex-1 items-center gap-3 sm:grid-cols-[124px_minmax(0,1fr)] 2xl:grid-cols-[124px_minmax(140px,1fr)_154px]">
        {/* Left system selector pills */}
        <div className="flex flex-wrap gap-1.5 sm:flex-col" role="tablist" aria-label="Body system reference selector">
          {BODY_SYSTEMS.map(({ id, label, icon: Icon, color }) => {
            const active = selected === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelected(id)}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-all ${
                  active
                    ? 'border-[#27e8f2]/70 bg-[#00d5e8]/20 text-[#eaf7fc] shadow-[0_0_14px_-6px_rgba(0,213,232,0.75)]'
                    : 'border-[#17445b]/80 bg-[#071f31]/80 text-[#a9c2d0] hover:border-[#27e8f2]/40 hover:text-[#eaf7fc]'
                }`}
              >
                <Icon
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: active ? color : '#96b3c4' }}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Center inline SVG human body schematic (interactive visual highlight only) */}
        <div className="relative flex items-center justify-center py-1">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 bottom-0 h-14 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,213,232,0.28)_0%,transparent_70%)]"
          />
          <svg
            viewBox="0 0 180 260"
            className="h-[220px] w-auto max-w-full sm:h-[248px]"
            role="img"
            aria-label={`Educational anatomical schematic highlighting ${activeDef.label} system. Not a patient diagnostic scan.`}
          >
            <defs>
              <linearGradient id="bodyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(39,232,242,0.3)" />
                <stop offset="100%" stopColor="rgba(0,119,145,0.12)" />
              </linearGradient>
              <filter id="organGlow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Concentric hologram platform rings */}
            <ellipse cx="90" cy="244" rx="56" ry="9" fill="none" stroke="rgba(39,232,242,0.42)" strokeWidth="1.2" />
            <ellipse cx="90" cy="244" rx="38" ry="6" fill="rgba(0,213,232,0.16)" stroke="rgba(39,232,242,0.65)" strokeWidth="1.2" />

            {/* Stylized human silhouette */}
            <circle cx="90" cy="30" r="16" fill="url(#bodyFill)" stroke="#27e8f2" strokeWidth="1.4" />
            <path
              d="M81 46h18l6 10 21 8c6 2 10 8 10 15l-4 58c-.5 5-4 8-8 8-3 0-6-3-6-7l2-50-7-2v12l-5 130c0 6-5 11-11 11-5 0-9-4-9-9l-3-72h-4l-3 72c0 5-4 9-9 9-6 0-11-5-11-11l-5-130V86l-7 2 2 50c0 4-3 7-6 7-4 0-7.5-3-8-8l-4-58c0-7 4-13 10-15l21-8 6-10Z"
              fill="url(#bodyFill)"
              stroke="#27e8f2"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />

            {/* Skeletal spine & rib guides */}
            <line
              x1="90"
              y1="48"
              x2="90"
              y2="132"
              stroke={selected === 'skeletal' ? '#ffffff' : 'rgba(180,235,250,0.35)'}
              strokeWidth={selected === 'skeletal' ? 3.2 : 1.5}
              filter={selected === 'skeletal' ? 'url(#organGlow)' : undefined}
            />
            {[68, 78, 88, 98].map((y) => (
              <path
                key={y}
                d={`M72 ${y} Q90 ${y + 6} 108 ${y}`}
                fill="none"
                stroke={selected === 'skeletal' ? '#e8f7ff' : 'rgba(160,225,245,0.28)'}
                strokeWidth={selected === 'skeletal' ? 2.4 : 1.2}
              />
            ))}

            {/* Circulatory network lines */}
            <path
              d="M90 50v42m0 0-18 46m18-46 18 46m-18-46v40m0 0-10 72m10-72 10 72"
              fill="none"
              stroke={selected === 'circulatory' ? '#5ca9ff' : 'rgba(92,169,255,0.25)'}
              strokeWidth={selected === 'circulatory' ? 2.5 : 1.1}
              filter={selected === 'circulatory' ? 'url(#organGlow)' : undefined}
            />

            {/* Nervous system (brain + spinal glow) */}
            <ellipse
              cx="90"
              cy="28"
              rx="10"
              ry="8"
              fill={selected === 'nervous' ? 'rgba(183,148,255,0.85)' : 'rgba(183,148,255,0.22)'}
              filter={selected === 'nervous' ? 'url(#organGlow)' : undefined}
            />
            {selected === 'nervous' ? (
              <path
                d="M90 36v96m0-76-22 20m22-20 22 20"
                stroke="#d6bcfa"
                strokeWidth="2.2"
                fill="none"
                filter="url(#organGlow)"
              />
            ) : null}

            {/* Lungs (respiratory) */}
            <ellipse
              cx="79"
              cy="80"
              rx="9"
              ry="14"
              fill={selected === 'respiratory' ? 'rgba(56,232,255,0.82)' : 'rgba(56,232,255,0.18)'}
              filter={selected === 'respiratory' ? 'url(#organGlow)' : undefined}
            />
            <ellipse
              cx="101"
              cy="80"
              rx="9"
              ry="14"
              fill={selected === 'respiratory' ? 'rgba(56,232,255,0.82)' : 'rgba(56,232,255,0.18)'}
              filter={selected === 'respiratory' ? 'url(#organGlow)' : undefined}
            />

            {/* Heart (cardiac) */}
            <circle
              cx="93"
              cy="82"
              r={selected === 'cardiac' ? 8.5 : 6}
              fill={selected === 'cardiac' ? '#ff4d61' : 'rgba(255,107,122,0.45)'}
              filter={selected === 'cardiac' ? 'url(#organGlow)' : undefined}
            />

            {/* Digestive region */}
            <path
              d="M80 105c0 10 20 8 20 18s-18 12-18 18"
              fill="none"
              stroke={selected === 'digestive' ? '#f5b041' : 'rgba(245,176,65,0.28)'}
              strokeWidth={selected === 'digestive' ? 5.5 : 2.5}
              strokeLinecap="round"
              filter={selected === 'digestive' ? 'url(#organGlow)' : undefined}
            />

            {/* Muscular highlight */}
            {selected === 'muscular' ? (
              <>
                <rect x="64" y="64" width="10" height="32" rx="5" fill="rgba(77,225,184,0.72)" filter="url(#organGlow)" />
                <rect x="106" y="64" width="10" height="32" rx="5" fill="rgba(77,225,184,0.72)" filter="url(#organGlow)" />
                <rect x="74" y="142" width="12" height="44" rx="6" fill="rgba(77,225,184,0.68)" filter="url(#organGlow)" />
                <rect x="94" y="142" width="12" height="44" rx="6" fill="rgba(77,225,184,0.68)" filter="url(#organGlow)" />
              </>
            ) : null}
          </svg>
        </div>

        {/* Right callout card — spans below schematic until 2xl so nothing clips at 1280px */}
        <div className="rounded-xl border border-[#27e8f2]/30 bg-[#061b2d]/90 p-3 sm:col-span-2 2xl:col-span-1">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: activeDef.color }}
              aria-hidden="true"
            />
            <p className="font-display text-xs font-bold text-[#eaf7fc]">
              {activeDef.label}
            </p>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-[#7ef2d4]">
            {activeDef.referenceTitle}
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#b9d2df]">
            {activeDef.referenceNote}
          </p>
          <p className="mt-2 font-mono text-[9px] uppercase tracking-wider text-[#96b3c4]">
            No diagnostic readings loaded
          </p>
        </div>
      </div>

      {/* Subtle dark-graded hospital campus anchor strip */}
      <div className="relative mt-3 h-24 overflow-hidden rounded-xl border border-[#17445b]/80 sm:h-28">
        <img
          src="/assets/patient/hero-hospital.jpg"
          alt="Receiving hospital campus reference illustration"
          className="lg-clin-campus-grade h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#041320]/90 via-[#041320]/45 to-[#041320]/85"
        />
        <div className="absolute inset-x-3 bottom-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#27e8f2]/40 bg-[#061b2c]/90 px-2.5 py-1.5 backdrop-blur-sm">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            <div className="leading-tight">
              <p className="text-[9px] font-semibold uppercase tracking-wide text-[#96b3c4]">
                Facility Context
              </p>
              <p className="max-w-[190px] truncate text-[11px] font-bold text-[#eaf7fc]">
                {hospitalName
                  ? hospitalName.replace(/\s*\[DEMO\]/gi, '')
                  : locationLabel ?? 'No facility linked'}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[#17445b] bg-[#061a2b]/85 px-2.5 py-0.5 font-mono text-[9px] text-[#96b3c4]">
            ILLUSTRATIVE CAMPUS GRAPHIC
          </span>
        </div>
      </div>
    </section>
  );
}
