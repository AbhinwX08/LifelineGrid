import { useCallback, useEffect, useState } from 'react';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  Send,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import {
  fetchSharedClinicalPacketApi,
  respondToClarificationApi,
  submitCrewClinicalPacketApi,
  type SharedClinicalPacketPayload,
} from '../../services/coordination.service';
import { buildCrewHandoverFolderSheets } from '../shared/clinicalFolderAdapters';
import { ClinicalPacketBadge } from '../shared/ClinicalPacketBadge';
import { FrostedClinicalFolder } from '../ui/FrostedClinicalFolder';

interface CrewClinicalCoordinationPanelProps {
  missionId: string | null;
  onUpdated: () => void;
}

export function CrewClinicalCoordinationPanel({
  missionId,
  onUpdated,
}: CrewClinicalCoordinationPanelProps) {
  const [packet, setPacket] = useState<SharedClinicalPacketPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form state for crew submission / packet update
  const [observations, setObservations] = useState('');
  const [patientReportedInfo, setPatientReportedInfo] = useState('');
  const [allergiesReported, setAllergiesReported] = useState('');
  const [medicalHistoryReported, setMedicalHistoryReported] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [hr, setHr] = useState('');
  const [spo2, setSpo2] = useState('');
  const [temp, setTemp] = useState('');

  // Clarification reply state
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});

  const loadPacket = useCallback(
    async (signal?: AbortSignal) => {
      if (!missionId) {
        setPacket(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const data = await fetchSharedClinicalPacketApi(missionId, signal);
        if (signal?.aborted) return;
        setPacket(data);
        setError(null);
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load shared clinical packet.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [missionId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadPacket(controller.signal);
    return () => controller.abort();
  }, [loadPacket]);

  if (!missionId) {
    return (
      <section className="lg-crew-panel p-6">
        <div className="flex items-center gap-2 text-[#27e8f2]">
          <Stethoscope className="h-5 w-5" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#eaf7fc]">
            Clinical Coordination — No Active Mission
          </h2>
        </div>
        <p className="mt-2 text-xs text-[#96b3c4]">
          Shared clinical packets become available once an authorized Care Mission is assigned to your unit.
        </p>
      </section>
    );
  }

  async function handleSubmitPacket(e: React.FormEvent) {
    e.preventDefault();
    if (!missionId || observations.trim().length < 3) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);

    const hasAnyVital = hr.trim() || spo2.trim() || temp.trim();
    try {
      const res = await submitCrewClinicalPacketApi(missionId, {
        observations: observations.trim(),
        patientReportedInfo: patientReportedInfo.trim() || undefined,
        allergiesReported: allergiesReported.trim() || undefined,
        medicalHistoryReported: medicalHistoryReported.trim() || undefined,
        handoverNotes: handoverNotes.trim() || undefined,
        manualVitals: hasAnyVital
          ? {
              heartRateBpm: hr.trim() ? Number(hr) : undefined,
              spo2Percent: spo2.trim() ? Number(spo2) : undefined,
              temperatureC: temp.trim() ? Number(temp) : undefined,
            }
          : undefined,
        changeReason: packet?.referralRequest
          ? 'Crew field observation update'
          : 'Initial crew clinical packet submission',
        expectedPacketVersion: packet?.referralRequest?.current_packet_version ?? 0,
        idempotencyKey: `crew-pkt-${missionId}-${Date.now()}`,
      });
      setPacket(res);
      setFeedback(
        res.notice ?? 'Clinical packet submitted to the shared Care Mission record.'
      );
      setObservations('');
      setPatientReportedInfo('');
      setAllergiesReported('');
      setMedicalHistoryReported('');
      setHandoverNotes('');
      setHr('');
      setSpo2('');
      setTemp('');
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit clinical packet.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReplyClarification(clarificationId: string) {
    const text = (replyTexts[clarificationId] ?? '').trim();
    if (!missionId || text.length < 3) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await respondToClarificationApi(missionId, clarificationId, {
        responseText: text,
        expectedPacketVersion: packet?.referralRequest?.current_packet_version,
      });
      setPacket(res);
      setReplyTexts((prev) => ({ ...prev, [clarificationId]: '' }));
      setFeedback('Clarification response submitted; new packet version appended.');
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send clarification response.');
    } finally {
      setSubmitting(false);
    }
  }

  const latestVersion = packet?.versions[0] ?? null;

  return (
    <div className="space-y-4">
      {/* Header summary */}
      <section className="lg-crew-panel-glow p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Stethoscope className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                Clinical Coordination — Shared Mission Packet
              </h2>
              {packet ? <ClinicalPacketBadge stage={packet.packetStage} size="md" /> : null}
            </div>
            <p className="mt-1 text-xs text-[#a9c2d0]">
              Connected directly to the Clinician Dashboard via one authoritative mission packet. Crew
              submissions do not replace clinician review or receiving hospital acceptance.
            </p>
          </div>
          {packet ? (
            <div className="text-right font-mono text-[11px] text-[#a9c2d0]">
              <p className="font-bold text-[#27e8f2]">{packet.mission.missionCode}</p>
              <p>Patient: {packet.mission.patientRefCode ?? 'Unlinked'}</p>
              <p>
                Version: v{packet.referralRequest?.current_packet_version ?? 0}
              </p>
            </div>
          ) : null}
        </div>

        {feedback ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#00c99a]/45 bg-[#00c99a]/15 p-3 text-xs text-[#99f6e4]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        ) : null}
        {error ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 p-3 text-xs text-[#fecdd3]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
      </section>

      {loading ? (
        <div className="lg-crew-panel p-8 text-center text-xs text-[#96b3c4]">
          Loading shared clinical packet…
        </div>
      ) : packet ? (
        <div className="space-y-4">
          <FrostedClinicalFolder
            title="Handover Packet Preview"
            referenceCode={packet.mission.missionCode}
            organizationLabel={
              packet.referralRequest?.receiving_hospital_name?.replace(/\s*\[DEMO\]/gi, '') ??
              'Awaiting receiving hospital'
            }
            packetStatus={packet.packetStage}
            lastUpdatedLabel={
              packet.referralRequest?.updated_at
                ? formatIstDateTime(packet.referralRequest.updated_at)
                : null
            }
            footerLabel="Crew-authorized handover view"
            sheets={buildCrewHandoverFolderSheets(packet)}
            mode="compact"
            defaultOpen={false}
            disclaimer="Lightweight handover preview — never blocks urgent mission actions. Clinician-only records remain restricted."
          />
          <div className="grid gap-4 xl:grid-cols-12">
          {/* Left: Submit / Update Patient Information Form */}
          <section className="lg-crew-panel lg-form-surface p-5 xl:col-span-6">
            <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
              {packet.referralRequest
                ? 'Submit Updated Field Observations (New Version)'
                : 'Create & Submit Clinical Packet'}
            </h3>
            <p className="mt-1 text-[11px] text-[#96b3c4]">
              Every update appends a new immutable version (v{(packet.referralRequest?.current_packet_version ?? 0) + 1}).
              Existing clinician notes are never overwritten.
            </p>

            {packet.isClosed ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#ffb547]/45 bg-[#2a2114]/60 p-3 text-xs text-[#fde68a]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  This packet is <strong>CLOSED</strong> ({packet.referralRequest?.status}). Modifications are locked.
                </span>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitPacket(e)} className="mt-4 space-y-3 text-xs">
                <label className="block text-[#c6dce8]">
                  Field Observations (Required)
                  <textarea
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    rows={3}
                    required
                    minLength={3}
                    placeholder="Objective field observations recorded by ambulance crew…"
                    className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-[#c6dce8]">
                    Patient-Reported Info
                    <input
                      type="text"
                      value={patientReportedInfo}
                      onChange={(e) => setPatientReportedInfo(e.target.value)}
                      placeholder="Verbal symptoms/onset…"
                      className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
                    />
                  </label>
                  <label className="block text-[#c6dce8]">
                    Allergies Reported
                    <input
                      type="text"
                      value={allergiesReported}
                      onChange={(e) => setAllergiesReported(e.target.value)}
                      placeholder="Leave blank if unknown…"
                      className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
                    />
                  </label>
                </div>

                <label className="block text-[#c6dce8]">
                  Relevant Medical History
                  <input
                    type="text"
                    value={medicalHistoryReported}
                    onChange={(e) => setMedicalHistoryReported(e.target.value)}
                    placeholder="Reported conditions or current medications…"
                    className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
                  />
                </label>

                {/* Manual Vitals — explicitly tagged MANUAL_CREW_RECORDED, unverified */}
                <fieldset className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                  <legend className="px-1 font-mono text-[10px] font-bold text-[#ffd38f]">
                    Optional Manual Readings (Labeled MANUAL · UNVERIFIED)
                  </legend>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <label className="block text-[10px] text-[#a9c2d0]">
                      HR (bpm)
                      <input
                        type="number"
                        min={20}
                        max={260}
                        value={hr}
                        onChange={(e) => setHr(e.target.value)}
                        className="mt-1 w-full rounded border border-[#17445b] bg-[#092337] px-2 py-1 font-mono text-xs text-[#eaf7fc]"
                      />
                    </label>
                    <label className="block text-[10px] text-[#a9c2d0]">
                      SpO₂ (%)
                      <input
                        type="number"
                        min={40}
                        max={100}
                        value={spo2}
                        onChange={(e) => setSpo2(e.target.value)}
                        className="mt-1 w-full rounded border border-[#17445b] bg-[#092337] px-2 py-1 font-mono text-xs text-[#eaf7fc]"
                      />
                    </label>
                    <label className="block text-[10px] text-[#a9c2d0]">
                      Temp (°C)
                      <input
                        type="number"
                        step="0.1"
                        min={30}
                        max={44}
                        value={temp}
                        onChange={(e) => setTemp(e.target.value)}
                        className="mt-1 w-full rounded border border-[#17445b] bg-[#092337] px-2 py-1 font-mono text-xs text-[#eaf7fc]"
                      />
                    </label>
                  </div>
                </fieldset>

                <label className="block text-[#c6dce8]">
                  Handover Notes
                  <input
                    type="text"
                    value={handoverNotes}
                    onChange={(e) => setHandoverNotes(e.target.value)}
                    placeholder="Escort, stretcher, or arrival notes…"
                    className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting || observations.trim().length < 3}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#077d73] px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{submitting ? 'Submitting…' : 'Submit Clinical Packet'}</span>
                </button>
              </form>
            )}
          </section>

          {/* Right: Clinician Feedback, Clarification Replies & Handover Readiness */}
          <div className="space-y-4 xl:col-span-6">
            {/* Assigned clinician & open clarifications */}
            <section className="lg-crew-panel p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#eaf7fc]">
                  <MessageSquare className="h-4 w-4 text-[#ffd38f]" aria-hidden="true" />
                  <span>Clinician Feedback &amp; Clarifications</span>
                </h3>
                <span className="font-mono text-[10px] text-[#a9c2d0]">
                  {packet.openClarificationsCount} open
                </span>
              </div>

              <p className="mt-1 text-[11px] text-[#96b3c4]">
                Assigned clinician:{' '}
                <strong className="text-[#eaf7fc]">
                  {packet.assignedClinicians.length > 0
                    ? packet.assignedClinicians
                        .map((c) => c.display_name.replace(/\s*\[DEMO\]/gi, ''))
                        .join(', ')
                    : 'Not yet assigned'}
                </strong>
              </p>

              {/* Review feedback */}
              {packet.reviews.length > 0 ? (
                <div className="mt-3 rounded-xl border border-[#00c99a]/35 bg-[#092826]/70 p-3 text-xs">
                  <p className="font-mono text-[10px] font-bold text-[#7ef2d4]">
                    LATEST CLINICIAN REVIEW: {packet.reviews[0]!.review_outcome} (v{packet.reviews[0]!.version_number})
                  </p>
                  <p className="mt-1 text-[#d6eaf5]">{packet.reviews[0]!.review_note}</p>
                </div>
              ) : null}

              {/* Clarification threads */}
              <div className="mt-3 space-y-2">
                {packet.clarifications.length === 0 ? (
                  <p className="text-xs text-[#96b3c4]">No clarification requests from the clinician.</p>
                ) : (
                  packet.clarifications.map((c) => (
                    <div
                      key={c.id}
                      className={`rounded-xl border p-3 text-xs ${
                        c.status === 'OPEN'
                          ? 'border-[#ffb547]/55 bg-[#2a2114]/65'
                          : 'border-[#17445b] bg-[#061c2c]'
                      }`}
                    >
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-[#ffd38f]">
                          {c.status} · {c.requester_name.replace(/\s*\[DEMO\]/gi, '')}
                        </span>
                        <span className="font-mono text-[11px] text-[#96b3c4]">
                          {formatIstTime(c.requested_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#fef3c7]">{c.question}</p>

                      {c.status === 'ANSWERED' ? (
                        <p className="mt-2 rounded bg-[#072622] px-2.5 py-1.5 text-[11px] text-[#99f6e4]">
                          Crew response: {c.response_text}
                        </p>
                      ) : !packet.isClosed ? (
                        <div className="mt-2 flex gap-2">
                          <input
                            type="text"
                            value={replyTexts[c.id] ?? ''}
                            onChange={(e) =>
                              setReplyTexts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            placeholder="Enter clarification response…"
                            className="min-w-0 flex-1 rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
                          />
                          <button
                            type="button"
                            disabled={submitting || (replyTexts[c.id] ?? '').trim().length < 3}
                            onClick={() => void handleReplyClarification(c.id)}
                            className="shrink-0 cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                          >
                            Reply
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Handover Preparation Checklist */}
            <section className="lg-crew-panel p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#eaf7fc]">
                  <ClipboardCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                  <span>Handover Preparation</span>
                </h3>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                    packet.handoverReadiness.isComplete
                      ? 'border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]'
                      : 'border-[#ffb547]/50 bg-[#ffb547]/15 text-[#ffd38f]'
                  }`}
                >
                  {packet.handoverReadiness.isComplete ? 'READY' : 'INCOMPLETE'}
                </span>
              </div>

              {packet.handoverReadiness.missingFields.length > 0 ? (
                <ul className="mt-2.5 space-y-1 text-xs text-[#fde68a]">
                  {packet.handoverReadiness.missingFields.map((item) => (
                    <li key={item}>• Missing: {item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-[#7ef2d4]">
                  All core coordination fields and clinician review are recorded.
                </p>
              )}

              {latestVersion ? (
                <p className="mt-3 border-t border-[#17445b]/70 pt-2.5 text-[10px] text-[#96b3c4]">
                  Latest packet v{latestVersion.version_number} ({latestVersion.information_provenance}) ·{' '}
                  {packet.handoverReadiness.disclaimer}
                </p>
              ) : null}
            </section>
          </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
