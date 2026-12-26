import { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import type { NearbyHospitalRecord } from '../../services/patient.service';

interface PatientNearbyHospitalsCardProps {
  hospitals: NearbyHospitalRecord[];
  loading: boolean;
  locationProvided: boolean;
  onRequestLocation: () => void;
  onViewAll: () => void;
}

export function PatientNearbyHospitalsCard({
  hospitals,
  loading,
  locationProvided,
  onRequestLocation,
  onViewAll,
}: PatientNearbyHospitalsCardProps) {
  const [idx, setIdx] = useState(0);
  const current = hospitals.length > 0 ? hospitals[idx % hospitals.length]! : null;

  const isVerified = current?.verificationStatus === 'VERIFIED_CURRENT';
  const isStale = current?.verificationStatus === 'STALE';
  const hasCoords =
    current !== null && current.latitude !== null && current.longitude !== null;

  const directionsHref = hasCoords
    ? `https://www.openstreetmap.org/?mlat=${current!.latitude}&mlon=${current!.longitude}#map=15/${current!.latitude}/${current!.longitude}`
    : null;

  return (
    <section className="lg-patient-card flex flex-col justify-between p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#077d73]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#102533]">Nearby Hospitals</h3>
          </div>
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#077d73] hover:underline"
          >
            <span>View All</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <p className="mt-6 text-xs text-[#526273]">Loading registered hospitals…</p>
        ) : !current ? (
          <p className="mt-6 rounded-xl border border-[#077d73]/15 bg-white/70 p-4 text-center text-xs text-[#526273]">
            No hospitals available inside your current network scope.
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-3.5 sm:flex-row sm:items-center">
            <img
              src="/assets/patient/hospital-thumb.jpg"
              alt={`${current.name} exterior illustration`}
              className="h-[104px] w-full shrink-0 rounded-2xl border border-white object-cover shadow-xs sm:w-[116px]"
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-1.5">
                <p className="truncate font-display text-sm font-bold text-[#102533]">
                  {current.name.replace(/\s*\[DEMO\]/i, '')}
                </p>
                {isVerified ? (
                  <BadgeCheck
                    className="h-4 w-4 shrink-0 text-[#077d73]"
                    aria-label="TRUSTNET Verified Current"
                  />
                ) : null}
              </div>

              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#4c6270]">
                <MapPin className="h-3 w-3 shrink-0 text-[#077d73]" aria-hidden="true" />
                {current.distanceKm !== null ? (
                  <span title="Straight-line Haversine distance — not live road distance">
                    {current.distanceKm} km (straight-line)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onRequestLocation}
                    className="cursor-pointer font-semibold text-[#077d73] underline"
                  >
                    {locationProvided ? 'Coords unavailable' : 'Share location for distance'}
                  </button>
                )}
              </div>

              {/* Truthful TRUSTNET Verification Badge (never claims unverified readiness) */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    isVerified
                      ? 'bg-[#d5f3eb] text-[#066c5f]'
                      : isStale
                        ? 'bg-[#fff0d5] text-[#8a5104]'
                        : 'bg-[#e9edf0] text-[#475569]'
                  }`}
                >
                  {isVerified ? (
                    <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                  ) : isStale ? (
                    <Clock className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {isVerified
                      ? 'Verified Current'
                      : isStale
                        ? 'Evidence Stale'
                        : current.verificationStatus.replaceAll('_', ' ')}
                  </span>
                </span>
              </div>

              <p className="mt-1.5 truncate text-[11px] text-[#526273]">
                {current.facilityType.replaceAll('_', ' ')} ·{' '}
                {current.capabilities.length > 0
                  ? `${current.capabilities.length} recorded capabilit${current.capabilities.length === 1 ? 'y' : 'ies'}`
                  : 'No rating/capacity feed'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Carousel Controls + Get Directions CTA */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {hospitals.length > 1 ? (
            <>
              <button
                type="button"
                aria-label="Previous hospital"
                onClick={() => setIdx((p) => (p - 1 + hospitals.length) % hospitals.length)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#077d73]/25 bg-white/80 text-[#077d73] hover:bg-white"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-[10px] font-semibold text-[#4c6270]">
                {(idx % hospitals.length) + 1} / {hospitals.length}
              </span>
              <button
                type="button"
                aria-label="Next hospital"
                onClick={() => setIdx((p) => (p + 1) % hospitals.length)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#077d73]/25 bg-white/80 text-[#077d73] hover:bg-white"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>

        {directionsHref ? (
          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="lg-patient-cta-teal inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold no-underline transition-transform hover:-translate-y-0.5"
          >
            <span>Get Directions</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : (
          <button
            type="button"
            onClick={onViewAll}
            className="lg-patient-cta-teal inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
          >
            <span>View Details</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}
