import { Clock, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { HospitalCapabilityRow } from '../../services/hospital-ops.service';
import { formatTrustnetStatusLabel } from '../trustnet/trustnetPresentation';
import { isCapacitySnapshotStale } from './hospitalFormatters';

interface HospitalTrustnetFloatingBubbleProps {
  verificationStatus: string;
  expiryTimestamp?: string | null;
  capabilities: HospitalCapabilityRow[];
  onClick: () => void;
}

/**
 * Compact floating verification indicator replacing the large permanent dashboard card.
 * Clicking opens the full HospitalTrustnetDrawer with details and capability filters.
 */
export function HospitalTrustnetFloatingBubble({
  verificationStatus,
  expiryTimestamp,
  capabilities,
  onClick,
}: HospitalTrustnetFloatingBubbleProps) {
  const isExpired = isCapacitySnapshotStale(expiryTimestamp);
  const isVerified = verificationStatus === 'VERIFIED_CURRENT';
  const isStale = verificationStatus === 'STALE';
  const verifiedCount = capabilities.filter((c) => c.verification_state === 'VERIFIED_CURRENT').length;
  const totalCount = capabilities.length;

  const badgeText = isExpired
    ? 'Expired'
    : formatTrustnetStatusLabel(verificationStatus);

  const toneClass = isExpired || isStale
    ? 'border-[#ffb547]/55 text-[#ffd38f]'
    : isVerified
      ? 'border-[#00c99a]/55 text-[#7ef2d4]'
      : 'border-[#64748b]/60 text-[#d4dfe6]';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open Hospital Verification (${badgeText}${totalCount > 0 ? `, ${verifiedCount} of ${totalCount} verified capabilities` : ''})`}
      className={`fixed left-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 inline-flex cursor-pointer items-center gap-2 rounded-full border bg-[#061a2b]/95 px-3 py-2 text-left shadow-[0_10px_28px_-6px_rgba(0,0,0,0.85)] backdrop-blur-md transition-all hover:border-[#27e8f2] hover:bg-[#09273d] sm:left-auto sm:right-[252px] lg:bottom-[26px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${toneClass}`}
    >
      {isExpired ? (
        <ShieldAlert className="h-4 w-4 shrink-0 text-[#ffb547]" aria-hidden="true" />
      ) : isVerified ? (
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#00c99a]" aria-hidden="true" />
      ) : isStale ? (
        <Clock className="h-4 w-4 shrink-0 text-[#ffb547]" aria-hidden="true" />
      ) : (
        <ShieldAlert className="h-4 w-4 shrink-0 text-[#96b3c4]" aria-hidden="true" />
      )}

      <span className="flex items-center gap-1.5">
        <span className="font-display text-[11px] font-bold tracking-wide text-[#eaf7fc]">
          Verification
        </span>
        <span
          className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold ${
            isExpired || isStale
              ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
              : isVerified
                ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
                : 'border-[#64748b]/45 bg-[#112434] text-[#b4c6d2]'
          }`}
        >
          {badgeText}
        </span>
        {totalCount > 0 ? (
          <span className="rounded-full bg-[#0d2f47] px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-[#8df4f9]">
            {verifiedCount}/{totalCount}
          </span>
        ) : null}
      </span>
    </button>
  );
}
