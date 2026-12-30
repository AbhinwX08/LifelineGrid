import { useCallback, useEffect, useRef, useState } from 'react';
import { FolderHeart, ShieldAlert } from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';
import {
  fetchClinicianPacketDetailApi,
  type ClinicianPacketDetailPayload,
  type ClinicianPacketSummary,
} from '../../services/clinician.service';
import { ApiClientError } from '../../services/http-client';
import { FrostedClinicalFolder } from '../ui/FrostedClinicalFolder';
import { buildClinicianFolderSheets } from '../shared/clinicalFolderAdapters';

interface ClinicianReferralPacketFolderProps {
  packets: ClinicianPacketSummary[];
  selectedReferralId: string | null;
  onSelectReferralId: (id: string) => void;
  onOpenFullReview: (referralId: string) => void;
}

export function ClinicianReferralPacketFolder({
  packets,
  selectedReferralId,
  onSelectReferralId,
  onOpenFullReview,
}: ClinicianReferralPacketFolderProps) {
  const activeId =
    selectedReferralId && packets.some((p) => p.id === selectedReferralId)
      ? selectedReferralId
      : packets[0]?.id ?? null;

  const activeSummary = packets.find((p) => p.id === activeId) ?? null;

  const detailCacheRef = useRef<Map<string, ClinicianPacketDetailPayload>>(new Map());
  const [detail, setDetail] = useState<ClinicianPacketDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);

  const loadPacket = useCallback((referralId: string, signal?: AbortSignal) => {
    const cached = detailCacheRef.current.get(referralId);
    if (cached) {
      setDetail(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    setUnauthorized(false);
    fetchClinicianPacketDetailApi(referralId, signal)
      .then((res) => {
        if (!signal?.aborted) {
          detailCacheRef.current.set(referralId, res);
          setDetail(res);
        }
      })
      .catch((err) => {
        if (signal?.aborted) return;
        if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
          setUnauthorized(true);
          setDetail(null);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load referral packet.');
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      setLoading(false);
      setError(null);
      setUnauthorized(false);
      return;
    }
    const controller = new AbortController();
    loadPacket(activeId, controller.signal);
    return () => controller.abort();
  }, [activeId, loadPacket]);

  if (!activeId || !activeSummary) {
    return (
      <section className="lg-clin-panel p-5">
        <div className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3">
          <FolderHeart className="h-4.5 w-4.5 text-[#23c7b7]" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#eaf7fc]">
            Clinical Referral Packet
          </h2>
        </div>
        <p className="mt-4 text-xs text-[#b8c8d6]">
          No supporting documents have been attached to this referral. Select an authorized referral once assigned.
        </p>
      </section>
    );
  }

  const isExpired = activeSummary.status === 'EXPIRED' || activeSummary.token_state === 'EXPIRED';
  const sheets = detail ? buildClinicianFolderSheets(detail) : [];
  const trustnetLabel =
    activeSummary.latest_review_outcome === 'APPROVED'
      ? 'REVIEW APPROVED'
      : null;

  return (
    <section className="lg-clin-panel space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3">
        <div className="flex items-center gap-2">
          <FolderHeart className="h-4.5 w-4.5 text-[#23c7b7]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">
              Clinical Referral Packet
            </h2>
            <p className="text-[11px] text-[#b8c8d6]">
              Interactive document navigation for authorized referral packets. No patient identifiers appear on the cover.
            </p>
          </div>
        </div>

        <label className="flex w-full flex-col gap-1 text-[11px] font-semibold text-[#b8c8d6] sm:w-auto sm:flex-row sm:items-center sm:gap-2">
          <span>Referral:</span>
          <select
            aria-label="Select referral packet"
            value={activeId}
            onChange={(e) => onSelectReferralId(e.target.value)}
            className="w-full max-w-full rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 font-mono text-[11px] text-[#eaf7fc] focus:border-[#23c7b7] focus:outline-none sm:w-auto sm:max-w-[260px]"
          >
            {packets.map((p) => (
              <option key={p.id} value={p.id}>
                {(p.public_token_reference ?? p.mission_code)} · {p.status}
              </option>
            ))}
          </select>
        </label>
      </div>

      {unauthorized ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#ff4d61]/45 bg-[#261621] p-4 text-xs text-[#fecdd3]"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
          <div>
            <p className="font-bold text-white">Access restricted</p>
            <p className="mt-1">
              You are not authorized to view this referral packet. Protected document contents are withheld.
            </p>
          </div>
        </div>
      ) : isExpired ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#ffb547]/45 bg-[#2a2114]/70 p-4 text-xs text-[#fde68a]"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#ffd38f]" aria-hidden="true" />
          <div>
            <p className="font-bold text-white">Referral expired or unavailable</p>
            <p className="mt-1">
              Referral <span className="font-mono">{activeSummary.public_token_reference ?? activeSummary.mission_code}</span> is marked{' '}
              <span className="font-mono">{activeSummary.status}</span>. Document preview is paused until a current referral is authorized.
            </p>
          </div>
        </div>
      ) : (
        <FrostedClinicalFolder
          title="Clinical Referral Packet"
          referenceCode={activeSummary.public_token_reference ?? activeSummary.mission_code}
          organizationLabel={activeSummary.sending_org_name.replace(/\s*\[DEMO\]/gi, '')}
          packetStatus={activeSummary.status}
          lastUpdatedLabel={formatIstDateTime(activeSummary.updated_at)}
          trustnetStatus={trustnetLabel}
          footerLabel={`v${activeSummary.current_packet_version} · Authorized clinical view`}
          sheets={sheets}
          loading={loading}
          error={error}
          onRetry={() => loadPacket(activeId)}
          emptyMessage="No supporting documents have been attached to this referral."
          primaryActionLabel="Open Full Clinical Review"
          onPrimaryAction={() => onOpenFullReview(activeId)}
          disclaimer="This folder is a read-only clinical document preview. Editing, authoring notes, clarifications, and formal reviews occur in the Full Clinical Review workflow."
        />
      )}
    </section>
  );
}
