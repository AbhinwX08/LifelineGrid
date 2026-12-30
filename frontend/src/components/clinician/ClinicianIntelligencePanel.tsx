import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarClock,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import {
  fetchMyClinicianAffiliationsApi,
  fetchMyClinicianCredentialsApi,
  fetchMyClinicianLeaveApi,
  fetchMyClinicianOnCallApi,
  fetchMyClinicianSchedulesApi,
  fetchMyClinicianSpecialtiesApi,
  type ClinicianAffiliationDto,
  type ClinicianCredentialDetailDto,
  type ClinicianLeaveDto,
  type ClinicianOnCallDto,
  type ClinicianScheduleDto,
  type ClinicianSpecialtyDto,
} from '../../services/clinician.service';
import { formatIstDate, formatIstTime } from '../../utils/datetime';

interface SubsectionState<T> {
  data: T[];
  loading: boolean;
  error: string | null;
}

function cleanDemoLabel(raw: string): { text: string; isDemo: boolean } {
  const isDemo = /\s*\[DEMO\]/i.test(raw);
  return { text: raw.replace(/\s*\[DEMO\]/gi, '').trim(), isDemo };
}

function humanizeCode(raw: string | null | undefined): string {
  if (!raw) return 'Not specified';
  return raw
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function SkeletonRows({ count = 2 }: { count?: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-14 animate-pulse rounded-xl border border-[#17445b]/60 bg-[#092337]/70"
        />
      ))}
    </div>
  );
}

function SubsectionError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-950/25 px-3 py-2.5 text-xs text-rose-100"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-950/40 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
      >
        <RefreshCw className="h-3 w-3" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

/**
 * Dashboard-only Clinician Profile & Operational Schedule panel.
 * Divided into three independently fetched subsections:
 *   A. My Specialties (with registered qualifications)
 *   B. My Affiliations (hospitals, departments & status)
 *   C. My Schedule (duty shifts, on-call rosters & private leave)
 * One failing subsection NEVER prevents the other two from rendering.
 */
export function ClinicianIntelligencePanel() {
  const [specialties, setSpecialties] = useState<SubsectionState<ClinicianSpecialtyDto>>({
    data: [],
    loading: true,
    error: null,
  });
  const [credentials, setCredentials] = useState<SubsectionState<ClinicianCredentialDetailDto>>({
    data: [],
    loading: true,
    error: null,
  });
  const [affiliations, setAffiliations] = useState<SubsectionState<ClinicianAffiliationDto>>({
    data: [],
    loading: true,
    error: null,
  });
  const [schedules, setSchedules] = useState<SubsectionState<ClinicianScheduleDto>>({
    data: [],
    loading: true,
    error: null,
  });
  const [onCall, setOnCall] = useState<SubsectionState<ClinicianOnCallDto>>({
    data: [],
    loading: true,
    error: null,
  });
  const [leaveRecords, setLeaveRecords] = useState<SubsectionState<ClinicianLeaveDto>>({
    data: [],
    loading: true,
    error: null,
  });

  const loadSpecialties = useCallback(async (signal?: AbortSignal) => {
    setSpecialties((prev) => ({ ...prev, loading: true, error: null }));
    setCredentials((prev) => ({ ...prev, loading: true, error: null }));

    const [specRes, credRes] = await Promise.allSettled([
      fetchMyClinicianSpecialtiesApi(signal),
      fetchMyClinicianCredentialsApi(signal),
    ]);
    if (signal?.aborted) return;

    if (specRes.status === 'fulfilled') {
      setSpecialties({ data: specRes.value.specialties, loading: false, error: null });
    } else {
      setSpecialties({
        data: [],
        loading: false,
        error: 'Unable to load specialty information right now.',
      });
    }

    if (credRes.status === 'fulfilled') {
      setCredentials({ data: credRes.value.credentials, loading: false, error: null });
    } else {
      setCredentials({
        data: [],
        loading: false,
        error: 'Unable to load registered qualifications right now.',
      });
    }
  }, []);

  const loadAffiliations = useCallback(async (signal?: AbortSignal) => {
    setAffiliations((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await fetchMyClinicianAffiliationsApi(signal);
      if (!signal?.aborted) {
        setAffiliations({ data: res.affiliations, loading: false, error: null });
      }
    } catch {
      if (!signal?.aborted) {
        setAffiliations({
          data: [],
          loading: false,
          error: 'Unable to load institutional affiliations right now.',
        });
      }
    }
  }, []);

  const loadSchedule = useCallback(async (signal?: AbortSignal) => {
    setSchedules((prev) => ({ ...prev, loading: true, error: null }));
    setOnCall((prev) => ({ ...prev, loading: true, error: null }));
    setLeaveRecords((prev) => ({ ...prev, loading: true, error: null }));

    const [schRes, ocRes, lvRes] = await Promise.allSettled([
      fetchMyClinicianSchedulesApi(signal),
      fetchMyClinicianOnCallApi(signal),
      fetchMyClinicianLeaveApi(signal),
    ]);
    if (signal?.aborted) return;

    if (schRes.status === 'fulfilled') {
      setSchedules({ data: schRes.value.schedules, loading: false, error: null });
    } else {
      setSchedules({
        data: [],
        loading: false,
        error: 'Unable to load planned duty schedules right now.',
      });
    }

    if (ocRes.status === 'fulfilled') {
      setOnCall({ data: ocRes.value.onCallRosters, loading: false, error: null });
    } else {
      setOnCall({
        data: [],
        loading: false,
        error: 'Unable to load on-call roster entries right now.',
      });
    }

    if (lvRes.status === 'fulfilled') {
      setLeaveRecords({ data: lvRes.value.leaveRecords, loading: false, error: null });
    } else {
      setLeaveRecords({
        data: [],
        loading: false,
        error: 'Unable to load private leave records right now.',
      });
    }
  }, []);

  const refreshAll = useCallback(
    (signal?: AbortSignal) => {
      void loadSpecialties(signal);
      void loadAffiliations(signal);
      void loadSchedule(signal);
    },
    [loadAffiliations, loadSchedule, loadSpecialties]
  );

  useEffect(() => {
    const controller = new AbortController();
    refreshAll(controller.signal);
    return () => controller.abort();
  }, [refreshAll]);

  const anyLoading =
    specialties.loading ||
    credentials.loading ||
    affiliations.loading ||
    schedules.loading ||
    onCall.loading ||
    leaveRecords.loading;

  return (
    <section
      aria-labelledby="clin-profile-intel-heading"
      className="lg-clin-panel p-4 text-[#eaf7fc] sm:p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
        <div>
          <h2
            id="clin-profile-intel-heading"
            className="flex items-center gap-2 font-display text-base font-bold text-[#eaf7fc]"
          >
            <CalendarClock className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
            My Specialties, Affiliations &amp; Schedule
          </h2>
          <p className="mt-0.5 text-xs text-[#96b3c4]">
            Planned rosters do not represent live physical presence. Leave records are visible only to you.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refreshAll()}
          disabled={anyLoading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs font-semibold text-[#c6dce8] transition-colors hover:border-[#27e8f2] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${anyLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Three independent subsections */}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* A. My Specialties */}
        <article className="flex flex-col rounded-2xl border border-[#17445b] bg-[#061c2c]/80 p-4">
          <div className="flex items-center gap-2 border-b border-[#17445b]/60 pb-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#27e8f2]/35 bg-[#27e8f2]/10 text-[#27e8f2]">
              <Stethoscope className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#eaf7fc]">My Specialties</h3>
              <p className="text-[11px] text-[#96b3c4]">Recorded expertise &amp; qualifications</p>
            </div>
          </div>

          <div className="mt-3 flex-1 space-y-2.5">
            {specialties.loading ? (
              <SkeletonRows count={2} />
            ) : specialties.error ? (
              <SubsectionError message={specialties.error} onRetry={() => void loadSpecialties()} />
            ) : specialties.data.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#17445b] px-3 py-4 text-center text-xs text-[#96b3c4]">
                No specialty information available yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {specialties.data.map((spec) => (
                  <li
                    key={spec.id}
                    className="rounded-xl border border-[#17445b]/90 bg-[#092337]/85 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#eaf7fc]">
                        {spec.specialty_name}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            spec.is_primary
                              ? 'border-[#27e8f2]/50 bg-[#27e8f2]/15 text-[#7ef2f7]'
                              : 'border-[#1d546e] bg-[#061a2b] text-[#b8d4e3]'
                          }`}
                        >
                          {spec.is_primary ? 'Primary' : 'Additional'}
                        </span>
                        <span className="rounded-full border border-[#1d546e] px-2 py-0.5 text-[10px] font-medium text-[#96b3c4]">
                          {humanizeCode(spec.verification_status)}
                        </span>
                      </div>
                    </div>
                    {spec.description ? (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#96b3c4]">
                        {spec.description}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}

            {/* Registered qualifications (when recorded) */}
            {!credentials.loading && credentials.error ? (
              <SubsectionError message={credentials.error} onRetry={() => void loadSpecialties()} />
            ) : credentials.data.length > 0 ? (
              <div className="pt-1">
                <p className="mb-1.5 text-[11px] font-semibold text-[#96b3c4]">
                  Registered Qualifications ({credentials.data.length})
                </p>
                <ul className="space-y-1.5">
                  {credentials.data.slice(0, 3).map((cred) => (
                    <li
                      key={cred.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#17445b]/70 bg-[#061a2b] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate font-medium text-[#c6dce8]">
                        {cred.qualification_title || humanizeCode(cred.credential_code)}
                      </span>
                      <span className="shrink-0 text-[10px] text-[#7ef2f7]">
                        {humanizeCode(cred.verification_state)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </article>

        {/* B. My Affiliations */}
        <article className="flex flex-col rounded-2xl border border-[#17445b] bg-[#061c2c]/80 p-4">
          <div className="flex items-center gap-2 border-b border-[#17445b]/60 pb-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-sky-400/35 bg-sky-500/10 text-sky-300">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#eaf7fc]">My Affiliations</h3>
              <p className="text-[11px] text-[#96b3c4]">Hospitals &amp; clinical departments</p>
            </div>
          </div>

          <div className="mt-3 flex-1 space-y-2">
            {affiliations.loading ? (
              <SkeletonRows count={2} />
            ) : affiliations.error ? (
              <SubsectionError message={affiliations.error} onRetry={() => void loadAffiliations()} />
            ) : affiliations.data.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#17445b] px-3 py-4 text-center text-xs text-[#96b3c4]">
                No affiliations currently recorded.
              </p>
            ) : (
              <ul className="space-y-2">
                {affiliations.data.map((aff) => {
                  const hosp = cleanDemoLabel(aff.hospital_name);
                  return (
                    <li
                      key={aff.id}
                      className="rounded-xl border border-[#17445b]/90 bg-[#092337]/85 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#eaf7fc]">
                            {hosp.text}
                            {hosp.isDemo || aff.is_demo ? (
                              <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200">
                                DEMO
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#96b3c4]">
                            {aff.department_name ?? 'Hospital-wide affiliation'} ·{' '}
                            {humanizeCode(aff.affiliation_type)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            aff.status === 'ACTIVE'
                              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                              : 'border-[#1d546e] bg-[#061a2b] text-[#96b3c4]'
                          }`}
                        >
                          {humanizeCode(aff.status)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </article>

        {/* C. My Schedule */}
        <article className="flex flex-col rounded-2xl border border-[#17445b] bg-[#061c2c]/80 p-4 md:col-span-2 xl:col-span-1">
          <div className="flex items-center gap-2 border-b border-[#17445b]/60 pb-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#eaf7fc]">My Schedule</h3>
              <p className="text-[11px] text-[#96b3c4]">Planned shifts, on-call &amp; private leave</p>
            </div>
          </div>

          <div className="mt-3 flex-1 space-y-2.5">
            {schedules.loading || onCall.loading ? (
              <SkeletonRows count={2} />
            ) : schedules.error || onCall.error ? (
              <SubsectionError
                message={schedules.error ?? onCall.error ?? 'Unable to load schedule.'}
                onRetry={() => void loadSchedule()}
              />
            ) : schedules.data.length === 0 && onCall.data.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#17445b] px-3 py-4 text-center text-xs text-[#96b3c4]">
                No scheduled duties available.
              </p>
            ) : (
              <div className="space-y-2">
                {schedules.data.slice(0, 4).map((sch) => {
                  const hosp = cleanDemoLabel(sch.hospital_name);
                  return (
                    <div
                      key={sch.id}
                      className="rounded-xl border border-[#17445b]/90 bg-[#092337]/85 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#eaf7fc]">
                          {humanizeCode(sch.duty_type)}
                        </span>
                        <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                          {humanizeCode(sch.schedule_status)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#c6dce8]">
                        {formatIstDate(sch.duty_start)} · {formatIstTime(sch.duty_start)} –{' '}
                        {formatIstTime(sch.duty_end)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#96b3c4]">
                        {sch.department_name ? `${sch.department_name} · ` : ''}
                        {hosp.text}
                      </p>
                    </div>
                  );
                })}

                {onCall.data.slice(0, 3).map((oc) => {
                  const hosp = cleanDemoLabel(oc.hospital_name);
                  return (
                    <div
                      key={oc.id}
                      className="rounded-xl border border-[#17445b]/90 bg-[#061a2b] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#eaf7fc]">
                          On-Call · {oc.on_call_role}
                        </span>
                        <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                          {humanizeCode(oc.assignment_status)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#c6dce8]">
                        {formatIstDate(oc.on_call_start)} · {formatIstTime(oc.on_call_start)} –{' '}
                        {formatIstTime(oc.on_call_end)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#96b3c4]">
                        {oc.department_name ? `${oc.department_name} · ` : ''}
                        {hosp.text}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Private leave records (visible strictly to authenticated clinician) */}
            {!leaveRecords.loading && leaveRecords.error ? (
              <SubsectionError message={leaveRecords.error} onRetry={() => void loadSchedule()} />
            ) : !leaveRecords.loading ? (
              <div className="border-t border-[#17445b]/60 pt-2">
                <p className="text-[11px] text-[#96b3c4]">
                  <strong className="text-[#c6dce8]">Private Leave:</strong>{' '}
                  {leaveRecords.data.length === 0
                    ? 'No leave records on file.'
                    : `${leaveRecords.data.length} record(s) on file (visible only to you).`}
                </p>
              </div>
            ) : null}
          </div>
        </article>
      </div>
    </section>
  );
}
