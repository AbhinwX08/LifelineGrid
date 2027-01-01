import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Box,
  Building2,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import type { HospitalDirectoryItemDto } from '../../services/hospital-directory.service';
import { getFacilityArchMeta } from './hospital-3d/facilityArchitectures';
import {
  getCachedFacility3DThumbnail,
  requestFacility3DThumbnail,
} from './hospital-3d/facilityThumbnails';

interface HospitalFacilityCardProps {
  hospital: HospitalDirectoryItemDto;
  onOpenDashboard: (hospital: HospitalDirectoryItemDto) => void;
  onViewDetails: (hospital: HospitalDirectoryItemDto) => void;
  onPreview3D: (hospital: HospitalDirectoryItemDto) => void;
}

function formatFacilityType(raw: string): string {
  return raw
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function operatingStatusBadge(status: string): { label: string; className: string } {
  switch (status.toUpperCase()) {
    case 'OPERATIONAL':
      return {
        label: 'Operational',
        className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
      };
    case 'LIMITED_DIVERSION':
    case 'LIMITED':
      return {
        label: 'Limited Diversion',
        className: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
      };
    case 'DIVERTING':
    case 'CLOSED':
    case 'UNAVAILABLE':
      return {
        label: status.replace(/_/g, ' '),
        className: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
      };
    default:
      return {
        label: status.replace(/_/g, ' ') || 'Unknown',
        className: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
      };
  }
}

function trustnetBadge(status: string): { label: string; className: string; verified: boolean } {
  switch (status.toUpperCase()) {
    case 'VERIFIED_CURRENT':
      return {
        label: 'Verified Current',
        className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
        verified: true,
      };
    case 'REPORTED':
      return {
        label: 'Self-Reported',
        className: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
        verified: false,
      };
    case 'STALE':
      return {
        label: 'Verification Expired',
        className: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
        verified: false,
      };
    default:
      return {
        label: 'Unverified',
        className: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
        verified: false,
      };
  }
}

export function HospitalFacilityCard({
  hospital,
  onOpenDashboard,
  onViewDetails,
  onPreview3D,
}: HospitalFacilityCardProps) {
  const arch = getFacilityArchMeta(hospital.facilityCode);
  const [thumb, setThumb] = useState<string | null>(() =>
    getCachedFacility3DThumbnail(hospital.facilityCode)
  );
  const [thumbDone, setThumbDone] = useState<boolean>(Boolean(thumb));

  useEffect(() => {
    let active = true;
    if (thumb) return;
    requestFacility3DThumbnail(hospital.facilityCode).then((url) => {
      if (!active) return;
      setThumb(url);
      setThumbDone(true);
    });
    return () => {
      active = false;
    };
  }, [hospital.facilityCode, thumb]);

  const op = operatingStatusBadge(hospital.operatingStatus);
  const tn = trustnetBadge(hospital.trustnetStatus);
  const cleanName = hospital.name.replace(/\s*\[DEMO\]/i, '');
  const ed = hospital.edCapacity;
  const capacityConfirmed =
    ed.ledgerConfigured && !ed.isStale && ed.verificationState === 'VERIFIED_CURRENT';
  const hasEmergency = hospital.capabilities.some((c) => c.code === 'EMERGENCY_ED');

  return (
    <article
      data-hospital-card={hospital.facilityCode}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#17445b] bg-[#061b2c] text-[#eaf7fc] shadow-lg transition hover:border-[#27e8f2]/55"
    >
      {/* A. 3D Architectural Preview Section */}
      <div className="relative h-[196px] overflow-hidden border-b border-[#17445b] bg-[#041522]">
        {thumb ? (
          <img
            src={thumb}
            alt={`3D exterior architectural preview of ${cleanName}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[#8db2c6]">
            <Building2 className="h-9 w-9 opacity-60" style={{ color: arch.accentHex }} aria-hidden="true" />
            <span>{thumbDone ? '3D preview unavailable' : 'Rendering 3D model…'}</span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#041522] via-[#041522]/45 to-transparent" />

        {/* Facility Code + Operating Status */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span
            className="rounded-lg border border-white/15 bg-[#041522]/90 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider backdrop-blur-sm"
            style={{ color: arch.accentHex }}
          >
            {hospital.facilityCode}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm ${op.className}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
            {op.label}
          </span>
        </div>

        {/* Interactive 3D Trigger */}
        <div className="absolute right-2.5 bottom-2.5 left-2.5 flex items-center justify-between gap-2">
          <span className="truncate rounded-md bg-[#041522]/85 px-2 py-0.5 text-[10px] text-[#b4cfde] backdrop-blur-sm">
            {arch.architectureLabel}
          </span>
          <button
            type="button"
            onClick={() => onPreview3D(hospital)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/40 bg-[#051d30]/92 px-2.5 py-1 text-[10.5px] font-semibold text-[#7ef2f7] backdrop-blur-sm transition hover:border-[#27e8f2] hover:bg-[#0a314f] hover:text-white"
          >
            <Box className="h-3 w-3" aria-hidden="true" />
            3D View
          </button>
        </div>
      </div>

      {/* B. Identity Section */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#a8c6d8]">
              {formatFacilityType(hospital.facilityType)}
            </span>
            {hospital.isDemo ? (
              <span className="rounded-md border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                DEMO
              </span>
            ) : null}
          </div>
          <h2 className="mt-1.5 text-base font-bold leading-snug text-white">{cleanName}</h2>
          <p className="mt-0.5 truncate text-[11px] text-[#8db2c6]">{hospital.addressLine}</p>
        </div>

        {/* C. Operational Metrics (strict honesty: never green for unverified/stale) */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl border border-[#17445b]/80 bg-[#041522]/75 px-2.5 py-2">
            <p className="flex items-center gap-1 text-[9.5px] uppercase tracking-wider text-[#82a7bc]">
              {tn.verified ? (
                <ShieldCheck className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-3 w-3 text-amber-300" aria-hidden="true" />
              )}
              Verification
            </p>
            <span className={`mt-1 inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${tn.className}`}>
              {tn.label}
            </span>
          </div>

          <div className="rounded-xl border border-[#17445b]/80 bg-[#041522]/75 px-2.5 py-2">
            <p className="flex items-center gap-1 text-[9.5px] uppercase tracking-wider text-[#82a7bc]">
              <BedDouble className="h-3 w-3 text-cyan-300" aria-hidden="true" />
              ED Capacity
            </p>
            {ed.availableBeds !== null && ed.totalBeds !== null ? (
              <p className="mt-1 flex flex-wrap items-baseline gap-1 font-mono text-xs font-bold text-white">
                <span>
                  {ed.availableBeds}/{ed.totalBeds}
                </span>
                <span
                  className={`text-[9.5px] font-semibold ${
                    capacityConfirmed ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {capacityConfirmed ? 'Confirmed' : ed.isStale ? 'Stale' : 'Unconfirmed'}
                </span>
              </p>
            ) : (
              <p className="mt-1 text-[10.5px] font-semibold text-slate-300">Unconfirmed</p>
            )}
          </div>
        </div>

        {/* Referral & Capability Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b]/70 bg-[#041522]/60 px-3 py-2 text-[11px]">
          <span className="flex items-center gap-1.5 text-[#c5deeb]">
            {hasEmergency ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            )}
            {hospital.capabilities.length} capabilit{hospital.capabilities.length === 1 ? 'y' : 'ies'}
          </span>

          <div className="flex items-center gap-2 font-mono text-[10.5px]">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                hospital.referralsSummary.pending > 0
                  ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                  : 'border-white/10 bg-white/5 text-[#9ebdce]'
              }`}
            >
              <Siren className="h-3 w-3" aria-hidden="true" />
              {hospital.referralsSummary.pending} pending
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[#b5d2e2]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {hospital.referralsSummary.accepted + hospital.referralsSummary.handoverAcknowledged} handled
            </span>
          </div>
        </div>

        {/* D. Interaction Section */}
        <div className="mt-auto flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenDashboard(hospital)}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0e7490] to-[#1d4ed8] px-3 py-2 text-xs font-bold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
          >
            <span>Open Dashboard</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onViewDetails(hospital)}
            aria-label={`View details for ${cleanName}`}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#1d546e] bg-[#082236] px-3 py-2 text-xs font-semibold text-[#cde3f0] transition hover:border-[#27e8f2]/60 hover:text-white"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            Details
          </button>
        </div>
      </div>
    </article>
  );
}
