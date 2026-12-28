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
      className="space-y-4 rounded-2xl border border-[#17445b] bg-[#061a2b] p-4 text-[#eaf7fc]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h3 className="text-sm font-bold">Live Mission Tracking &amp; Privacy Sharing</h3>
        </div>
        {tracking && (
          <span className="rounded-full border border-[#27e8f2]/45 bg-[#27e8f2]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#7ef2f7]">
            {tracking.missionCode} · {tracking.statusLabel}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[#ff4d61]/45 bg-[#2a161c] p-2.5 text-xs text-[#ffb3bc]">
          {error}
        </div>
      )}

      {!tracking ? (
        <p className="rounded-xl border border-dashed border-[#17445b] p-3 text-xs text-[#a9c2d0]">
          No active Care Mission selected yet. For immediate life-threatening emergencies, call{' '}
          <strong>112</strong> directly.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[#17445b] bg-[#051422] p-3 text-xs">
            <p className="font-mono text-[10px] font-bold uppercase text-[#88aec2]">
              Confirmed Status
            </p>
            <p className="font-bold text-[#eaf7fc]">{tracking.statusLabel}</p>
            <ul className="space-y-1.5 text-[#cde3ee]">
              <li>
                Ambulance:{' '}
                <strong>
                  {tracking.ambulanceAssigned
                    ? `Confirmed (${tracking.ambulanceReference ?? 'Assigned'})`
                    : 'Not yet assigned'}
                </strong>
              </li>
              <li>
                Receiving Hospital:{' '}
                <strong>
                  {tracking.confirmedReceivingHospital ?? 'Awaiting explicit hospital acceptance'}
                </strong>
              </li>
              <li>
                ETA:{' '}
                <strong>
                  {tracking.eta.available &&
                  tracking.eta.etaMinSeconds !== null &&
                  tracking.eta.etaMaxSeconds !== null
                    ? `${Math.max(1, Math.round(tracking.eta.etaMinSeconds / 60))}–${Math.max(2, Math.round(tracking.eta.etaMaxSeconds / 60))} min`
                    : 'Unavailable'}
                </strong>
              </li>
              <li className="text-[11px] text-[#88aec2]">
                Live location: <span className="font-semibold text-[#b9d6e4]">{tracking.location.freshness}</span>
                {tracking.location.freshness === 'UNAVAILABLE' ? ' (not shown yet)' : ''}
              </li>
            </ul>
          </div>

          <div className="space-y-2 rounded-xl border border-[#17445b] bg-[#051422] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#88aec2]">
                <Link2 className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                Trusted Family Sharing Link
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateLink}
                className="cursor-pointer rounded-md bg-[#077d73] px-2.5 py-1 text-[10px] font-bold text-white hover:brightness-110"
              >
                Create 24h link
              </button>
            </div>
            {newToken && (
              <div className="rounded-lg border border-[#00c99a]/50 bg-[#092826] p-2 text-[11px] text-[#8ef5d9]">
                <p className="flex items-center gap-1 font-bold">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy now — shown once only
                </p>
                <p className="mt-1 break-all font-mono text-[10px]">
                  /family-status?token={newToken}
                </p>
              </div>
            )}
            <ul className="space-y-1.5">
              {tracking.shareLinks.length === 0 ? (
                <li className="text-[#a9c2d0]">No sharing links created yet.</li>
              ) : (
                tracking.shareLinks.map((lnk) => (
                  <li
                    key={lnk.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#17445b] px-2.5 py-1.5"
                  >
                    <span className="flex items-center gap-1.5 font-mono text-[10px]">
                      {lnk.active ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-[#00c99a]" aria-hidden="true" />
                      ) : (
                        <ShieldOff className="h-3.5 w-3.5 text-[#a9c2d0]" aria-hidden="true" />
                      )}
                      {lnk.active ? 'ACTIVE' : 'REVOKED / EXPIRED'}
                    </span>
                    {lnk.active && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeLink(lnk.id)}
                        className="cursor-pointer rounded border border-[#ff4d61]/50 px-2 py-0.5 text-[10px] font-semibold text-[#ff9aa6] hover:bg-[#2a161c]"
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))
              )}
            </ul>
            <p className="text-[10px] text-[#88aec2]">
              Sharing links show only high-level status and confirmed destination—never clinical
              notes or medical records.
            </p>
          </div>
        </div>
      )}

      {prefs && (
        <div className="border-t border-[#17445b]/70 pt-2.5 text-[11px] text-[#a9c2d0]">
          <button
            type="button"
            onClick={() => setShowChannels((prev) => !prev)}
            aria-expanded={showChannels}
            className="flex cursor-pointer items-center gap-1.5 font-medium text-[#cde3ee] hover:text-white"
          >
            <Bell className="h-3.5 w-3.5 text-[#ffd38f]" aria-hidden="true" />
            <span>Notification delivery details (In-app {prefs.channels.inApp})</span>
            {showChannels ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          {showChannels ? (
            <p className="mt-1.5 pl-5 text-[11px] text-[#9ebcd0]">
              In-app: <strong>{prefs.channels.inApp}</strong> · Email:{' '}
              <strong>{prefs.channels.email}</strong> · SMS: <strong>{prefs.channels.sms}</strong> ·
              Push: <strong>{prefs.channels.push}</strong> — {prefs.note}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
