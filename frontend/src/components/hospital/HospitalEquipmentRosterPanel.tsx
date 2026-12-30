import { useCallback, useEffect, useState } from 'react';
import { PackageCheck, RefreshCw, Users } from 'lucide-react';
import {
  fetchHospitalClinicianRostersApi,
  fetchHospitalEquipmentApi,
  updateHospitalEquipmentApi,
  type HospitalClinicianRosterListDto,
  type HospitalEquipmentListDto,
} from '../../services/hospital-ops.service';

export function HospitalEquipmentRosterPanel() {
  const [equipment, setEquipment] = useState<HospitalEquipmentListDto | null>(null);
  const [rosters, setRosters] = useState<HospitalClinicianRosterListDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [eqData, rosterData] = await Promise.all([
        fetchHospitalEquipmentApi(
          statusFilter ? { operationalStatus: statusFilter, limit: 30 } : { limit: 30 },
          signal
        ),
        fetchHospitalClinicianRostersApi(signal),
      ]);
      if (signal?.aborted) return;
      setEquipment(eqData);
      setRosters(rosterData);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : 'Unable to load equipment and roster data.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleStatusChange = async (equipmentId: string, nextStatus: string) => {
    if (busyId) return;
    setBusyId(equipmentId);
    setError(null);
    try {
      await updateHospitalEquipmentApi(equipmentId, { operationalStatus: nextStatus });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update equipment status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Equipment inventory */}
      <section
        aria-labelledby="hosp-equipment-heading"
        className="rounded-2xl border border-[#17445b] bg-[#061a2b]/90 p-4 text-[#eaf7fc]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 id="hosp-equipment-heading" className="text-sm font-bold">
              Equipment Inventory
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="hosp-eq-filter" className="sr-only">
              Filter equipment by operational status
            </label>
            <select
              id="hosp-eq-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#17445b] bg-[#092337] px-2 py-1 text-xs text-[#eaf7fc]"
            >
              <option value="">All statuses</option>
              <option value="AVAILABLE">AVAILABLE</option>
              <option value="IN_USE">IN_USE</option>
              <option value="UNDER_MAINTENANCE">UNDER_MAINTENANCE</option>
              <option value="OUT_OF_SERVICE">OUT_OF_SERVICE</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
            <button
              type="button"
              onClick={() => void load()}
              aria-label="Refresh equipment inventory"
              className="cursor-pointer rounded-lg border border-[#17445b] p-1 text-[#b8d4e3] hover:border-[#27e8f2]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {equipment ? (
          <p className="mt-1.5 text-[11px] text-[#96b3c4]">{equipment.availabilityNote}</p>
        ) : null}
        {error ? (
          <p className="mt-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200" role="alert">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p className="mt-3 text-xs text-[#96b3c4]" role="status">
            Loading equipment…
          </p>
        ) : !equipment || equipment.equipment.length === 0 ? (
          <p className="mt-3 text-xs text-[#96b3c4]">No equipment records match this filter.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {equipment.equipment.slice(0, 8).map((eq) => (
              <li
                key={eq.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b] bg-[#092337] px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#eaf7fc]">
                    {eq.equipment_name}{' '}
                    <span className="font-normal text-[#96b3c4]">×{eq.quantity}</span>
                  </p>
                  <p className="text-[11px] text-[#96b3c4]">
                    {eq.equipment_category}
                    {eq.department_name ? ` · ${eq.department_name}` : ''}
                    {eq.is_demo || eq.is_synthetic ? ' · DEMO' : ''}
                  </p>
                </div>
                <select
                  aria-label={`Operational status for ${eq.equipment_name}`}
                  disabled={busyId === eq.id}
                  value={eq.operational_status}
                  onChange={(e) => void handleStatusChange(eq.id, e.target.value)}
                  className="rounded border border-[#1d546e] bg-[#061a2b] px-2 py-1 text-[11px] text-[#eaf7fc] disabled:opacity-50"
                >
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="IN_USE">IN_USE</option>
                  <option value="RESERVED">RESERVED</option>
                  <option value="UNDER_MAINTENANCE">UNDER_MAINTENANCE</option>
                  <option value="OUT_OF_SERVICE">OUT_OF_SERVICE</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                </select>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Clinician roster (no private leave details exposed) */}
      <section
        aria-labelledby="hosp-roster-heading"
        className="rounded-2xl border border-[#17445b] bg-[#061a2b]/90 p-4 text-[#eaf7fc]"
      >
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 id="hosp-roster-heading" className="text-sm font-bold">
            Affiliated Clinician Roster
          </h2>
        </div>
        {rosters ? (
          <p className="mt-1.5 text-[11px] text-[#96b3c4]">{rosters.presenceNote}</p>
        ) : null}
        {loading ? (
          <p className="mt-3 text-xs text-[#96b3c4]" role="status">
            Loading rosters…
          </p>
        ) : !rosters || rosters.clinicians.length === 0 ? (
          <p className="mt-3 text-xs text-[#96b3c4]">No affiliated clinicians recorded.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {rosters.clinicians.slice(0, 8).map((c) => (
              <li
                key={`${c.clinician_profile_id}-${c.department_id ?? 'all'}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b] bg-[#092337] px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#eaf7fc]">{c.display_name}</p>
                  <p className="text-[11px] text-[#96b3c4]">
                    {c.specialty_area}
                    {c.department_name ? ` · ${c.department_name}` : ''}
                  </p>
                </div>
                <span className="flex items-center gap-1.5 text-[10px] font-semibold">
                  {c.has_approved_leave_now ? (
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-200">
                      UNAVAILABLE (SCHEDULED)
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#27e8f2]/15 px-2 py-0.5 text-[#7ef2f7]">
                      {c.upcoming_on_call_count} on-call
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
