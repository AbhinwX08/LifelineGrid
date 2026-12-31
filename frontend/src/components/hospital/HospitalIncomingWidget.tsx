import { useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, Truck, X } from 'lucide-react';
import type { ReferralRecord } from '../../services/referrals.service';
import { formatIstTime } from '../../utils/datetime';

interface HospitalIncomingWidgetProps {
  incomingReferrals: ReferralRecord[];
  lastUpdatedAt: string | null;
  onOpenFullQueue: () => void;
}

export function HospitalIncomingWidget({
  incomingReferrals,
  lastUpdatedAt,
  onOpenFullQueue,
}: HospitalIncomingWidgetProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const count = incomingReferrals.length;
  const awaitingCount = incomingReferrals.filter(
    (r) => r.status === 'PENDING' || r.status === 'SUBMITTED' || r.status === 'NEEDS_CLARIFICATION'
  ).length;
  const acceptedCount = incomingReferrals.filter((r) => r.status === 'ACCEPTED').length;

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return (
    <>
      {/* Compact Interactive Incoming Ambulance Indicator (replaces oversized empty box) */}
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={drawerOpen}
        aria-label={`Open incoming ambulances panel (${count} active incoming)`}
        className="lg-hosp-panel group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:border-[#27e8f2]/70 hover:bg-[#08263b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#27e8f2]/35 bg-[#0a2f43] text-[#27e8f2]">
            <Truck className="h-5 w-5" aria-hidden="true" />
            {count > 0 ? (
              <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#e11d48] px-1 font-mono text-[9.5px] font-bold text-white">
                {count}
              </span>
            ) : null}
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-bold text-[#eaf7fc]">
              Incoming Ambulances
            </p>
            <p className="truncate font-mono text-[10px] text-[#96b3c4]">
              {count === 0
                ? '0 active incoming referrals'
                : `${awaitingCount} awaiting · ${acceptedCount} accepted`}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {lastUpdatedAt ? (
            <span className="hidden font-mono text-[9px] text-[#7c99aa] sm:inline">
              {formatIstTime(lastUpdatedAt)}
            </span>
          ) : null}
          <ChevronRight
            className="h-4 w-4 text-[#7c99aa] transition-transform group-hover:translate-x-0.5 group-hover:text-[#27e8f2]"
            aria-hidden="true"
          />
        </div>
      </button>

      {/* Expandable Incoming Ambulances Drawer */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Incoming Ambulances Panel"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="flex h-full w-full max-w-lg flex-col border-l border-[#1d546e] bg-[#051828] shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#17445b] bg-[#061e30] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Truck className="h-4.5 w-4.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                  <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                    Incoming Ambulances
                  </h2>
                  <span className="rounded-full border border-[#27e8f2]/45 bg-[#27e8f2]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#7ef2f7]">
                    {count}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#96b3c4]">
                  Active incoming referrals addressed to this hospital (excludes completed/cancelled).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close incoming ambulances panel"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {/* Glanceable 3-Tile ER Arrival Strip (real ReferralRecord fields only) */}
              {incomingReferrals[0] ? (() => {
                const lead = incomingReferrals[0];
                const hasEta =
                  lead.etaMinSeconds !== null && lead.etaMaxSeconds !== null;
                const etaLabel = hasEta
                  ? `${Math.max(1, Math.round(lead.etaMinSeconds! / 60))}–${Math.max(1, Math.round(lead.etaMaxSeconds! / 60))} min`
                  : 'Unavailable';
                return (
                  <section
                    aria-label="Lead incoming ER arrival overview"
                    className="grid grid-cols-1 gap-2 rounded-xl border border-[#1d546e] bg-[#061f32] p-3 sm:grid-cols-3"
                  >
                    <div className="rounded-lg border border-[#17445b] bg-[#041726] p-2.5">
                      <p className="font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-[#8eb0c3]">
                        1. Ambulance ETA
                      </p>
                      <p className="mt-1 font-display text-sm font-extrabold text-[#7eefff]">
                        {etaLabel}
                      </p>
                      <p className="mt-0.5 font-mono text-[9px] text-[#96b3c4]">
                        {hasEta
                          ? `${lead.isSimulatedEta ? 'SIMULATED' : 'ESTIMATED'}${lead.etaUpdatedAt ? ` · ${formatIstTime(lead.etaUpdatedAt)}` : ''}`
                          : 'No ETA reported'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#17445b] bg-[#041726] p-2.5">
                      <p className="font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-[#8eb0c3]">
                        2. Crew / Unit
                      </p>
                      <p className="mt-1 truncate font-display text-sm font-extrabold text-[#eaf7fc]">
                        {lead.assignedAmbulanceCode ?? 'Unassigned'}
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-[9px] ${
                          lead.crewCertification?.status === 'VERIFIED_CURRENT'
                            ? 'text-[#34d399]'
                            : lead.crewCertification?.status === 'SUSPENDED' ||
                                lead.crewCertification?.status === 'EXPIRED'
                              ? 'text-[#fda4af]'
                              : lead.crewCertification?.status === 'NO_CREW_ASSIGNED'
                                ? 'text-[#96b3c4]'
                                : 'text-[#fbbf24]'
                        }`}
                      >
                        {lead.unitTrustStatus ? `Unit ${lead.unitTrustStatus}` : lead.arrivalStatus || 'UNCONFIRMED'}
                        {' · '}
                        {lead.crewCertification?.label ?? 'Crew cert unverified'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#17445b] bg-[#041726] p-2.5">
                      <p className="font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-[#8eb0c3]">
                        3. Prep Checklist
                      </p>
                      {lead.requiredSetupTags && lead.requiredSetupTags.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {lead.requiredSetupTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded border border-[#00c99a]/40 bg-[#072622] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#7ef2d4]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs font-semibold text-[#96b3c4]">
                          Not specified
                        </p>
                      )}
                      <p className="mt-0.5 font-mono text-[9px] text-[#8eb0c3]">
                        {lead.missionCode}
                      </p>
                    </div>
                  </section>
                );
              })() : null}

              {count === 0 ? (
                <div className="rounded-xl border border-dashed border-[#17445b] bg-[#061c2c] p-6 text-center">
                  <Truck className="mx-auto h-7 w-7 text-[#4c7288]" aria-hidden="true" />
                  <p className="mt-2 text-xs font-semibold text-[#eaf7fc]">
                    No active incoming ambulances
                  </p>
                  <p className="mt-1 text-[11px] text-[#96b3c4]">
                    Completed, cancelled, and declined referrals are excluded from this count.
                  </p>
                </div>
              ) : (
                incomingReferrals.map((r) => {
                  const etaText =
                    r.etaMaxSeconds != null
                      ? `~${Math.max(1, Math.round(r.etaMaxSeconds / 60))}m ${r.isSimulatedEta ? '(SIM)' : 'ETA'}`
                      : 'ETA unavailable';
                  const tone =
                    r.status === 'PENDING' || r.status === 'SUBMITTED'
                      ? 'border-l-[#ff4d61]'
                      : r.status === 'NEEDS_CLARIFICATION'
                        ? 'border-l-[#ffb547]'
                        : 'border-l-[#00c99a]';
                  return (
                    <div
                      key={r.id}
                      className={`rounded-xl border border-[#17445b] border-l-4 ${tone} bg-[#061c2c] p-3.5 text-xs`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#eaf7fc]">{r.missionCode}</span>
                        <span className="rounded-full bg-[#0d2b40] px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2f7]">
                          {r.status.replaceAll('_', ' ')}
                        </span>
                      </div>
                      <dl className="mt-2 grid grid-cols-2 gap-2 text-[10.5px]">
                        <div>
                          <dt className="text-[#7c99aa]">Capability</dt>
                          <dd className="font-semibold text-[#d4e7f0]">
                            {r.requiredCapabilityCode.replaceAll('_', ' ')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#7c99aa]">Assigned Unit</dt>
                          <dd className="font-mono font-semibold text-[#eaf7fc]">
                            {r.assignedAmbulanceCode ?? 'Unassigned'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#7c99aa]">ETA Status</dt>
                          <dd className="font-mono text-[#ffd38f]">{etaText}</dd>
                        </div>
                        <div>
                          <dt className="text-[#7c99aa]">Referral Ref</dt>
                          <dd className="truncate font-mono text-[#96b3c4]">{r.id.slice(0, 8)}</dd>
                        </div>
                      </dl>
                    </div>
                  );
                })
              )}
            </div>

            <div className="border-t border-[#17445b] bg-[#061e30] px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenFullQueue();
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#077d73] py-2.5 text-xs font-bold text-white hover:brightness-110"
              >
                <span>Open Full ED &amp; Incoming Queue</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
