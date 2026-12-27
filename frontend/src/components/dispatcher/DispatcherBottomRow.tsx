import { ArrowRight, Check, ShieldCheck, Siren, Truck } from 'lucide-react';
import { formatIstDateTimeSeconds } from '../../utils/datetime';
import type { MapAmbulance, MapMission } from '../../services/command-centre.service';
import type { TrustnetResourceItem } from '../../services/trustnet.service';

interface DispatcherBottomRowProps {
  ambulances: MapAmbulance[];
  selectedMission: MapMission | null;
  trustnetResources: TrustnetResourceItem[];
  onOpenFleet: () => void;
}

const JOURNEY_STEPS = [
  { key: 'received', label: 'Request Received' },
  { key: 'dispatch', label: 'Dispatch' },
  { key: 'en_route', label: 'En Route' },
  { key: 'on_scene', label: 'On Scene' },
  { key: 'handover', label: 'Handover' },
] as const;

function journeyStageIndex(stage?: string): number {
  if (!stage) return -1;
  switch (stage) {
    case 'CREATED':
    case 'AWAITING_ALLOCATION':
    case 'RESOURCE_RECOMMENDED':
      return 0;
    case 'RESOURCE_ASSIGNED':
    case 'CREW_ACKNOWLEDGED':
      return 1;
    case 'EN_ROUTE_TO_PATIENT':
    case 'EN_ROUTE_TO_HOSPITAL':
      return 2;
    case 'ON_SCENE':
    case 'PATIENT_CONTACT_CONFIRMED':
    case 'TRANSPORT_DECISION_RECORDED':
    case 'ARRIVED_AT_HOSPITAL':
      return 3;
    case 'HANDOVER_IN_PROGRESS':
    case 'HANDOVER_COMPLETED':
    case 'MISSION_COMPLETED':
      return 4;
    default:
      return 0;
  }
}

export function DispatcherBottomRow({
  ambulances,
  selectedMission,
  trustnetResources,
  onOpenFleet,
}: DispatcherBottomRowProps) {
  // Real reconciled fleet counts
  const total = ambulances.length;
  const available = ambulances.filter((a) => a.operationalStatus === 'AVAILABLE').length;
  const enRoute = ambulances.filter((a) =>
    ['EN_ROUTE', 'ASSIGNED', 'TRANSPORTING', 'ON_MISSION'].includes(a.operationalStatus)
  ).length;
  const suspended = ambulances.filter((a) =>
    ['SUSPENDED', 'OUT_OF_SERVICE', 'MAINTENANCE'].includes(a.operationalStatus)
  ).length;
  const other = Math.max(0, total - available - enRoute - suspended);

  const availPct = total > 0 ? Math.round((available / total) * 100) : 0;
  const radius = 32;
  const circ = 2 * Math.PI * radius;
  const dash = (availPct / 100) * circ;

  const activeIdx = journeyStageIndex(selectedMission?.canonicalStage);

  // Match real TRUSTNET passport for assigned ambulance (or first verified/tracked resource)
  const matchedPassport =
    (selectedMission?.assignedAmbulanceCode
      ? trustnetResources.find((r) => r.resource_code === selectedMission.assignedAmbulanceCode)
      : undefined) ?? trustnetResources[0] ?? null;

  const statusTone =
    matchedPassport?.verification_status === 'VERIFIED_CURRENT'
      ? 'border-[#00c99a]/55 bg-[#00c99a]/18 text-[#7ef2d4]'
      : matchedPassport?.verification_status === 'STALE'
        ? 'border-[#ffb547]/55 bg-[#ffb547]/18 text-[#ffd38f]'
        : matchedPassport?.verification_status === 'SUSPENDED'
          ? 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]'
          : 'border-[#8495a3]/45 bg-[#8495a3]/18 text-[#d4dfe6]';

  return (
    <section className="grid gap-3.5 lg:grid-cols-3">
      {/* 1. Fleet Overview */}
      <button
        type="button"
        onClick={onOpenFleet}
        className="lg-dispatch-panel flex cursor-pointer flex-col p-4 text-left transition-colors hover:border-[#27e8f2]/55"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
            <Truck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <span>Fleet Overview</span>
          </h2>
          <ArrowRight className="h-3.5 w-3.5 text-[#96b3c4]" aria-hidden="true" />
        </div>

        <div className="mt-3 flex w-full items-center gap-4">
          <div className="relative flex h-[80px] w-[80px] shrink-0 items-center justify-center">
            <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="40" cy="40" r={radius} fill="none" stroke="#17445b" strokeWidth="8" />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke="#00d5e8"
                strokeWidth="8"
                strokeDasharray={`${dash} ${circ}`}
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute text-center leading-tight">
              <p className="font-display text-base font-extrabold text-[#eaf7fc] tabular-nums">
                {total}
              </p>
              <p className="text-[8px] text-[#96b3c4]">Total</p>
            </div>
          </div>

          <ul className="min-w-0 flex-1 space-y-1 text-[11px]">
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#00c99a]" /> Available
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{available}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#35bceb]" /> Assigned / Route
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{enRoute}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#ffb547]" /> Other Status
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{other}</span>
            </li>
            <li className="flex justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#a9c2d0]">
                <span className="h-2 w-2 rounded-full bg-[#ff4d61]" /> OOS / Suspended
              </span>
              <span className="font-mono font-bold text-[#eaf7fc]">{suspended}</span>
            </li>
          </ul>
        </div>
      </button>

      {/* 2. Response Journey */}
      <div className="lg-dispatch-panel flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Response Journey</h2>
          <span className="font-mono text-[10px] text-[#27e8f2]">
            {selectedMission?.missionCode ?? 'No mission selected'}
          </span>
        </div>

        <ol className="mt-4 flex items-start justify-between gap-1" aria-label="Selected mission lifecycle">
          {JOURNEY_STEPS.map((step, idx) => {
            const done = activeIdx > idx;
            const current = activeIdx === idx;
            return (
              <li key={step.key} className="flex flex-1 flex-col items-center text-center">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${
                    done
                      ? 'border-[#00c99a] bg-[#00c99a]/22 text-[#7ef2d4]'
                      : current
                        ? 'border-[#27e8f2] bg-[#00d5e8]/25 text-white shadow-[0_0_16px_rgba(39,232,242,0.55)]'
                        : 'border-[#17445b] bg-[#061a2b] text-[#96b3c4]'
                  }`}
                >
                  {done ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : current ? (
                    <Truck className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Siren className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                  )}
                </span>
                <span
                  className={`mt-1.5 text-[9px] leading-tight font-semibold ${
                    done || current ? 'text-[#eaf7fc]' : 'text-[#96b3c4]'
                  }`}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>

        <p className="mt-3 font-mono text-[10px] text-[#96b3c4]">
          {selectedMission
            ? `Stage: ${selectedMission.canonicalStage.replaceAll('_', ' ')}`
            : 'Select an incident to inspect its authoritative lifecycle.'}
        </p>
      </div>

      {/* 3. TRUSTNET Verification */}
      <div className="lg-dispatch-panel flex items-center justify-between gap-3 p-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
              <ShieldCheck className="h-4 w-4 text-[#00c99a]" aria-hidden="true" />
              <span>TRUSTNET Verification</span>
            </h2>
          </div>

          <span className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusTone}`}>
            {matchedPassport?.verification_status ?? 'UNKNOWN'}
          </span>

          <div className="space-y-0.5 font-mono text-[10px] text-[#a9c2d0]">
            <p className="truncate">
              Resource: <span className="text-[#eaf7fc]">{matchedPassport?.resource_code ?? '—'}</span>
            </p>
            <p className="truncate">
              Evidence: <span className="text-[#eaf7fc]">{matchedPassport?.evidence_reference ?? 'None recorded'}</span>
            </p>
            <p className="truncate">
              Checked:{' '}
              <span className="text-[#eaf7fc]">
                {matchedPassport?.verification_timestamp
                  ? formatIstDateTimeSeconds(matchedPassport.verification_timestamp)
                  : 'Never'}
              </span>
            </p>
          </div>
        </div>

        {/* Subtle Glowing Hex Lattice Accent Matching Reference */}
        <svg width="78" height="78" viewBox="0 0 80 80" fill="none" className="hidden shrink-0 sm:block" aria-hidden="true">
          <polygon points="40,6 70,23 70,57 40,74 10,57 10,23" stroke="#27E8F2" strokeWidth="1.5" fill="rgba(0,213,232,0.08)" />
          <polygon points="40,18 59,29 59,51 40,62 21,51 21,29" stroke="#00C99A" strokeWidth="1.2" fill="rgba(0,191,166,0.08)" />
          <line x1="40" y1="6" x2="40" y2="74" stroke="rgba(39,232,242,0.3)" />
          <line x1="10" y1="23" x2="70" y2="57" stroke="rgba(39,232,242,0.3)" />
          <line x1="70" y1="23" x2="10" y2="57" stroke="rgba(39,232,242,0.3)" />
        </svg>
      </div>
    </section>
  );
}
