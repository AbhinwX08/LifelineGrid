import { RefreshCw } from 'lucide-react';
import { formatIstTime } from '../../utils/datetime';
import { Mark, MarkerText } from '../ui/kokonut-marker-text';
import { useCallback, useEffect, useState } from 'react';
import {
  configureBedLedgerApi,
  fetchBedLedgerSummaryApi,
  fetchHospitalCapacityReconciliationApi,
  reconcileBedLedgerApi,
  reserveHospitalBedApi,
  transitionBedReservationApi,
  type BedCategory,
  type BedLedgerSummaryPayload,
  type HospitalCapacityReconciliationDto,
  type HospitalDepartmentCapacity,
} from '../../services/hospital-ops.service';

export interface AcceptedReferralOption {
  referralId: string;
  careMissionId: string;
  missionCode: string;
}

const BED_CATEGORIES: BedCategory[] = ['ED', 'ICU', 'GENERAL', 'HDU', 'ISOLATION', 'PEDIATRIC'];

export function HospitalBedLedgerPanel({
  departments,
  acceptedReferrals = [],
}: {
  departments: HospitalDepartmentCapacity[];
  acceptedReferrals?: AcceptedReferralOption[];
}) {
  const [summary, setSummary] = useState<BedLedgerSummaryPayload | null>(null);
  const [reconciliation, setReconciliation] = useState<HospitalCapacityReconciliationDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [cfgDept, setCfgDept] = useState('');
  const [cfgCat, setCfgCat] = useState<BedCategory>('ICU');
  const [cfgTotal, setCfgTotal] = useState('4');
  const [resMissionId, setResMissionId] = useState('');
  const [resDept, setResDept] = useState('');
  const [resCat, setResCat] = useState<BedCategory>('ED');
  const [resNotes, setResNotes] = useState('');
  const [resIdempotencyKey, setResIdempotencyKey] = useState(() => `bedres-${crypto.randomUUID()}`);

  const deptMap = new Map(departments.map((d) => [d.department_id, d.display_name]));

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErr(null);
    try {
      const [data, recon] = await Promise.all([
        fetchBedLedgerSummaryApi(signal),
        fetchHospitalCapacityReconciliationApi(signal).catch(() => null),
      ]);
      setSummary(data);
      if (recon && !signal?.aborted) setReconciliation(recon);
    } catch (e) {
      if (!signal?.aborted) {
        setErr(e instanceof Error ? e.message : 'Unable to load atomic bed ledger.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!cfgDept && departments[0]) {
      setCfgDept(departments[0].department_id);
    }
    if (!resDept && departments[0]) {
      setResDept(departments[0].department_id);
    }
  }, [cfgDept, resDept, departments]);

  async function handleReserve(e: React.FormEvent) {
    e.preventDefault();
    if (!resDept) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const selectedRef = acceptedReferrals.find((r) => r.careMissionId === resMissionId) ?? null;
      await reserveHospitalBedApi({
        departmentId: resDept,
        bedCategory: resCat,
        careMissionId: selectedRef?.careMissionId ?? null,
        referralRequestId: selectedRef?.referralId ?? null,
        ttlMinutes: 60,
        idempotencyKey: resIdempotencyKey,
        notes: resNotes.trim() || undefined,
      });
      setResNotes('');
      setResIdempotencyKey(`bedres-${crypto.randomUUID()}`);
      setMsg(
        selectedRef
          ? `Reserved ${resCat} bed for mission ${selectedRef.missionCode}. Use Admit (Consume) to record admission.`
          : `Reserved ${resCat} bed. Use Admit (Consume) to record admission.`
      );
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to reserve bed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfigure(e: React.FormEvent) {
    e.preventDefault();
    if (!cfgDept) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await configureBedLedgerApi({
        departmentId: cfgDept,
        bedCategory: cfgCat,
        totalBeds: Number(cfgTotal),
        reason: 'Configured via hospital bed management dashboard',
      });
      setMsg(`Updated ${cfgCat} ledger capacity to ${cfgTotal}.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to configure bed ledger.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTransition(
    reservationId: string,
    action: 'ADMIT' | 'DISCHARGE' | 'RELEASE' | 'CANCEL'
  ) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await transitionBedReservationApi(reservationId, action);
      setMsg(`Reservation ${action.toLowerCase()} completed.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to update reservation.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReconcile() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const rep = await reconcileBedLedgerApi();
      setMsg(
        `Reconciled ${rep.checkedLedgers} ledger(s): ${rep.expiredReleasedCount} expired hold(s) released (${rep.isConsistent ? 'consistent' : 'discrepancy found'}).`
      );
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to reconcile bed ledger.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lg-hosp-panel space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#eaf7fc]">
            Atomic Bed Ledger &amp; Reservations
          </h2>
          <p className="text-xs text-[#96b3c4]">
            {summary?.disclaimer ??
              'Synthetic demonstration bed ledger — reservation does not equal admission.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || loading || !summary?.available}
            onClick={() => void handleReconcile()}
            className="cursor-pointer rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs font-semibold text-[#7ef2d4] disabled:opacity-40"
          >
            Reconcile Expired
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {err ? (
        <p role="alert" className="rounded-lg bg-[#ff4d61]/18 p-2.5 text-xs text-[#ff9aa6]">
          {err}
        </p>
      ) : null}

      {reconciliation ? (
        <div className="rounded-xl border border-[#1d546e] bg-[#061a2b]/80 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#eaf7fc]">
              Legacy vs Bed-Ledger Reconciliation
            </span>
            <span className="rounded-full border border-amber-400/45 bg-amber-950/30 px-2 py-0.5 text-[10px] font-bold text-amber-200">
              {reconciliation.cutoverGate.canCutoverToBedLedger
                ? 'CUTOVER GATE READY'
                : 'LEGACY CAPACITY ACTIVE · CUTOVER BLOCKED'}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[#96b3c4]">
            {reconciliation.cutoverGate.legacyOnlyCount} legacy-only ·{' '}
            {reconciliation.cutoverGate.matchedCount} matched ·{' '}
            {reconciliation.cutoverGate.mismatchCount} mismatch ·{' '}
            {reconciliation.cutoverGate.unverifiedCount} unverified
          </p>
          {reconciliation.cutoverGate.blockingReasons.length > 0 ? (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[#ffd38f]">
              {reconciliation.cutoverGate.blockingReasons.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {msg ? (
        <p role="status" className="rounded-lg bg-[#00c99a]/18 p-2.5 text-xs text-[#7ef2d4]">
          {msg}
        </p>
      ) : null}

      {summary && !summary.available ? (
        <MarkerText
          as="div"
          gap={160}
          className="rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 p-3 text-xs text-[#fde68a]"
        >
          <strong>
            <Mark type="highlight" color="#f59e0b" className="text-[#fef3c7]">
              LEDGER_UNAVAILABLE:
            </Mark>
          </strong>{' '}
          Migration <code>0017_hospital_bed_ledger.sql</code> is not applied in this database
          environment. Capacity is{' '}
          <Mark type="underline" color="#fbbf24" strokeWidth={2}>
            intentionally not fabricated
          </Mark>
          .
        </MarkerText>
      ) : null}

      {summary?.available ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ['Registered', summary.totals.totalBeds, 'text-[#eaf7fc]'],
              ['Occupied', summary.totals.occupiedBeds, 'text-[#a9c2d0]'],
              ['Reserved', summary.totals.reservedBeds, 'text-[#fbbf24]'],
              ['Available', summary.totals.availableBeds, 'text-[#7ef2d4]'],
              ['Expired Holds', summary.totals.expiredPendingCount, 'text-[#ff9aa6]'],
            ].map(([label, val, color]) => (
              <div
                key={String(label)}
                className="rounded-lg border border-[#17445b]/80 bg-[#061a2b]/80 p-3"
              >
                <p className="font-mono text-[10px] uppercase text-[#96b3c4]">{label}</p>
                <p className={`mt-1 font-mono text-lg font-bold ${color}`}>{val}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleConfigure} className="grid gap-2 sm:grid-cols-[1fr_130px_90px_auto]">
            <select
              value={cfgDept}
              onChange={(e) => setCfgDept(e.target.value)}
              className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
            >
              {departments.map((d) => (
                <option key={d.department_id} value={d.department_id}>
                  {d.display_name}
                </option>
              ))}
            </select>
            <select
              value={cfgCat}
              onChange={(e) => setCfgCat(e.target.value as BedCategory)}
              className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
            >
              {BED_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={5000}
              value={cfgTotal}
              onChange={(e) => setCfgTotal(e.target.value)}
              className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
            />
            <button
              type="submit"
              disabled={busy || !cfgDept}
              className="cursor-pointer rounded-lg bg-[#00c99a] px-3 py-1.5 text-xs font-bold text-[#04241c] disabled:opacity-40"
            >
              Save Ledger
            </button>
          </form>

          {summary.ledgers.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#eaf7fc]">
                <thead>
                  <tr className="border-b border-[#17445b] font-mono text-[10px] uppercase text-[#96b3c4]">
                    <th className="py-2 pr-3">Department</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Total</th>
                    <th className="py-2 pr-3">Occupied</th>
                    <th className="py-2 pr-3">Reserved</th>
                    <th className="py-2">Available</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/60">
                  {summary.ledgers.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3">{deptMap.get(l.department_id) ?? l.department_id}</td>
                      <td className="py-2 pr-3 font-mono">{l.bed_category}</td>
                      <td className="py-2 pr-3 font-mono">{l.total_beds}</td>
                      <td className="py-2 pr-3 font-mono">{l.occupied_beds}</td>
                      <td className="py-2 pr-3 font-mono text-[#fbbf24]">{l.reserved_beds}</td>
                      <td className="py-2 font-mono font-bold text-[#7ef2d4]">{l.available_beds}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#96b3c4]">No category bed ledgers configured yet.</p>
          )}

          {summary.ledgers.length > 0 ? (
            <form
              onSubmit={handleReserve}
              className="grid gap-2 rounded-xl border border-[#1d546e] bg-[#061a2b]/65 p-3 sm:grid-cols-[1fr_1fr_110px_1fr_auto]"
            >
              <select
                aria-label="Linked mission referral"
                value={resMissionId}
                onChange={(e) => {
                  setResMissionId(e.target.value);
                  setResIdempotencyKey(`bedres-${crypto.randomUUID()}`);
                }}
                className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              >
                <option value="">General / unlinked bed hold</option>
                {acceptedReferrals.map((r) => (
                  <option key={r.referralId} value={r.careMissionId}>
                    Mission {r.missionCode}
                  </option>
                ))}
              </select>
              <select
                aria-label="Reservation department"
                value={resDept}
                onChange={(e) => {
                  setResDept(e.target.value);
                  setResIdempotencyKey(`bedres-${crypto.randomUUID()}`);
                }}
                className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              >
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.display_name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Reservation bed category"
                value={resCat}
                onChange={(e) => {
                  setResCat(e.target.value as BedCategory);
                  setResIdempotencyKey(`bedres-${crypto.randomUUID()}`);
                }}
                className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              >
                {BED_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={resNotes}
                onChange={(e) => setResNotes(e.target.value)}
                placeholder="Admission/bay note (optional)"
                className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              />
              <button
                type="submit"
                disabled={busy || !resDept}
                className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#00a99d] disabled:opacity-40"
              >
                Reserve Bed
              </button>
            </form>
          ) : null}

          {summary.activeReservations.length > 0 ? (
            <div className="space-y-2 pt-2">
              <h3 className="font-mono text-[11px] font-bold uppercase text-[#96b3c4]">
                Active Reservations &amp; Admitted Beds
              </h3>
              {summary.activeReservations.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b]/80 bg-[#061a2b]/70 p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#eaf7fc]">{r.bed_category}</span>
                    <span className="rounded bg-[#17445b] px-1.5 py-0.5 font-mono text-[10px] text-[#7ef2d4]">
                      {r.status}
                    </span>
                    {r.mission_code ? (
                      <span className="rounded border border-[#27e8f2]/35 bg-[#0d2b40] px-1.5 py-0.5 font-mono text-[10px] text-[#27e8f2]">
                        {r.mission_code}
                      </span>
                    ) : null}
                    {r.expires_at && r.status === 'RESERVED' ? (
                      <span className="text-[11px] text-[#96b3c4]">
                        Expires {formatIstTime(r.expires_at)}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex gap-1.5">
                    {r.status === 'RESERVED' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTransition(r.id, 'ADMIT')}
                          className="cursor-pointer rounded bg-[#00c99a] px-2 py-1 text-[10px] font-bold text-[#04241c]"
                        >
                          Admit (Consume)
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTransition(r.id, 'RELEASE')}
                          className="cursor-pointer rounded border border-[#17445b] px-2 py-1 text-[10px] text-[#eaf7fc]"
                        >
                          Release
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTransition(r.id, 'CANCEL')}
                          className="cursor-pointer rounded border border-[#ff4d61]/50 px-2 py-1 text-[10px] text-[#ff9aa6]"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTransition(r.id, 'DISCHARGE')}
                        className="cursor-pointer rounded border border-[#17445b] px-2 py-1 text-[10px] text-[#eaf7fc]"
                      >
                        Discharge
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
