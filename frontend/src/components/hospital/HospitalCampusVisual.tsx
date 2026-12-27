import { useState } from 'react';
import { CheckCircle2, ChevronRight, Layers } from 'lucide-react';
import { formatIstTime } from '../../utils/datetime';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';

interface HospitalCampusVisualProps {
  hospitalName: string;
  operatingStatus: string;
  capturedAt: string | null;
  departments: HospitalDepartmentCapacity[];
}

const FLOORS = [
  { id: 'rooftop', label: 'Rooftop', summary: 'Helipad & facility HVAC schematic zone (no live sensor feed).' },
  { id: 'f3', label: '3rd Floor', summary: 'Specialty wards & step-down units (schematic grouping).' },
  { id: 'f2', label: '2nd Floor', summary: 'ICU & critical care schematic zone.' },
  { id: 'f1', label: '1st Floor', summary: 'Operating suites, diagnostics & radiology schematic zone.' },
  { id: 'ground', label: 'Ground Floor', summary: 'Emergency Department entrance, ambulance bay & triage.' },
] as const;

export function HospitalCampusVisual({
  hospitalName,
  operatingStatus,
  capturedAt,
  departments,
}: HospitalCampusVisualProps) {
  const [selectedFloor, setSelectedFloor] = useState<string>('ground');
  const [mode, setMode] = useState<'overview' | 'floor' | 'detail'>('overview');

  const floorObj = FLOORS.find((f) => f.id === selectedFloor) ?? FLOORS[4];
  const isOp = operatingStatus === 'OPERATIONAL';

  return (
    <section className="lg-hosp-panel-glow relative flex min-h-[380px] flex-col overflow-hidden bg-[#03111d]">
      {/* Dark-graded Isometric Campus Illustration (reused existing asset, clearly labeled schematic) */}
      <img
        src="/assets/patient/hero-hospital.jpg"
        alt={`${hospitalName} schematic campus visualization`}
        className="lg-hosp-campus-grade pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(0,213,232,0.12)_0%,rgba(3,17,29,0.72)_90%)]"
      />

      {/* Top Overlay Badges */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 p-4">
        {/* Left: Floor Selector Matching Reference */}
        <div className="w-[152px] rounded-2xl border border-[#17445b] bg-[#061a2b]/88 p-2.5 backdrop-blur-md">
          <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-bold text-[#a9c2d0]">
            <Layers className="h-3 w-3 text-[#27e8f2]" aria-hidden="true" />
            <span>Select Floor</span>
          </p>
          <div className="space-y-1">
            {FLOORS.map((f) => {
              const active = selectedFloor === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSelectedFloor(f.id);
                    setMode('floor');
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#077d73] text-white shadow-sm'
                      : 'text-[#d4e7f0] hover:bg-[#0d2b40]'
                  }`}
                >
                  <span>{f.label}</span>
                  {active ? <ChevronRight className="h-3 w-3" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Hospital Status Overlay */}
        <div className="rounded-2xl border border-[#17445b] bg-[#061a2b]/88 px-3.5 py-2.5 backdrop-blur-md">
          <p className="text-[10px] font-bold tracking-wider text-[#96b3c4] uppercase">
            Hospital Status
          </p>
          <p className={`mt-1 flex items-center gap-1.5 text-xs font-bold ${isOp ? 'text-[#7ef2d4]' : 'text-[#ffd38f]'}`}>
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{operatingStatus.replaceAll('_', ' ')}</span>
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#96b3c4]">
            {capturedAt ? `Updated ${formatIstTime(capturedAt)}` : 'Schematic Preview'}
          </p>
        </div>
      </div>

      {/* Center / Bottom Mode Panel */}
      <div className="relative z-10 mt-auto flex flex-col gap-3 p-4">
        {mode !== 'overview' ? (
          <div className="max-w-lg rounded-2xl border border-[#27e8f2]/40 bg-[#061a2b]/92 p-3.5 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <p className="font-display text-xs font-bold text-[#27e8f2]">
                {floorObj.label} — Schematic View
              </p>
              <span className="rounded-full bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                SCHEMATIC ONLY
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#d4e7f0]">{floorObj.summary}</p>
            {mode === 'detail' && departments.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {departments.map((d) => (
                  <span
                    key={d.department_id}
                    className="rounded-full border border-[#17445b] bg-[#092337] px-2 py-0.5 text-[10px] text-[#eaf7fc]"
                  >
                    {d.display_name}
                    {d.available_beds !== null ? ` (${d.available_beds}/${d.total_beds})` : ''}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full border border-[#ffb547]/45 bg-[#061a2b]/88 px-2.5 py-1 font-mono text-[9px] font-bold text-[#ffd38f]">
            SCHEMATIC VISUAL • NOT A LIVE 3D MODEL
          </span>

          <div className="inline-flex rounded-full border border-[#17445b] bg-[#061a2b]/92 p-1 backdrop-blur-md">
            {(['overview', 'floor', 'detail'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[10px] font-bold capitalize transition-colors ${
                  mode === m ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-white'
                }`}
              >
                {m === 'floor' ? 'Floor View' : m === 'detail' ? 'Detailed' : 'Overview'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
