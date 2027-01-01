import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
} from 'lucide-react';
import { ClothGallery, type ClothGalleryItem } from '../ui/cloth-gallery';
import { resolveHospitalImage } from '../../data/hospital-images';
import type { NearbyHospitalRecord } from '../../services/patient.service';

interface PatientNearbyHospitalsCardProps {
  hospitals: NearbyHospitalRecord[];
  loading: boolean;
  locationProvided: boolean;
  onRequestLocation: () => void;
  onViewAll: () => void;
  onSelectHospital?: (hospitalId: string) => void;
}

export function PatientNearbyHospitalsCard({
  hospitals,
  loading,
  onViewAll,
  onSelectHospital,
}: PatientNearbyHospitalsCardProps) {
  const [idx, setIdx] = useState(0);
  const safeIdx = hospitals.length > 0 ? idx % hospitals.length : 0;
  const current = hospitals.length > 0 ? hospitals[safeIdx]! : null;

  const galleryItems: ClothGalleryItem[] = useMemo(
    () =>
      hospitals.map((h) => ({
        image: resolveHospitalImage(h).src,
        title: h.name.replace(/\s*\[DEMO\]/i, ''),
        subtitle: h.facilityType.replaceAll('_', ' '),
      })),
    [hospitals]
  );

  const hasCoords =
    current !== null && current.latitude !== null && current.longitude !== null;

  const directionsHref = hasCoords
    ? `https://www.openstreetmap.org/?mlat=${current!.latitude}&mlon=${current!.longitude}#map=15/${current!.latitude}/${current!.longitude}`
    : null;

  return (
    <section className="lg-patient-card flex h-full min-w-0 flex-col justify-between overflow-hidden p-4 sm:p-5">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5">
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

      {/* Full-Space Image-Focused ClothGallery (no detail cards inside gallery) */}
      {loading ? (
        <div className="flex min-h-[260px] flex-1 items-center justify-center rounded-2xl border border-[#077d73]/12 bg-[#edf7f6]">
          <p className="text-xs text-[#526273]">Loading registered hospitals…</p>
        </div>
      ) : !current ? (
        <div className="flex min-h-[260px] flex-1 items-center justify-center rounded-2xl border border-[#077d73]/15 bg-white/70 p-4 text-center">
          <p className="text-xs text-[#526273]">
            No hospitals available inside your current network scope.
          </p>
        </div>
      ) : (
        <div className="relative min-h-[270px] w-full flex-1 overflow-hidden rounded-2xl border border-[#077d73]/14 bg-[#edf7f6]">
          <ClothGallery
            items={galleryItems}
            activeIndex={safeIdx}
            onActiveIndexChange={(nextIdx) => {
              if (nextIdx !== safeIdx) setIdx(nextIdx);
            }}
            onSelect={(_item, selectedIndex) => {
              setIdx(selectedIndex);
              const chosen = hospitals[selectedIndex];
              if (chosen && onSelectHospital) {
                onSelectHospital(chosen.id);
              } else {
                onViewAll();
              }
            }}
            arrangement="row"
            view="gallery"
            size={58}
            clothWidth={138}
            gap={12}
            tilt={2.8}
            scatter={2}
            speed={19}
            glide={0.85}
            softness={52}
            flutter={44}
            breeze={11}
            touch={58}
            shading={58}
            titleSize={13}
            captureScroll={false}
            backgroundColor="#edf7f6"
            textColor="#102533"
            mutedColor="#4c6270"
            backColor="#d7ece9"
            accentColor="#077d73"
          />
        </div>
      )}

      {/* Compact Footer Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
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
                {safeIdx + 1} / {hospitals.length}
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
