import { AlertTriangle, CheckCircle2, ClipboardCheck, LogOut, PlusCircle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWorkspaceSse } from '../../hooks/useWorkspaceSse';
import {
  DISPOSITION_OPTIONS,
  dischargeClinicalEncounterApi,
  fetchClinicalEncountersApi,
  fetchHandoverReviewQueueApi,
  openClinicalEncounterApi,
  submitHandoverReviewApi,
  type ClinicalEncounterDto,
  type HandoverQueueRowDto,
} from '../../services/lifecycle-remediation.service';

export function ClinicianLifecyclePanel() {
  const [handovers, setHandovers] = useState<HandoverQueueRowDto[]>([]);
  const [encounters, setEncounters] = useState<ClinicalEncounterDto[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [dispositionById, setDispositionById] = useState<Record<string, string>>({});
  const [summaryById, setSummaryById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const [hoRes, encRes] = await Promise.all([
        fetchHandoverReviewQueueApi(signal),
        fetchClinicalEncountersApi(signal),
      ]);
      if (!signal?.aborted) {
        setHandovers(hoRes.data.handovers ?? []);
        setEncounters(encRes.data.encounters ?? []);
      }
    } catch {
      // Quietly ignore if unavailable
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useWorkspaceSse(
    (ev) => {
      if (
        ev.eventType.startsWith('handover.') ||
        ev.eventType.startsWith('clinical.') ||
        ev.eventType.startsWith('mission.') ||
        ev.eventType.startsWith('referral.') ||
        ev.eventType.startsWith('hospital.admission.')
      ) {
        void load();
      }
    },
    { onResyncRequired: () => void load() }
  );

  async function submitReview(
    ho: HandoverQueueRowDto,
    reviewStatus: 'RECEIVED' | 'ACCEPTED' | 'RETURNED_FOR_CLARIFICATION' | 'REJECTED'
  ) {
    const notes = (reviewNotes[ho.id] ?? '').trim();
    if (
      (reviewStatus === 'RETURNED_FOR_CLARIFICATION' || reviewStatus === 'REJECTED') &&
      notes.length < 5
    ) {
      setFeedback({
        kind: 'err',
        text: 'Enter review notes (min 5 characters) when returning or rejecting a handover.',
      });
      return;
    }
    setBusyId(ho.id);
    setFeedback(null);
    try {
      await submitHandoverReviewApi(ho.id, {
        reviewStatus,
        reviewNotes: notes || undefined,
        supersedesReviewId: ho.latest_review_id ?? undefined,
      });
      setReviewNotes((prev) => ({ ...prev, [ho.id]: '' }));
      setFeedback({
        kind: 'ok',
        text: `Handover review recorded as ${reviewStatus.replaceAll('_', ' ')}. Original handover preserved; Care Mission was NOT auto-cancelled.`,
      });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit handover review.',
      });
    } finally {
      setBusyId(null);
    }
  }

  const encounterByHandoverId = useMemo(() => {
    const map = new Map<string, ClinicalEncounterDto>();
    for (const enc of encounters) {
      if (enc.handover_record_id) map.set(enc.handover_record_id, enc);
    }
    return map;
  }, [encounters]);

  async function openEncounter(ho: HandoverQueueRowDto) {
    if (encounterByHandoverId.has(ho.id)) {
      const existing = encounterByHandoverId.get(ho.id)!;
      setFeedback({
        kind: 'ok',
        text: `Clinical encounter ${existing.encounter_code} (${existing.encounter_status}) already exists for ${ho.mission_code}.`,
      });
      return;
    }
    setBusyId(`enc-${ho.id}`);
    setFeedback(null);
    try {
      const res = await openClinicalEncounterApi({
        careMissionId: ho.care_mission_id,
        patientProfileId: ho.patient_profile_id ?? undefined,
        hospitalId: ho.receiving_hospital_id,
        handoverRecordId: ho.id,
        initialStatus: 'OPEN',
        idempotencyKey: `ui-open-enc-${ho.id}`,
      });
      const created = res.data.encounter;
      setFeedback({
        kind: 'ok',
        text: `Clinical encounter ${created.encounter_code} opened for ${ho.mission_code}. Independent of hospital bed status, ambulance mission state, and referral closure.`,
      });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to open clinical encounter.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function dischargeEncounter(enc: ClinicalEncounterDto) {
    const summary = (summaryById[enc.id] ?? '').trim();
    if (summary.length < 5) {
      setFeedback({ kind: 'err', text: 'Enter a discharge summary (min 5 characters).' });
      return;
    }
    setBusyId(enc.id);
    setFeedback(null);
    try {
      const res = await dischargeClinicalEncounterApi(enc.id, {
        dispositionCode: dispositionById[enc.id] ?? DISPOSITION_OPTIONS[0].code,
        dischargeSummary: summary,
        expectedVersion: enc.version_number,
      });
      setFeedback({ kind: 'ok', text: res.data.separationNotice });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to discharge clinical encounter.',
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-[#00c99a]/45 bg-[#072b26]/80 text-[#7ef2d4]'
              : 'border-[#ff4d61]/45 bg-[#2a1219]/80 text-[#ffb4be]'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* L3: Handover Review */}
      <section className="lg-clin-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                Handover Verification &amp; Review (L3)
              </h3>
              <p className="text-[11px] text-[#96b3c4]">
                Return or reject incomplete handovers without deleting records or auto-cancelling missions.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1 text-[11px] font-semibold text-[#c6dce8]"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>

        {handovers.length === 0 ? (
          <p className="text-xs text-[#96b3c4]">
            {loading ? 'Loading handover queue…' : 'No handover records available for review.'}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {handovers.slice(0, 8).map((ho) => {
              const linkedEncounter = encounterByHandoverId.get(ho.id) ?? null;
              const isOpeningEnc = busyId === `enc-${ho.id}`;
              return (
              <li
                key={ho.id}
                className="space-y-2 rounded-xl border border-[#17445b] bg-[#051828] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#9cf4fa]">
                    {ho.mission_code} · {ho.hospital_name}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {linkedEncounter ? (
                      <span className="rounded-full border border-[#00c99a]/45 bg-[#00c99a]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#7ef2d4]">
                        {linkedEncounter.encounter_code} · {linkedEncounter.encounter_status}
                      </span>
                    ) : null}
                    <span className="rounded-full border border-[#17445b] bg-[#061c2c] px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#eaf7fc]">
                      {ho.latest_review_status
                        ? `REVIEW: ${ho.latest_review_status.replaceAll('_', ' ')}`
                        : 'AWAITING REVIEW'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={reviewNotes[ho.id] ?? ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [ho.id]: e.target.value }))}
                    placeholder="Review note (required for return/reject)…"
                    className="min-w-[180px] flex-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
                  />
                  <button
                    type="button"
                    disabled={busyId === ho.id}
                    onClick={() => void submitReview(ho, 'ACCEPTED')}
                    className="cursor-pointer rounded-lg border border-[#00c99a]/50 bg-[#00c99a]/20 px-2.5 py-1 text-[11px] font-bold text-[#7ef2d4] disabled:opacity-40"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === ho.id}
                    onClick={() => void submitReview(ho, 'RETURNED_FOR_CLARIFICATION')}
                    className="cursor-pointer rounded-lg border border-[#ffb547]/50 bg-[#ffb547]/15 px-2.5 py-1 text-[11px] font-bold text-[#ffd38f] disabled:opacity-40"
                  >
                    Return
                  </button>
                  <button
                    type="button"
                    disabled={busyId === ho.id}
                    onClick={() => void submitReview(ho, 'REJECTED')}
                    className="cursor-pointer rounded-lg border border-[#ff4d61]/50 bg-[#ff4d61]/20 px-2.5 py-1 text-[11px] font-bold text-[#ffb4be] disabled:opacity-40"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(linkedEncounter) || isOpeningEnc}
                    onClick={() => void openEncounter(ho)}
                    title={
                      linkedEncounter
                        ? `Encounter ${linkedEncounter.encounter_code} already exists for this handover.`
                        : 'Open an independent L4 clinical encounter for this handover.'
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#27e8f2]/50 bg-[#0e3f52] px-2.5 py-1 text-[11px] font-bold text-[#9cf4fa] hover:bg-[#13526a] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <PlusCircle className="h-3 w-3" aria-hidden="true" />
                    {linkedEncounter
                      ? 'Encounter Opened'
                      : isOpeningEnc
                        ? 'Opening…'
                        : 'Open Encounter'}
                  </button>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* L4: Clinical Encounter Discharge */}
      <section className="lg-clin-panel space-y-3 p-4 sm:p-5">
        <div className="border-b border-[#17445b]/80 pb-2.5">
          <div className="flex items-center gap-2">
            <LogOut className="h-4 w-4 text-[#00c99a]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
              Clinical Encounters &amp; Discharge (L4)
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[#ffd38f]">
            Encounter discharge is strictly separate from hospital bed discharge, ambulance mission completion, referral closure, and emergency case closure.
          </p>
        </div>

        {encounters.length === 0 ? (
          <p className="text-xs text-[#96b3c4]">
            {loading
              ? 'Loading clinical encounters…'
              : 'No clinical encounters opened yet. Click “Open Encounter” on a handover row above to start one.'}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {encounters.slice(0, 8).map((enc) => (
              <li
                key={enc.id}
                className="space-y-2 rounded-xl border border-[#17445b] bg-[#051828] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#9cf4fa]">
                    {enc.encounter_code}
                    {enc.mission_code ? ` · ${enc.mission_code}` : ''}
                    {enc.hospital_name ? ` · ${enc.hospital_name}` : ''}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                      enc.encounter_status === 'DISCHARGED'
                        ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
                        : 'border-[#27e8f2]/45 bg-[#27e8f2]/15 text-[#9cf4fa]'
                    }`}
                  >
                    {enc.encounter_status}
                  </span>
                </div>
                {enc.encounter_status === 'DISCHARGED' ? (
                  <p className="text-[11px] text-[#b4cddb]">
                    Disposition: {enc.disposition_code?.replaceAll('_', ' ')} — {enc.discharge_summary}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Discharge disposition"
                      value={dispositionById[enc.id] ?? DISPOSITION_OPTIONS[0].code}
                      onChange={(e) =>
                        setDispositionById((prev) => ({ ...prev, [enc.id]: e.target.value }))
                      }
                      className="rounded-lg border border-[#17445b] bg-[#061c2c] px-2 py-1.5 text-xs text-[#eaf7fc]"
                    >
                      {DISPOSITION_OPTIONS.map((d) => (
                        <option key={d.code} value={d.code}>{d.label}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={summaryById[enc.id] ?? ''}
                      onChange={(e) =>
                        setSummaryById((prev) => ({ ...prev, [enc.id]: e.target.value }))
                      }
                      placeholder="Clinical discharge summary…"
                      className="min-w-[180px] flex-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
                    />
                    <button
                      type="button"
                      disabled={busyId === enc.id}
                      onClick={() => void dischargeEncounter(enc)}
                      className="cursor-pointer rounded-lg border border-[#00c99a]/50 bg-[#00c99a]/20 px-3 py-1 text-[11px] font-bold text-[#7ef2d4] disabled:opacity-40"
                    >
                      Discharge Encounter
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
