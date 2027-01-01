import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Check,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import type {
  RelayCrewOptionDto,
  RelayFleetVehicleDto,
} from '../../services/crew.service';
import type { AmbulanceScoreDto } from '../../services/ambulance-scoring.service';
import { getAmbulanceCardTheme } from './vehicle-3d/ambulanceArchitectures';
import {
  getCachedAmbulance3DThumbnail,
  requestAmbulance3DThumbnail,
} from './vehicle-3d/vehicleThumbnails';
import { AmbulanceScoreGauge, getScoreCategoryBadgeClass } from './AmbulanceScoreGauge';

interface AmbulanceFleetCardProps {
  vehicle: RelayFleetVehicleDto;
  score?: AmbulanceScoreDto | null;
  onSelectCrew: (vehicle: RelayFleetVehicleDto, crew: RelayCrewOptionDto) => void;
  onPreview3D: (vehicle: RelayFleetVehicleDto) => void;
  onViewScore?: (vehicle: RelayFleetVehicleDto, score: AmbulanceScoreDto) => void;
}

function statusPillTone(status: string): string {
  switch (status) {
    case 'AVAILABLE':
      return 'border-[#0f766e]/30 bg-[#e6f6f3] text-[#0b534d]';
    case 'ASSIGNED':
    case 'EN_ROUTE':
    case 'TRANSPORTING':
    case 'AT_RECEIVING_FACILITY':
      return 'border-[#1d4ed8]/30 bg-[#e8f1fd] text-[#173f8f]';
    case 'SUSPENDED':
    case 'OUT_OF_SERVICE':
      return 'border-[#be123c]/35 bg-[#fdebed] text-[#9f1239]';
    default:
      return 'border-[#b45309]/30 bg-[#fef3e4] text-[#92400e]';
  }
}

function trustnetTone(status: string): string {
  switch (status) {
    case 'VERIFIED_CURRENT':
      return 'text-[#0b534d]';
    case 'SUSPENDED':
      return 'text-[#9f1239]';
    case 'STALE':
    case 'REPORTED':
      return 'text-[#92400e]';
    default:
      return 'text-[#475569]';
  }
}

/**
 * Reference-matched pastel bento ambulance sub-card:
 * - Soft category-tinted gradient surface, rounded-2xl border, generous clean padding
 * - Top-left pill badge (Ambulance ID) + live operational status pill
 * - Bold headline + concise operator & zone description
 * - 3 concise checkmark rows on the LEFT (Verification, Crew & Check-In, Mission State)
 * - Floating transparent 3D category-distinct vehicle rendered cleanly on the RIGHT (no boxy border!)
 * - Solid rounded-full pill CTA: "Open Ambulance Workspace →" + subtle "3D View" trigger
 */
export function AmbulanceFleetCard({
  vehicle,
  score = null,
  onSelectCrew,
  onPreview3D,
  onViewScore,
}: AmbulanceFleetCardProps) {
  const theme = getAmbulanceCardTheme(vehicle.category);
  const [thumb, setThumb] = useState<string | null>(() =>
    getCachedAmbulance3DThumbnail(vehicle.category)
  );
  const [thumbDone, setThumbDone] = useState<boolean>(Boolean(thumb));

  useEffect(() => {
    let active = true;
    if (thumb) return;
    requestAmbulance3DThumbnail(vehicle.category).then((url) => {
      if (!active) return;
      setThumb(url);
      setThumbDone(true);
    });
    return () => {
      active = false;
    };
  }, [vehicle.category, thumb]);

  const cleanOperator = vehicle.operatorName.replace(/\s*\[DEMO\]/gi, '');
  const cleanZone = (vehicle.zoneName ?? 'Unassigned zone').replace(/\s*\[DEMO\]/gi, '');
  const primaryCrew = vehicle.crewOptions.find((c) => c.demoEligible) ?? vehicle.crewOptions[0] ?? null;
  const cleanCrewName = primaryCrew?.displayName.replace(/\s*\[DEMO\]/gi, '') ?? null;
  const isVerified = vehicle.trustnetStatus === 'VERIFIED_CURRENT';
  const isBlocked =
    vehicle.operationalStatus === 'SUSPENDED' ||
    vehicle.operationalStatus === 'OUT_OF_SERVICE' ||
    vehicle.hasBlockingMaintenance;

  return (
    <article
      data-testid={`fleet-card-${vehicle.vehicleCode}`}
      style={{
        background: theme.cardBg,
        borderColor: isBlocked ? '#f2b8c3' : theme.borderColor,
      }}
      className="group relative flex flex-col justify-between gap-4 overflow-hidden rounded-[26px] border p-5 text-[#1a2234] shadow-[0_14px_30px_-20px_rgba(30,41,59,0.28)] transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none sm:p-6"
    >
      {/* Top Row: Pill Badges (left) + Operational Status Pill (right) */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-full px-3 py-1 text-[11.5px] font-bold tracking-wide"
            style={{ backgroundColor: theme.pillBg, color: theme.pillText }}
          >
            {vehicle.vehicleCode} · {vehicle.category}
          </span>
          {vehicle.isDemo ? (
            <span className="rounded-full bg-white/75 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#64748b]">
              DEMO
            </span>
          ) : null}
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusPillTone(vehicle.operationalStatus)}`}
        >
          {vehicle.operationalStatus.replaceAll('_', ' ')}
        </span>
      </div>

      {/* Main Split Row matching reference image verbatim: Left Copy & Checks | Right Floating 3D Vehicle */}
      <div className="relative z-10 grid grid-cols-1 items-center gap-4 sm:grid-cols-[minmax(0,1fr)_198px]">
        <div className="min-w-0 space-y-2.5">
          <div>
            <h2 className="text-[21px] font-extrabold leading-tight tracking-tight text-[#162033]">
              {vehicle.categoryDisplayName || theme.headline}
            </h2>
            <p className="mt-1 text-[13px] leading-snug text-[#475569]">
              {cleanOperator} · {cleanZone}
            </p>
          </div>

          {/* 3 Clean Checkmark Rows matching the reference card */}
          <ul className="space-y-1.5 pt-0.5 text-[12.5px] font-semibold text-[#1e293b]">
            <li className="flex items-center gap-2">
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: theme.checkBg, color: theme.checkText }}
              >
                {isVerified ? (
                  <Check className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                )}
              </span>
              <span className="truncate">
                TrustNet:{' '}
                <strong className={trustnetTone(vehicle.trustnetStatus)}>
                  {vehicle.trustnetStatus.replaceAll('_', ' ')}
                </strong>
              </span>
            </li>

            <li className="flex items-center gap-2">
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: theme.checkBg, color: theme.checkText }}
              >
                <Check className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
              </span>
              <span className="truncate">
                {cleanCrewName ? `${cleanCrewName}` : 'Unassigned crew'} · Check-in{' '}
                <strong className={vehicle.isCheckinExpired ? 'text-[#9f1239]' : 'text-[#0f172a]'}>
                  {vehicle.isCheckinExpired ? 'EXPIRED' : vehicle.checkinStatus}
                </strong>
              </span>
            </li>

            <li className="flex items-center gap-2">
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: theme.checkBg, color: theme.checkText }}
              >
                {vehicle.hasBlockingMaintenance ? (
                  <Wrench className="h-3 w-3 text-[#9f1239]" aria-hidden="true" />
                ) : (
                  <Check className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                )}
              </span>
              <span className="truncate">
                {vehicle.hasActiveAssignment
                  ? `${vehicle.activeMissionCode ?? 'Active Mission'} · ${vehicle.activeMissionState?.replaceAll('_', ' ') ?? vehicle.activeAssignmentStatus}`
                  : vehicle.hasBlockingMaintenance
                    ? 'Blocking maintenance active'
                    : 'No active mission assigned'}
              </span>
            </li>
          </ul>
        </div>

        {/* Floating Transparent 3D Category-Distinct Vehicle (Zero dark frame!) */}
        <div className="relative flex flex-col items-center justify-center">
          {thumb ? (
            <img
              src={thumb}
              alt={`3D ${vehicle.category} ambulance model for ${vehicle.vehicleCode}`}
              loading="lazy"
              className="h-[136px] w-full max-w-[205px] object-contain drop-shadow-[0_14px_18px_rgba(15,23,42,0.18)] transition-transform duration-300 group-hover:scale-[1.06]"
            />
          ) : (
            <div className="flex h-[130px] w-full items-center justify-center text-[11px] font-medium text-[#64748b]">
              {thumbDone ? '3D model unavailable' : 'Rendering 3D…'}
            </div>
          )}
          <button
            type="button"
            onClick={() => onPreview3D(vehicle)}
            className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[10.5px] font-bold text-[#334155] shadow-2xs backdrop-blur-xs transition hover:bg-white hover:text-[#0f172a]"
          >
            <Box className="h-3 w-3" style={{ color: theme.accentHex }} aria-hidden="true" />
            <span>3D View</span>
          </button>
        </div>
      </div>

      {/* Score Summary Strip (Server-Computed 0–100, Rank & Completeness) */}
      {score ? (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-black/10 bg-white/75 px-3.5 py-2.5 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <AmbulanceScoreGauge
              score={score.overallScore}
              category={score.performanceCategory}
              size={48}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getScoreCategoryBadgeClass(score.performanceCategory)}`}
                >
                  {score.performanceLabel}
                </span>
                <span className="font-mono text-[10.5px] font-extrabold text-[#1e293b]">
                  #{score.fleetRank} of {score.fleetTotal}
                </span>
                <span className="font-mono text-[9.5px] font-semibold text-[#64748b]">
                  · {score.dataCompletenessPct.toFixed(0)}% data
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#475569]">
                {score.summaryExplanation}
              </p>
            </div>
          </div>
          {onViewScore ? (
            <button
              type="button"
              onClick={() => onViewScore(vehicle, score)}
              data-testid={`score-breakdown-btn-${vehicle.vehicleCode}`}
              className="cursor-pointer rounded-full border border-[#1e3a5f]/25 bg-white px-3 py-1 text-[10.5px] font-bold text-[#1e3a5f] transition hover:bg-[#1e3a5f] hover:text-white"
            >
              View Score Breakdown
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Bottom Action Row: Solid Rounded-Full Pill CTA matching reference image */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-1">
        {primaryCrew && primaryCrew.demoEligible ? (
          <button
            type="button"
            onClick={() => onSelectCrew(vehicle, primaryCrew)}
            style={{ backgroundColor: theme.ctaBg }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f172a] focus-visible:ring-offset-2"
          >
            <span>Open Ambulance Workspace</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#be123c]/30 bg-[#fdebed] px-4 py-2 text-xs font-bold text-[#9f1239]">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {primaryCrew?.blockedReason ?? vehicle.crewMappingIssue ?? 'No eligible crew configured'}
          </span>
        )}

        <span
          data-testid={`crew-count-${vehicle.vehicleCode}`}
          className="font-mono text-[10.5px] font-semibold text-[#64748b]"
        >
          {primaryCrew?.email ?? `${vehicle.crewCount} Crew Options`}
          {primaryCrew?.email ? (
            <span className="sr-only">
              {' '}
              — {vehicle.crewCount} {vehicle.crewCount === 1 ? 'Crew Option' : 'Crew Options'}
            </span>
          ) : null}
        </span>
      </div>

      {/* If multiple crew options exist for one vehicle, surface compact nested chips */}
      {vehicle.crewOptions.length > 1 ? (
        <div className="relative z-10 flex flex-wrap items-center gap-1.5 border-t border-black/10 pt-2.5">
          <span className="font-mono text-[9.5px] font-bold uppercase text-[#64748b]">Crew options:</span>
          {vehicle.crewOptions.map((c) => (
            <button
              key={c.crewMemberId}
              type="button"
              disabled={!c.demoEligible}
              onClick={() => onSelectCrew(vehicle, c)}
              className="cursor-pointer rounded-full border border-black/15 bg-white/80 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1e293b] hover:bg-white disabled:opacity-50"
            >
              {c.displayName.replace(/\s*\[DEMO\]/gi, '')}
            </button>
          ))}
        </div>
      ) : null}
    </article>
  );
}
