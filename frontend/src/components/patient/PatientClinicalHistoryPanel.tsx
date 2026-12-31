import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, FileHeart, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  fetchMyClinicalHistoryCategoryApi,
  fetchMyClinicalSummaryApi,
  type ClinicalHistoryCategory,
  type ClinicalHistoryEntryRow,
  type PatientClinicalSummaryDto,
} from '../../services/patient.service';
import { fetchMyVitalAlertsApi, type PatientVitalAlertDto } from '../../services/vitals.service';

const CATEGORIES: Array<{ key: ClinicalHistoryCategory; label: string }> = [
  { key: 'allergies', label: 'Allergies' },
  { key: 'conditions', label: 'Conditions' },
  { key: 'medications', label: 'Medications' },
  { key: 'procedures', label: 'Procedures' },
  { key: 'immunizations', label: 'Immunizations' },
  { key: 'family-history', label: 'Family History' },
];

function entryTitle(category: ClinicalHistoryCategory, row: ClinicalHistoryEntryRow): string {
  switch (category) {
    case 'allergies':
      return row.allergen_name ?? 'Allergy';
    case 'conditions':
      return row.condition_name ?? 'Condition';
    case 'medications':
      return row.medication_name ?? 'Medication';
    case 'procedures':
      return row.procedure_name ?? 'Procedure';
    case 'immunizations':
      return row.vaccine_name ?? 'Immunization';
    case 'family-history':
      return `${row.relationship ?? 'Relative'} — ${row.condition_name ?? 'Condition'}`;
  }
}

export function PatientClinicalHistoryPanel() {
  const [summary, setSummary] = useState<PatientClinicalSummaryDto | null>(null);
  const [alerts, setAlerts] = useState<PatientVitalAlertDto[]>([]);
  const [activeCategory, setActiveCategory] = useState<ClinicalHistoryCategory>('allergies');
  const [items, setItems] = useState<ClinicalHistoryEntryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummaryAndAlerts = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [sumData, alertData] = await Promise.all([
        fetchMyClinicalSummaryApi(signal),
        fetchMyVitalAlertsApi({ limit: 10 }, signal),
      ]);
      if (signal?.aborted) return;
      setSummary(sumData);
      setAlerts(alertData.alerts);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'Unable to load clinical summary.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  const loadCategory = useCallback(async (cat: ClinicalHistoryCategory, signal?: AbortSignal) => {
    setCategoryLoading(true);
    try {
      const res = await fetchMyClinicalHistoryCategoryApi(cat, { limit: 20, offset: 0 }, signal);
      if (!signal?.aborted) setItems(res.items);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : 'Unable to load clinical history records.');
        setItems([]);
      }
    } finally {
      if (!signal?.aborted) setCategoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSummaryAndAlerts(controller.signal);
    return () => controller.abort();
  }, [loadSummaryAndAlerts]);

  useEffect(() => {
    const controller = new AbortController();
    void loadCategory(activeCategory, controller.signal);
    return () => controller.abort();
  }, [activeCategory, loadCategory]);

  return (
    <section
      aria-labelledby="patient-clinical-history-heading"
      className="rounded-2xl border border-[#d6ebe6] bg-white/95 p-5 text-[#0e2a35] shadow-[0_10px_28px_-18px_rgba(7,82,76,0.18)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e6f5f2] text-[#077d73]">
            <FileHeart className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="patient-clinical-history-heading" className="text-sm font-bold text-[#0e2a35]">
            My Clinical History &amp; Vital Alerts
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadSummaryAndAlerts();
            void loadCategory(activeCategory);
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#cde6e0] bg-[#f4fbf9] px-3 py-1.5 text-xs font-semibold text-[#077d73] transition-colors hover:border-[#077d73] hover:bg-[#e6f5f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#077d73]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading ? (
        <p className="mt-3 text-xs text-[#54757f]" role="status">
          Loading recorded clinical summary…
        </p>
      ) : error ? (
        <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900" role="alert">
          {error}
        </div>
      ) : summary ? (
        <div className="mt-3.5 space-y-3">
          {/* Allergy highlight */}
          <div
            className={`flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              summary.activeAllergies.length > 0
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-[#d6ebe6] bg-[#f4fbf9] text-[#1f4954]'
            }`}
          >
            <ShieldAlert
              className={`h-4 w-4 shrink-0 ${
                summary.activeAllergies.length > 0 ? 'text-amber-600' : 'text-[#077d73]'
              }`}
              aria-hidden="true"
            />
            {summary.noKnownAllergy ? (
              <span>No known allergies recorded.</span>
            ) : summary.activeAllergies.length > 0 ? (
              <span>
                <strong>Active Allergies:</strong>{' '}
                {summary.activeAllergies
                  .map(
                    (a) =>
                      `${a.allergenName} (${a.verificationStatus}${a.isDemo || a.isSynthetic ? ' · DEMO' : ''})`
                  )
                  .join(', ')}
              </span>
            ) : (
              <span>No allergies recorded yet.</span>
            )}
          </div>

          {/* Honest social history disclaimer */}
          {!summary.socialHistoryAvailable ? (
            <p className="text-[11px] leading-relaxed text-[#54757f]">
              {summary.socialHistoryNote} {summary.disclaimer}
            </p>
          ) : null}

          {/* Vital alerts summary */}
          {alerts.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-[#1f4954]">Recent Vital Alerts</h3>
              <ul className="space-y-1.5">
                {alerts.slice(0, 4).map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d6ebe6] bg-[#f5fbf9] px-3 py-2 text-xs text-[#0e2a35]"
                  >
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      <span>{a.alertMessage}</span>
                      {a.isSimulated ? (
                        <span className="rounded border border-amber-300/70 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          SIMULATED
                        </span>
                      ) : null}
                    </span>
                    <span className="rounded-full border border-[#bfe0d9] bg-[#e6f5f2] px-2 py-0.5 text-[10px] font-bold text-[#055851]">
                      {a.severity} · {a.alertStatus}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-[#54757f]">No vital alerts recorded.</p>
          )}

          {/* Category tabs */}
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Clinical history categories">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={activeCategory === c.key}
                onClick={() => setActiveCategory(c.key)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#077d73] ${
                  activeCategory === c.key
                    ? 'border-[#077d73] bg-[#077d73] text-white'
                    : 'border-[#d6ebe6] bg-[#f4fbf9] text-[#456871] hover:border-[#077d73]/60 hover:text-[#0e2a35]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {categoryLoading ? (
            <p className="text-xs text-[#54757f]" role="status">
              Loading {activeCategory}…
            </p>
          ) : items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#c5e2dc] bg-[#f8fcfa] px-3.5 py-3 text-xs text-[#54757f]">
              No {activeCategory} records on file.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {items.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d6ebe6] bg-[#f5fbf9] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0e2a35]">{entryTitle(activeCategory, row)}</p>
                    <p className="mt-0.5 text-[11px] text-[#54757f]">
                      Status: {row.clinical_status ?? row.medication_status ?? row.procedure_status ?? row.relevance_status ?? 'RECORDED'}
                      {row.source_type ? ` · ${row.source_type}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {row.verification_status ? (
                      <span className="rounded-full border border-[#bfe0d9] bg-[#e6f5f2] px-2 py-0.5 text-[10px] font-semibold text-[#055851]">
                        {row.verification_status}
                      </span>
                    ) : null}
                    {row.is_demo || row.is_synthetic ? (
                      <span className="rounded-full border border-amber-300/70 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                        DEMO
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
