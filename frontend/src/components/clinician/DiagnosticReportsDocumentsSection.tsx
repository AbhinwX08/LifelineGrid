import {
  AlertTriangle,
  ArrowRight,
  FileCheck2,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { ClinicianDocumentRow } from '../../services/clinician.service';
import { formatIstDateTime } from '../../utils/datetime';
import { formatReadableCode } from '../../utils/mission-display';
import {
  AnimatedClinicalCard,
  type ClinicalCardVariant,
} from '../ui/animated-clinical-card';

interface DiagnosticReportsDocumentsSectionProps {
  documents: ClinicianDocumentRow[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenReferralReview: () => void;
}

function getFileNameFromStorageKey(storageKey: string | null | undefined): string {
  const cleaned = storageKey?.trim();
  if (!cleaned) return 'Document reference unavailable';
  const segments = cleaned.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? cleaned;
}

function getDocumentVariant(kind: string | null | undefined): ClinicalCardVariant {
  const normalized = kind?.trim().toUpperCase() ?? '';
  if (normalized === 'CONSENT_RECORD') return 'green';
  if (normalized === 'REFERRAL_SUMMARY') return 'blue';
  return 'neutral';
}

function getDocumentIcon(kind: string | null | undefined) {
  const normalized = kind?.trim().toUpperCase() ?? '';
  if (normalized === 'CONSENT_RECORD') {
    return <ShieldCheck className="h-4 w-4" />;
  }
  if (normalized === 'REFERRAL_SUMMARY') {
    return <FileCheck2 className="h-4 w-4" />;
  }
  return <FileText className="h-4 w-4" />;
}

export function DiagnosticReportsDocumentsSection({
  documents,
  loading = false,
  error = null,
  onRetry,
  onOpenReferralReview,
}: DiagnosticReportsDocumentsSectionProps) {
  const totalCount = documents.length;

  // Group strictly by the actual backend `document_kind` classification.
  const grouped = documents.reduce<Record<string, ClinicianDocumentRow[]>>((acc, doc) => {
    const key = doc.document_kind?.trim() || 'UNSPECIFIED';
    if (!acc[key]) acc[key] = [];
    acc[key].push(doc);
    return acc;
  }, {});
  const groupKeys = Object.keys(grouped).sort();

  return (
    <section
      className="lg-clin-panel overflow-hidden p-4 sm:p-5"
      aria-labelledby="diagnostic-reports-heading"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/30 bg-[#092337] text-[#27e8f2]">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="diagnostic-reports-heading"
              className="font-display text-base font-bold tracking-tight text-[#eaf7fc]"
            >
              Diagnostic Reports &amp; Referral Documents
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#27e8f2]/35 bg-[#092337] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7ef2d4]">
              <span className="text-[#eaf7fc]">{totalCount}</span>
              <span className="text-[#96b3c4]">{totalCount === 1 ? 'Document' : 'Documents'}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenReferralReview}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27e8f2]/35 bg-[#092337] px-3 py-1.5 text-xs font-semibold text-[#9cf4fa] transition-colors hover:border-[#27e8f2]/70 hover:bg-[#0d334c]"
        >
          <span>Open Referral Packet Review</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Body States */}
      <div className="mt-4">
        {loading ? (
          <div className="grid gap-3 md:grid-cols-2" role="status" aria-label="Loading documents">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-[#17445b]/50 bg-[#092337]/40"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-[#ff4d61]/35 bg-[#ff4d61]/10 px-4 py-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
              <p className="text-sm text-[#ffd6dc]">
                Unable to load diagnostic reports and referral documents. Please try again.
              </p>
            </div>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#ff4d61]/45 bg-[#1b1220] px-3 py-1.5 text-xs font-semibold text-[#ffd6dc] transition-colors hover:border-[#ff4d61]/80"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            ) : null}
          </div>
        ) : totalCount === 0 ? (
          <div className="rounded-xl border border-dashed border-[#17445b] bg-[#061c2c] p-5 text-xs text-[#c6dce8]">
            <p className="font-bold text-[#eaf7fc]">
              No external diagnostic PDFs or imaging studies attached
            </p>
            <p className="mt-1 leading-relaxed text-[#96b3c4]">
              PACS/LIS diagnostic feeds are not configured in this deployment. Authorized clinicians
              can review versioned referral packets directly in Handover Records.
            </p>
            <button
              type="button"
              onClick={onOpenReferralReview}
              className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#077d73] px-3.5 py-2 text-xs font-bold text-white transition-all hover:brightness-110"
            >
              <span>Open Referral Packet Review</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {groupKeys.map((groupKey) => {
              const items = grouped[groupKey] ?? [];
              const groupLabel = formatReadableCode(groupKey, 'Other Documents');
              const variant = getDocumentVariant(groupKey);

              return (
                <div key={groupKey} className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#9db9c9]">
                      {groupLabel}
                    </h3>
                    <span className="rounded-full border border-[#17445b] bg-[#092337] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#cde2ed]">
                      {items.length}
                    </span>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    {items.map((doc) => {
                      const fileName = getFileNameFromStorageKey(doc.storage_key);
                      const visibilityLabel = formatReadableCode(doc.visibility_scope, 'Authorized');

                      return (
                        <AnimatedClinicalCard
                          key={doc.id}
                          disableTilt
                          variant={variant}
                          icon={getDocumentIcon(doc.document_kind)}
                          identifier={doc.mission_code ?? 'Mission not linked'}
                          category={groupLabel}
                          title={fileName}
                          status={{
                            label: visibilityLabel,
                            tone: variant,
                          }}
                          metadata={[
                            {
                              label: 'Created',
                              value: doc.created_at
                                ? formatIstDateTime(doc.created_at)
                                : 'Not available',
                              mono: true,
                            },
                            {
                              label: 'Storage Reference',
                              value: doc.storage_key || 'Not available',
                              mono: true,
                            },
                          ]}
                          className="p-3.5 sm:p-4"
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <p className="border-t border-[#17445b]/50 pt-3 text-[11px] text-[#8eb0c3]">
              External PACS/LIS diagnostic feeds are not connected in this deployment. Documents
              shown reflect metadata authorized for your current clinician workspace.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
