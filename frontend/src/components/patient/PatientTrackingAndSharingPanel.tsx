import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, ChevronDown, ChevronUp, Link2, MapPin, ShieldCheck, ShieldOff } from 'lucide-react';
import {
  createPatientShareLinkApi,
  fetchNotificationPreferencesApi,
  fetchPatientMissionTrackingApi,
  revokePatientShareLinkApi,
  type PatientMissionTrackingDto,
  type PatientNotificationPreferencesDto,
} from '../../services/patient.service';

interface PatientTrackingAndSharingPanelProps {
  missionId: string | null;
}

export function PatientTrackingAndSharingPanel({
  missionId,
}: PatientTrackingAndSharingPanelProps) {
  const [tracking, setTracking] = useState<PatientMissionTrackingDto | null>(null);
  const [prefs, setPrefs] = useState<PatientNotificationPreferencesDto | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [showChannels, setShowChannels] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [tRes, pRes] = await Promise.all([
          missionId ? fetchPatientMissionTrackingApi(missionId, signal) : Promise.resolve(null),
          fetchNotificationPreferencesApi(signal).catch(() => null),
        ]);
        if (!signal?.aborted) {
          setTracking(tRes);
          setPrefs(pRes);
          setError(null);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load tracking status.');
        }
      }
    },
    [missionId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleCreateLink = async () => {
    if (!missionId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createPatientShareLinkApi(missionId, 24);
      setNewToken(res.shareToken);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create sharing link.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeLink = async (tokenId: string) => {
    if (!window.confirm('Revoke this family tracking link immediately?')) return;
    setBusy(true);
    try {
      await revokePatientShareLinkApi(tokenId);
      setNewToken(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke sharing link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Mission Tracking and Family Sharing"
      className="space-y-4 rounded-2xl border border-[#d6ebe6] bg-white/95 p-5 text-[#0e2a35] shadow-[0_10px_28px_-18px_rgba(7,82,76,0.18)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e6f5f2] text-[#077d73]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </span>
          <h3 className="text-sm font-bold text-[#0e2a35]">
            Live Mission Tracking &amp; Privacy Sharing
          </h3>
        </div>
        {tracking && (
          <span className="rounded-full border border-[#bfe0d9] bg-[#e6f5f2] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#055851]">
            {tracking.missionCode} · {tracking.statusLabel}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-900">
          {error}
        </div>
      )}

      {!tracking ? (
        <p className="rounded-xl border border-dashed border-[#c5e2dc] bg-[#f8fcfa] p-3 text-xs text-[#54757f]">
          No active Care Mission selected yet. For immediate life-threatening emergencies, call{' '}
          <strong className="text-[#0e2a35]">112</strong> directly.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[#d6ebe6] bg-[#f5fbf9] p-3.5 text-xs">
            <p className="font-mono text-[10px] font-bold uppercase text-[#4f717a]">
              Confirmed Status
            </p>
            <p className="font-bold text-[#0e2a35]">{tracking.statusLabel}</p>
            <ul className="space-y-1.5 text-[#305660]">
              <li>
                Ambulance:{' '}
                <strong className="text-[#0e2a35]">
                  {tracking.ambulanceAssigned
                    ? `Confirmed (${tracking.ambulanceReference ?? 'Assigned'})`
                    : 'Not yet assigned'}
                </strong>
              </li>
              <li>
                Receiving Hospital:{' '}
                <strong className="text-[#0e2a35]">
                  {tracking.confirmedReceivingHospital ?? 'Awaiting explicit hospital acceptance'}
                </strong>
              </li>
              <li>
                ETA:{' '}
                <strong className="text-[#0e2a35]">
                  {tracking.eta.available &&
                  tracking.eta.etaMinSeconds !== null &&
                  tracking.eta.etaMaxSeconds !== null
                    ? `${Math.max(1, Math.round(tracking.eta.etaMinSeconds / 60))}–${Math.max(2, Math.round(tracking.eta.etaMaxSeconds / 60))} min`
                    : 'Unavailable'}
                </strong>
              </li>
              <li className="text-[11px] text-[#54757f]">
                Live location:{' '}
                <span className="font-semibold text-[#0e2a35]">{tracking.location.freshness}</span>
                {tracking.location.freshness === 'UNAVAILABLE' ? ' (not shown yet)' : ''}
              </li>
            </ul>
          </div>

          <div className="space-y-2 rounded-xl border border-[#d6ebe6] bg-[#f5fbf9] p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#4f717a]">
                <Link2 className="h-3.5 w-3.5 text-[#077d73]" aria-hidden="true" />
                Trusted Family Sharing Link
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateLink}
                className="cursor-pointer rounded-full bg-[#077d73] px-3 py-1 text-[10px] font-bold text-white transition-colors hover:bg-[#066960] disabled:opacity-60"
              >
                Create 24h link
              </button>
            </div>
            {newToken && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[11px] text-emerald-900">
                <p className="flex items-center gap-1 font-bold">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Copy now — shown once only
                </p>
                <p className="mt-1 break-all font-mono text-[10px]">
                  /family-status?token={newToken}
                </p>
              </div>
            )}
            <ul className="space-y-1.5">
              {tracking.shareLinks.length === 0 ? (
                <li className="text-[#54757f]">No sharing links created yet.</li>
              ) : (
                tracking.shareLinks.map((lnk) => (
                  <li
                    key={lnk.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#d6ebe6] bg-white px-2.5 py-1.5"
                  >
                    <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#0e2a35]">
                      {lnk.active ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-[#077d73]" aria-hidden="true" />
                      ) : (
                        <ShieldOff className="h-3.5 w-3.5 text-[#6b8b94]" aria-hidden="true" />
                      )}
                      {lnk.active ? 'ACTIVE' : 'REVOKED / EXPIRED'}
                    </span>
                    {lnk.active && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeLink(lnk.id)}
                        className="cursor-pointer rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))
              )}
            </ul>
            <p className="text-[10px] text-[#54757f]">
              Sharing links show only high-level status and confirmed destination—never clinical
              notes or medical records.
            </p>
          </div>
        </div>
      )}

      {prefs && (
        <div className="border-t border-[#d6ebe6] pt-2.5 text-[11px] text-[#54757f]">
          <button
            type="button"
            onClick={() => setShowChannels((prev) => !prev)}
            aria-expanded={showChannels}
            className="flex cursor-pointer items-center gap-1.5 font-medium text-[#1f4954] hover:text-[#077d73]"
          >
            <Bell className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>Notification delivery details (In-app {prefs.channels.inApp})</span>
            {showChannels ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          {showChannels ? (
            <p className="mt-1.5 pl-5 text-[11px] text-[#54757f]">
              In-app: <strong className="text-[#0e2a35]">{prefs.channels.inApp}</strong> · Email:{' '}
              <strong className="text-[#0e2a35]">{prefs.channels.email}</strong> · SMS:{' '}
              <strong className="text-[#0e2a35]">{prefs.channels.sms}</strong> · Push:{' '}
              <strong className="text-[#0e2a35]">{prefs.channels.push}</strong> — {prefs.note}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
