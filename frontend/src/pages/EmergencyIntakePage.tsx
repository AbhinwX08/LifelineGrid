import { ArrowLeft, CheckCircle2, Phone, ShieldAlert, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../services/http-client';
import {
  removeDraftForUser,
  saveDraftForUser,
} from '../utils/offline-drafts';
import {
  loadPreferredLanguage,
  translate,
  type SupportedLanguage,
} from '../i18n/messages';
import { LanguageSelector } from '../components/voice/LanguageSelector';
import { SpeakStatusButton } from '../components/voice/SpeakStatusButton';
import { VoiceDraftInput } from '../components/voice/VoiceDraftInput';

const CATEGORIES = [
  { code: 'MEDICAL_EMERGENCY', label: 'Medical emergency' },
  { code: 'ROAD_INCIDENT', label: 'Road accident' },
  { code: 'INJURY', label: 'Injury' },
  { code: 'OTHER_EMERGENCY', label: 'Other emergency' },
] as const;

type SimulatedZoneKey = 'NONE' | 'URBAN_CENTRAL' | 'EAST_CORRIDOR' | 'NORTH_RURAL' | 'CUSTOM';

const SIMULATED_ZONE_OPTIONS: ReadonlyArray<{
  key: SimulatedZoneKey;
  label: string;
  latitude: number | null;
  longitude: number | null;
  isRuralArea: boolean;
}> = [
  { key: 'NONE', label: 'Landmark only (no coordinates — ETA unavailable)', latitude: null, longitude: null, isRuralArea: true },
  { key: 'URBAN_CENTRAL', label: 'Urban Central District (12.9716, 77.5946 · simulated)', latitude: 12.9716, longitude: 77.5946, isRuralArea: false },
  { key: 'EAST_CORRIDOR', label: 'East Corridor District (12.9890, 77.6380 · simulated)', latitude: 12.989, longitude: 77.638, isRuralArea: false },
  { key: 'NORTH_RURAL', label: 'North Rural Sector (13.0280, 77.5840 · simulated)', latitude: 13.028, longitude: 77.584, isRuralArea: true },
  { key: 'CUSTOM', label: 'Custom synthetic coordinates (not real GPS)', latitude: null, longitude: null, isRuralArea: false },
];

type IntakeState = 'DRAFT' | 'SUBMITTED' | 'MISSION_CREATED' | 'UNABLE_TO_SUBMIT';

export function EmergencyIntakePage() {
  const { user } = useAuth();
  const isAuthenticatedPatient =
    Boolean(user) &&
    (user!.activeRole === 'PATIENT' || user!.activeWorkspace === 'PATIENT');

  const [contacts, setContacts] = useState<Array<{ service_number: string; service_label: string }>>([
    { service_number: '112', service_label: 'National Emergency Helpline (India)' },
    { service_number: '108', service_label: 'Ambulance Service (where available)' },
  ]);
  const [categoryCode, setCategoryCode] = useState<string>('MEDICAL_EMERGENCY');
  const [locationLabel, setLocationLabel] = useState('');
  const [landmarkDescription, setLandmarkDescription] = useState('');
  const [callbackReference, setCallbackReference] = useState('');
  const [operationalNotes, setOperationalNotes] = useState('');
  const [simZoneKey, setSimZoneKey] = useState<SimulatedZoneKey>('NONE');
  const [customLat, setCustomLat] = useState('');
  const [customLng, setCustomLng] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(true);
  const [intakeState, setIntakeState] = useState<IntakeState>('DRAFT');
  const [idempotencyKey] = useState(() => `intake-${crypto.randomUUID()}`);
  const [savedLocalDraftId, setSavedLocalDraftId] = useState<string | null>(null);
  const [preferredLang, setPreferredLang] = useState<SupportedLanguage>(() =>
    loadPreferredLanguage()
  );
  const [result, setResult] = useState<{
    missionCode: string;
    missionId?: string;
    linkedToAccount: boolean;
    publicStatusToken?: string;
    disclaimer: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiGet<{ contacts: Array<{ service_number: string; service_label: string }> }>(
      '/public/emergency-contacts?jurisdiction=IN-DEMO-01'
    )
      .then((res) => {
        if (res.data.contacts.length > 0) setContacts(res.data.contacts);
      })
      .catch(() => {
        // Keep safe built-in 112/108 defaults if API temporarily unreachable
      });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (locationLabel.trim().length < 2 || landmarkDescription.trim().length < 2) {
      setError('Please enter both a location/area and a recognizable landmark.');
      return;
    }

    const selectedZone = SIMULATED_ZONE_OPTIONS.find((z) => z.key === simZoneKey) ?? SIMULATED_ZONE_OPTIONS[0]!;
    let resolvedLat: number | null = selectedZone?.latitude ?? null;
    let resolvedLng: number | null = selectedZone?.longitude ?? null;

    if (simZoneKey === 'CUSTOM') {
      const parsedLat = Number(customLat.trim());
      const parsedLng = Number(customLng.trim());
      if (
        !customLat.trim() ||
        !customLng.trim() ||
        Number.isNaN(parsedLat) ||
        Number.isNaN(parsedLng) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        setError('Enter valid synthetic latitude (-90 to 90) and longitude (-180 to 180), or choose Landmark only.');
        return;
      }
      resolvedLat = parsedLat;
      resolvedLng = parsedLng;
    }

    const hasSimulatedCoords = resolvedLat !== null && resolvedLng !== null;
    const locationPayload = hasSimulatedCoords
      ? {
          locationLabel: locationLabel.trim(),
          landmarkDescription: landmarkDescription.trim(),
          latitude: resolvedLat,
          longitude: resolvedLng,
          locationConfidence: 'MEDIUM' as const,
          locationSource: 'SIMULATION' as const,
          isRuralArea: selectedZone?.isRuralArea ?? false,
        }
      : {
          locationLabel: locationLabel.trim(),
          landmarkDescription: landmarkDescription.trim(),
          locationConfidence: 'LOW' as const,
          locationSource: 'LANDMARK_ONLY' as const,
          isRuralArea: true,
        };
    setSubmitting(true);
    setIntakeState('SUBMITTED');
    setError(null);
    try {
      if (isAuthenticatedPatient) {
        const res = await apiPost<{
          deduplicated: boolean;
          mission: { id: string; mission_code: string; current_state: string };
          publicStatusToken?: string;
          publicStatusExpiresAt?: string;
        }>('/missions', {
          categoryCode,
          source: 'PATIENT_PORTAL',
          location: locationPayload,
          callbackReference: callbackReference.trim() || undefined,
          operationalNotes: operationalNotes.trim() || undefined,
          idempotencyKey,
        });
        setResult({
          missionId: res.data.mission.id,
          missionCode: res.data.mission.mission_code,
          linkedToAccount: true,
          publicStatusToken: res.data.publicStatusToken,
          disclaimer:
            'Synthetic prototype intake linked to your patient account. For real emergencies call 112 immediately.',
        });
      } else {
        const res = await apiPost<{
          missionCode: string;
          status: string;
          publicStatusToken?: string;
          disclaimer: string;
        }>('/public/intake', {
          categoryCode,
          location: locationPayload,
          callbackReference: callbackReference.trim() || undefined,
          operationalNotes: operationalNotes.trim() || undefined,
          idempotencyKey,
        });
        setResult({
          missionCode: res.data.missionCode,
          linkedToAccount: false,
          publicStatusToken: res.data.publicStatusToken,
          disclaimer: res.data.disclaimer,
        });
      }
      setIntakeState('MISSION_CREATED');
      if (savedLocalDraftId) {
        removeDraftForUser('public-intake', savedLocalDraftId);
        setSavedLocalDraftId(null);
      }
    } catch (err) {
      setIntakeState('UNABLE_TO_SUBMIT');
      const saved = saveDraftForUser('public-intake', {
        localDraftId: savedLocalDraftId ?? undefined,
        operationType: 'PHONE_ASSISTED_INTAKE_DRAFT',
        idempotencyKey,
        payload: {
          categoryCode,
          locationLabel: locationLabel.trim(),
          landmarkDescription: landmarkDescription.trim(),
          callbackReference: callbackReference.trim() || undefined,
          operationalNotes: operationalNotes.trim() || undefined,
          source: 'PHONE_REPORTED',
        },
        syncState: 'RETRYABLE_FAILURE',
      });
      if (saved.draft) {
        setSavedLocalDraftId(saved.draft.localDraftId);
      }
      setError(
        err instanceof Error
          ? `${err.message} Saved on this device — NOT yet submitted to LifelineGrid. Call 112 directly for immediate emergency assistance.`
          : 'Unable to submit request. Saved on this device — NOT yet submitted. Call 112 directly for immediate emergency assistance.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <div className="rounded-[var(--radius-lg)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] p-4">
        <div className="flex items-start gap-2 text-sm font-bold text-[var(--color-coral-ink)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>In a real emergency, call official services immediately (do not wait for this form).</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {contacts.map((c) => (
            <a
              key={c.service_number}
              href={`tel:${c.service_number}`}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-coral)] px-3.5 py-2 text-xs font-bold text-white no-underline"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call {c.service_number} — {c.service_label}
            </a>
          ))}
        </div>
      </div>

      <section className="lg-form-surface rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        {isAuthenticatedPatient ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] px-3.5 py-2.5 text-xs text-[var(--color-teal-ink)]">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Signed in as {user?.displayName ?? 'Patient'} — this request will be linked to your patient account.
              </span>
            </div>
            <Link
              to="/patient"
              className="inline-flex items-center gap-1 font-bold underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Patient Dashboard
            </Link>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-[var(--color-navy)]">
              Rapid Emergency Coordination Intake (Synthetic Demo)
            </h1>
            <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
              Minimum information only. User-entered landmark location is never presented as verified GPS.
            </p>
          </div>
          <span className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-navy)]">
            {intakeState}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2.5">
          <LanguageSelector value={preferredLang} onChange={setPreferredLang} />
          <SpeakStatusButton
            text={translate(preferredLang, 'emergency.call112')}
            language={preferredLang}
          />
        </div>
        {preferredLang !== 'en' && (
          <p className="mt-1.5 text-[10px] text-[var(--color-ink-muted)]">
            {translate(preferredLang, 'translation.unverified')}
          </p>
        )}

        {result ? (
          <div className="mt-5 space-y-3 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-4 text-xs text-[var(--color-teal-ink)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold">Mission Created: {result.missionCode}</p>
              {result.linkedToAccount ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-deep-teal)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  LINKED TO PATIENT ACCOUNT
                </span>
              ) : null}
            </div>
            <p>{result.disclaimer}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {result.linkedToAccount ? (
                <Link
                  to="/patient"
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-deep-teal)] px-3.5 py-2 font-bold text-white no-underline"
                >
                  View in Patient Dashboard
                </Link>
              ) : null}
              {result.publicStatusToken ? (
                <Link
                  to={`/family-status?token=${encodeURIComponent(result.publicStatusToken)}`}
                  className="inline-block rounded-[var(--radius-md)] bg-[var(--color-navy)] px-3.5 py-2 font-bold text-white no-underline"
                >
                  Open Limited Status &amp; Family Coordination Link
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div>
              <span className="block text-[11px] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
                Emergency Category (One Tap)
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.code}
                    type="button"
                    onClick={() => setCategoryCode(cat.code)}
                    className={`cursor-pointer rounded-[var(--radius-md)] border px-3 py-2 text-left text-xs font-bold ${
                      categoryCode === cat.code
                        ? 'border-[var(--color-navy)] bg-[var(--color-navy)] text-white'
                        : 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink)]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="intake-location" className="block text-[11px] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
                Location / Village / Area *
              </label>
              <input
                id="intake-location"
                type="text"
                required
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="e.g. Rampur Village Main Road"
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="intake-landmark" className="block text-[11px] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
                Nearest Landmark *
              </label>
              <input
                id="intake-landmark"
                type="text"
                required
                value={landmarkDescription}
                onChange={(e) => setLandmarkDescription(e.target.value)}
                placeholder="e.g. Beside Main Bus Stand Water Tank"
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="intake-sim-zone" className="block text-[11px] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
                Optional: Simulated Demo Coordinates (For ETA)
              </label>
              <select
                id="intake-sim-zone"
                value={simZoneKey}
                onChange={(e) => setSimZoneKey(e.target.value as SimulatedZoneKey)}
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]"
              >
                {SIMULATED_ZONE_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10.5px] text-[var(--color-ink-muted)]">
                {simZoneKey === 'NONE'
                  ? 'No coordinates will be sent. Landmark-only entries are never treated as verified GPS; Dispatch Advisor will show ETA unavailable.'
                  : 'Coordinates are explicitly tagged as SIMULATION (not verified GPS) so Dispatch Advisor can compute a simulated ETA.'}
              </p>

              {simZoneKey === 'CUSTOM' ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="intake-custom-lat" className="block text-[10px] font-medium uppercase text-[var(--color-ink-muted)]">
                      Synthetic Latitude
                    </label>
                    <input
                      id="intake-custom-lat"
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      value={customLat}
                      onChange={(e) => setCustomLat(e.target.value)}
                      placeholder="e.g. 12.9716"
                      className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="intake-custom-lng" className="block text-[10px] font-medium uppercase text-[var(--color-ink-muted)]">
                      Synthetic Longitude
                    </label>
                    <input
                      id="intake-custom-lng"
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      value={customLng}
                      onChange={(e) => setCustomLng(e.target.value)}
                      placeholder="e.g. 77.5946"
                      className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div>
              <label htmlFor="intake-callback" className="block text-[11px] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
                Callback Number (Optional)
              </label>
              <input
                id="intake-callback"
                type="tel"
                value={callbackReference}
                onChange={(e) => setCallbackReference(e.target.value)}
                placeholder="Optional phone reference"
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="intake-notes" className="block text-[11px] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
                Short Description (Optional)
              </label>
              <textarea
                id="intake-notes"
                rows={2}
                value={operationalNotes}
                onChange={(e) => setOperationalNotes(e.target.value)}
                placeholder="No detailed medical history required."
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-sm"
              />
              <div className="mt-2">
                <VoiceDraftInput
                  language={preferredLang}
                  onConfirmText={(confirmedText) =>
                    setOperationalNotes((prev) =>
                      prev.trim() ? `${prev.trim()} ${confirmedText}` : confirmedText
                    )
                  }
                />
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-[var(--color-ink-muted)]">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I understand this is a synthetic prototype intake and only minimal coordination data is recorded.
              </span>
            </label>

            {error ? (
              <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || !privacyAccepted}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Submitting Request...' : 'Submit Coordination Request'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
