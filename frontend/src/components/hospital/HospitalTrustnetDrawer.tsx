import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  HospitalCapabilityRow,
  HospitalOverviewPayload,
} from '../../services/hospital-ops.service';
import { formatIstDateTime } from '../../utils/datetime';
import { isCapacitySnapshotStale } from './hospitalFormatters';

interface HospitalTrustnetDrawerProps {
  open: boolean;
  hospitalName: string;
  trustnet: HospitalOverviewPayload['trustnet'];
  capabilities: HospitalCapabilityRow[];
  onClose: () => void;
}

type CapFilter = 'ALL' | 'VERIFIED_CURRENT' | 'STALE' | 'REPORTED';

function capBadgeClass(state: string): string {
  if (state === 'VERIFIED_CURRENT') return 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]';
  if (state === 'STALE') return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
  return 'border-[#475569]/70 bg-[#112434] text-[#94a8b7]';
}

export function HospitalTrustnetDrawer({
  open,
  hospitalName,
  trustnet,
  capabilities,
  onClose,
}: HospitalTrustnetDrawerProps) {
  const [filter, setFilter] = useState<CapFilter>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const passportExpired = isCapacitySnapshotStale(trustnet.expiry_timestamp);
  const missingEvidenceRef = !trustnet.evidence_reference;

  const counts = useMemo(() => {
    const verified = capabilities.filter((c) => c.verification_state === 'VERIFIED_CURRENT').length;
    const stale = capabilities.filter((c) => c.verification_state === 'STALE').length;
    const reported = capabilities.filter((c) => c.verification_state === 'REPORTED').length;
    return { total: capabilities.length, verified, stale, reported };
  }, [capabilities]);

  const filteredCaps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return capabilities.filter((c) => {
      if (filter !== 'ALL' && c.verification_state !== filter) return false;
      if (!q) return true;
      return (
        c.capability_name.toLowerCase().includes(q) ||
        c.capability_code.toLowerCase().includes(q) ||
        c.capability_category.toLowerCase().includes(q)
      );
    });
  }, [capabilities, filter, search]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="TRUSTNET Verification & Provenance Centre"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#1d546e] bg-[#051828] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#17445b] bg-[#061e30] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {passportExpired ? (
                <ShieldAlert className="h-4.5 w-4.5 shrink-0 text-[#ffb547]" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#00c99a]" aria-hidden="true" />
              )}
              <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                TRUSTNET Verification &amp; Provenance
              </h2>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#96b3c4]">
              {hospitalName.replace(/\s*\[DEMO\]/i, '')} · Latest passport state only (no separate audit-history table)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close TRUSTNET verification panel"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Hospital Passport Card */}
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[9.5px] uppercase text-[#7c99aa]">
                  Hospital Passport · v{trustnet.version_number ?? 1}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#eaf7fc]">
                  {trustnet.verification_category.replaceAll('_', ' ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold ${capBadgeClass(trustnet.verification_status)}`}>
                  {trustnet.verification_status === 'VERIFIED_CURRENT' ? (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {trustnet.verification_status}
                </span>
                {passportExpired ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#ffb547]/50 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    EXPIRED
                  </span>
                ) : null}
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-1 gap-2.5 border-t border-[#14394d] pt-3 text-[11px] sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[9px] uppercase text-[#7c99aa]">Source Channel</dt>
                <dd className="font-mono font-semibold text-[#eaf7fc]">
                  {trustnet.source_channel ?? 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[9px] uppercase text-[#7c99aa]">Verification Method</dt>
                <dd className="font-mono font-semibold text-[#eaf7fc]">
                  {trustnet.verification_method ?? 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[9px] uppercase text-[#7c99aa]">Verified At</dt>
                <dd className="font-mono text-[#eaf7fc]">
                  {formatIstDateTime(trustnet.verification_timestamp)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[9px] uppercase text-[#7c99aa]">Expiry Window</dt>
                <dd className={`font-mono ${passportExpired ? 'font-bold text-[#ffd38f]' : 'text-[#eaf7fc]'}`}>
                  {formatIstDateTime(trustnet.expiry_timestamp)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-mono text-[9px] uppercase text-[#7c99aa]">Evidence Reference</dt>
                <dd className="mt-0.5 font-mono text-[#d4e7f0]">
                  {trustnet.evidence_reference ?? 'No external evidence ref recorded'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-mono text-[9px] uppercase text-[#7c99aa]">Status Reason</dt>
                <dd className="mt-0.5 text-[#c6dce8]">{trustnet.status_reason}</dd>
              </div>
            </dl>

            {missingEvidenceRef ? (
              <p className="mt-3 flex items-start gap-2 rounded-lg border border-[#ffb547]/40 bg-[#2a2114]/65 px-3 py-2 text-[10.5px] leading-snug text-[#fde68a]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong>Provenance note:</strong> Stored DB status is{' '}
                  <code className="font-mono">{trustnet.verification_status}</code> without an external{' '}
                  <code className="font-mono">evidence_reference</code>. Verification is attributed to{' '}
                  <strong>{trustnet.verification_method ?? 'FACILITY_DESK_REPORT'}</strong> via{' '}
                  <strong>{trustnet.source_channel ?? 'HOSPITAL_PORTAL'}</strong>
                  {passportExpired ? ' — and its expiry timestamp has passed.' : '.'}
                </span>
              </p>
            ) : null}
          </div>

          {/* Capability Verification Coverage */}
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xs font-bold text-[#eaf7fc]">
                Facility Capabilities ({counts.verified} / {counts.total} Verified Current)
              </h3>
              <span className="font-mono text-[9.5px] text-[#7c99aa]">
                {counts.stale} stale · {counts.reported} reported
              </span>
            </div>
            <p className="mt-1 text-[10px] text-[#8ba7b8]">
              Verification state is distinct from live bed availability.
            </p>

            <div className="mt-3 space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7c99aa]" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search capability name or code…"
                  aria-label="Search capabilities"
                  className="w-full rounded-lg border border-[#17445b] bg-[#051828] py-1.5 pr-3 pl-9 text-xs text-[#eaf7fc] placeholder-[#7c99aa] focus:border-[#27e8f2] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter capabilities">
                {([
                  ['ALL', 'ALL'],
                  ['VERIFIED_CURRENT', 'VERIFIED'],
                  ['STALE', 'STALE'],
                  ['REPORTED', 'REPORTED'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={filter === key}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-bold ${
                      filter === key
                        ? 'border-[#27e8f2] bg-[#0c394d] text-[#7ef2f7]'
                        : 'border-[#17445b] bg-[#051828] text-[#91a7b6] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <ul className="space-y-2">
                {filteredCaps.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#14394d] bg-[#051828] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#eaf7fc]">{c.capability_name}</p>
                      <p className="font-mono text-[9.5px] text-[#7c99aa]">
                        {c.capability_code} · {c.capability_category}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold ${capBadgeClass(c.verification_state)}`}>
                        {c.verification_state}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[9px] text-[#7c99aa]">
                        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                        {c.last_verified_at ? formatIstDateTime(c.last_verified_at) : 'Unverified'}
                      </span>
                    </div>
                  </li>
                ))}
                {filteredCaps.length === 0 ? (
                  <li className="rounded-lg border border-[#14394d] bg-[#051828] p-4 text-center text-[11px] text-[#96b3c4]">
                    No capabilities match your filter.
                  </li>
                ) : null}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
