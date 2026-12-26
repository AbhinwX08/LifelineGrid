import { ArrowRight, Clock, MapPin, ShieldCheck, Siren, UserRound } from 'lucide-react';
import type { CrewActiveMission } from '../../services/crew.service';

interface CrewMissionAndPatientCardsProps {
  mission: CrewActiveMission | null;
  vehicleCode: string | null;
  onViewMissionDetails: () => void;
  onViewRoute: () => void;
  onViewPatientDetails: () => void;
  onViewShiftStatus: () => void;
}

function formatEta(eta: CrewActiveMission['eta']): { value: string; source: string } {
  if (eta.minSeconds === null || eta.maxSeconds === null) {
    return { value: 'ETA unavailable', source: eta.source || 'UNAVAILABLE' };
  }
  const minM = Math.round(eta.minSeconds / 60);
  const maxM = Math.max(minM + 1, Math.round(eta.maxSeconds / 60));
  const tag =
    eta.source === 'SIMULATED_HAVERSINE_FALLBACK'
      ? 'SIMULATED ETA'
      : eta.source === 'MANUAL_CREW_UPDATE'
        ? 'MANUAL UPDATE'
        : eta.source;
  return { value: `${minM}–${maxM} min`, source: tag };
}

export function CrewMissionAndPatientCards({
  mission,
  vehicleCode,
  onViewMissionDetails,
  onViewRoute,
  onViewPatientDetails,
  onViewShiftStatus,
}: CrewMissionAndPatientCardsProps) {
  if (!mission) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <section className="lg-crew-panel-glow p-5">
          <div className="flex items-center gap-2 text-[#27e8f2]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-[#eaf7fc]">No Active Mission</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#a9c2d0]">
            No Care Mission is currently assigned to {vehicleCode ?? 'your unit'}. Confirm shift readiness
            and await dispatcher authorization.
          </p>
          <button
            type="button"
            onClick={onViewShiftStatus}
            className="mt-4 w-full cursor-pointer rounded-xl bg-[#077d73] px-3 py-2 text-xs font-bold text-white hover:brightness-110"
          >
            View Shift Readiness
          </button>
        </section>

        <section className="lg-crew-panel p-4">
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Patient Overview</h2>
          <p className="mt-2 text-xs text-[#96b3c4]">
            Patient information is only displayed once an authorized mission is assigned.
          </p>
        </section>
      </div>
    );
  }

  const eta = formatEta(mission.eta);
  const pickupLabel = (
    mission.pickup.locationLabel ?? mission.pickup.landmarkDescription ?? mission.zoneName ?? 'Location pending'
  ).replace(/\s*\[DEMO\]/gi, '');
  const cleanPatientName = mission.patient?.displayName
    ? mission.patient.displayName.replace(/\s*\[DEMO\]/gi, '')
    : 'Unlinked Patient Profile';

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* ACTIVE MISSION CARD */}
      <section className="lg-crew-panel-glow p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                mission.isActive
                  ? 'bg-[#c81e36] text-white'
                  : 'border border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
              }`}
            >
              <Siren className="h-3 w-3" aria-hidden="true" />
              <span>{mission.isActive ? 'ACTIVE MISSION' : 'RECENT MISSION'}</span>
            </span>
            <h2 className="mt-2 font-mono text-xl leading-none font-extrabold tracking-tight text-[#eaf7fc]">
              {mission.missionCode}
            </h2>
            <p className="mt-1 text-xs font-semibold text-[#c6dce8]">
              {mission.categoryName ?? 'Emergency Response'}
            </p>
          </div>
          <svg viewBox="0 0 58 28" className="h-7 w-14 shrink-0" aria-hidden="true">
            <path
              d="M0 14h14l4-10 6 20 5-13 4 3h25"
              fill="none"
              stroke={mission.isActive ? '#ff6b7a' : '#27e8f2'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="mt-3 space-y-1.5 text-[11px] text-[#c6dce8]">
          <p className="flex items-start gap-1.5">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ff7888]" aria-hidden="true" />
            <span className="line-clamp-2">{pickupLabel}</span>
          </p>
          <p className="text-[10px] text-[#96b3c4]">
            Zone: {mission.zoneName ? mission.zoneName.replace(/\s*\[DEMO\]/gi, '') : '—'} · Unit:{' '}
            <span className="font-mono text-[#27e8f2]">{vehicleCode ?? '—'}</span>
          </p>
          {mission.destination ? (
            <p className="text-[10px] text-[#7ef2d4]">
              Dest: {mission.destination.name.replace(/\s*\[DEMO\]/gi, '')}
            </p>
          ) : null}
        </div>

        <div className="mt-3.5 flex flex-wrap items-end justify-between gap-2 border-t border-[#17445b]/80 pt-3">
          <div>
            <p className="flex items-center gap-1 text-[10px] text-[#96b3c4]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>{eta.source}</span>
            </p>
            <p className="font-mono text-lg leading-tight font-extrabold text-[#27e8f2] tabular-nums">
              {eta.value}
            </p>
          </div>
          <button
            type="button"
            onClick={onViewRoute}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#077d73] px-3 py-2 text-[11px] font-bold text-white hover:brightness-110"
          >
            <span>View Route</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onViewMissionDetails}
          className="mt-2.5 w-full cursor-pointer rounded-lg border border-[#17445b] bg-[#061a2b]/80 py-1.5 text-[11px] font-semibold text-[#a9c2d0] hover:border-[#27e8f2]/45 hover:text-[#eaf7fc]"
        >
          View Mission Details
        </button>
      </section>

      {/* PATIENT OVERVIEW CARD */}
      <section className="lg-crew-panel p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Patient Overview</h2>
          <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2 py-0.5 font-mono text-[9px] font-bold text-[#a9c2d0]">
            COORDINATION ONLY
          </span>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#27e8f2]/40 bg-[#0d2b40] text-[#7ef2d4]">
            <UserRound className="h-5.5 w-5.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold text-[#eaf7fc]">
              {cleanPatientName}
            </p>
            <p className="font-mono text-[10px] text-[#96b3c4]">
              Ref: {mission.patient?.refCode ?? '—'} · Age: Not recorded
            </p>
          </div>
        </div>

        <dl className="mt-3 space-y-1.5 border-t border-[#17445b]/70 pt-2.5 text-[11px]">
          <div className="flex justify-between gap-2">
            <dt className="text-[#96b3c4]">Blood Group</dt>
            <dd className="font-mono text-[#eaf7fc]">Not recorded</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#ffd38f]">Allergies</dt>
            <dd className="font-mono text-[#96b3c4]">Not recorded</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#96b3c4]">Conditions</dt>
            <dd className="font-mono text-[#96b3c4]">Not recorded</dd>
          </div>
        </dl>

        <button
          type="button"
          onClick={onViewPatientDetails}
          className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#077d73] px-3 py-2 text-[11px] font-bold text-white hover:brightness-110"
        >
          <span>View Full Details</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
