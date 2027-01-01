import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Wrench } from 'lucide-react';
import {
  fetchMyAmbulanceMaintenanceApi,
  fetchVehicleBoundMaintenanceApi,
  type AmbulanceMaintenanceHistoryDto,
} from '../../services/crew.service';

export function CrewMaintenancePanel({ ambulanceId }: { ambulanceId?: string | null } = {}) {
  const [data, setData] = useState<AmbulanceMaintenanceHistoryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = ambulanceId
        ? await fetchVehicleBoundMaintenanceApi(ambulanceId, signal)
        : await fetchMyAmbulanceMaintenanceApi(signal);
      if (!signal?.aborted) setData(res);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : 'Maintenance history unavailable.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [ambulanceId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <section
      aria-labelledby="crew-maintenance-heading"
      className="rounded-2xl border border-[#17445b] bg-[#061a2b]/90 p-4 text-[#eaf7fc]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 id="crew-maintenance-heading" className="text-sm font-bold">
            Assigned Vehicle Maintenance
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] px-2 py-1 text-xs text-[#b8d4e3] hover:border-[#27e8f2]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading ? (
        <p className="mt-2 text-xs text-[#96b3c4]" role="status">
          Loading maintenance records…
        </p>
      ) : error ? (
        <p className="mt-2 rounded-lg border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
          {error}
        </p>
      ) : data ? (
        <div className="mt-3 space-y-2 text-xs">
          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
              data.dispatchRestriction.isRestrictedByMaintenance
                ? 'border-rose-500/50 bg-rose-950/30 text-rose-100'
                : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-100'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>{data.vehicleCode}:</strong>{' '}
              {data.dispatchRestriction.isRestrictedByMaintenance
                ? 'Dispatch restricted by active maintenance.'
                : 'No blocking maintenance restriction.'}
            </span>
          </div>
          <p className="text-[11px] text-[#96b3c4]">{data.dispatchRestriction.precedenceRule}</p>
          {data.records.length === 0 ? (
            <p className="text-[#96b3c4]">No maintenance records on file.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.records.slice(0, 5).map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b] bg-[#092337] px-3 py-2"
                >
                  <span>
                    <strong className="text-[#eaf7fc]">{r.maintenance_type}</strong> · {r.service_date}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="rounded-full border border-[#1d546e] px-2 py-0.5 text-[10px] font-semibold">
                      {r.maintenance_status}
                    </span>
                    {r.is_demo || r.is_synthetic ? (
                      <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                        DEMO
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
