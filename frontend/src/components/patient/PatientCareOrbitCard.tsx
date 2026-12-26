import {
  Building2,
  CalendarClock,
  FileText,
  Pill,
  Users,
} from 'lucide-react';
import type { PatientSectionId } from './PatientSidebar';

interface PatientCareOrbitCardProps {
  patientName: string;
  onNavigate: (section: PatientSectionId) => void;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

const ORBIT_NODES: ReadonlyArray<{
  key: string;
  label: string;
  target: PatientSectionId;
  icon: typeof Building2;
  pos: string;
  lineX2: number;
  lineY2: number;
}> = [
  { key: 'hospitals', label: 'Hospitals', target: 'hospitals', icon: Building2, pos: 'top-[4%] left-1/2 -translate-x-1/2', lineX2: 150, lineY2: 40 },
  { key: 'records', label: 'Health Records', target: 'records', icon: FileText, pos: 'top-[32%] left-[4%]', lineX2: 52, lineY2: 96 },
  { key: 'contacts', label: 'Emergency Contacts', target: 'contacts', icon: Users, pos: 'top-[32%] right-[4%]', lineX2: 248, lineY2: 96 },
  { key: 'medications', label: 'Medications', target: 'records', icon: Pill, pos: 'bottom-[4%] left-[18%]', lineX2: 88, lineY2: 192 },
  { key: 'appointments', label: 'Appointments', target: 'records', icon: CalendarClock, pos: 'bottom-[4%] right-[18%]', lineX2: 212, lineY2: 192 },
];

export function PatientCareOrbitCard({ patientName, onNavigate }: PatientCareOrbitCardProps) {
  return (
    <section className="lg-patient-orbit-card flex flex-col p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-[#102533]">Your Care Orbit</h3>
      </div>

      {/* Desktop / Tablet Radial Diagram */}
      <div className="relative mx-auto mt-2 hidden h-[228px] w-full max-w-[300px] sm:block">
        <svg
          viewBox="0 0 300 228"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <circle cx="150" cy="118" r="76" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.5" />
          <circle cx="150" cy="118" r="46" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.55)" strokeWidth="1" />
          {ORBIT_NODES.map((n) => (
            <line
              key={n.key}
              x1="150"
              y1="118"
              x2={n.lineX2}
              y2={n.lineY2}
              stroke="rgba(7, 125, 115, 0.35)"
              strokeWidth="1.6"
            />
          ))}
        </svg>

        {/* Center Patient Node */}
        <div className="absolute top-[118px] left-1/2 flex h-[62px] w-[62px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-[#077d73] to-[#102b38] font-display text-sm font-extrabold text-white shadow-[0_0_24px_rgba(0,169,157,0.45)]">
          {getInitials(patientName)}
        </div>

        {/* Connected Radial Nodes */}
        {ORBIT_NODES.map(({ key, label, target, icon: Icon, pos }) => (
          <button
            key={key}
            type="button"
            onClick={() => onNavigate(target)}
            className={`group absolute flex w-[84px] cursor-pointer flex-col items-center gap-1 text-center ${pos}`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white bg-gradient-to-br from-[#0b9e93] to-[#077d73] text-white shadow-md transition-transform group-hover:scale-105">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[10px] leading-tight font-bold text-[#102533]">{label}</span>
          </button>
        ))}
      </div>

      {/* Compact Mobile Grid (375px safe, zero overlap) */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:hidden">
        {ORBIT_NODES.map(({ key, label, target, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onNavigate(target)}
            className="flex cursor-pointer items-center gap-2 rounded-2xl border border-white/85 bg-white/75 p-2.5 text-left text-xs font-semibold text-[#102533]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#077d73] text-white">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="leading-tight">{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
