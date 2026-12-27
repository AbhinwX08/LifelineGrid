import { useMemo, useState, type FormEvent } from 'react';
import { formatIstDate, formatIstDateTime } from '../../utils/datetime';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Clock,
  FileCheck2,
  MapPin,
  PhoneCall,
  Plus,
  ShieldAlert,
  Siren,
  Star,
  Trash2,
} from 'lucide-react';
import type { OperationalMissionRow } from '../../services/mission-lifecycle.service';
import type {
  EmergencyContactRecord,
  NearbyHospitalRecord,
  PatientNotificationRecord,
  PatientProfileRecord,
} from '../../services/patient.service';

// --- 1. Emergency Assistance View ---
export function PatientEmergencyView({
  missions,
}: {
  missions: OperationalMissionRow[];
}) {
  return (
    <div className="space-y-4">
      <div className="lg-patient-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-xl font-extrabold text-[#102533]">
              Emergency Assistance
            </h2>
            <p className="mt-1 text-sm text-[#38525f]">
              For life-threatening emergencies, call official emergency services directly. Lifeline
              Grid complements — and does not replace — 112 or 108.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <a
              href="tel:112"
              className="lg-patient-cta-emergency inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold no-underline"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              <span>Call 112 (National)</span>
            </a>
            <a
              href="tel:108"
              className="inline-flex items-center gap-2 rounded-full border-2 border-[#d7263d]/45 bg-white px-4 py-2.5 text-xs font-bold text-[#b42332] no-underline hover:bg-[#fce8e9]"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              <span>Call 108 (Ambulance)</span>
            </a>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3 border-t border-[#077d73]/12 pt-5">
          <Link
            to="/intake"
            className="lg-patient-cta-emergency inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-extrabold uppercase tracking-wide no-underline"
          >
            <Siren className="h-4 w-4" aria-hidden="true" />
            <span>Open Emergency Intake Form</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            to="/family-status"
            className="lg-patient-cta-teal inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold no-underline"
          >
            <span>Track via Family Status Token</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="lg-patient-card p-6">
        <h3 className="font-display text-sm font-bold text-[#102533]">
          My Authorized Care Missions ({missions.length})
        </h3>
        {missions.length === 0 ? (
          <p className="mt-3 text-xs text-[#526273]">
            No emergency coordination missions are currently linked to your account.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {missions.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/75 p-4"
              >
                <div>
                  <p className="font-mono text-xs font-bold text-[#102533]">{m.missionCode}</p>
                  <p className="mt-0.5 text-xs text-[#4c6270]">
                    Stage: <strong>{m.canonicalStage.replaceAll('_', ' ')}</strong>
                    {m.assignedAmbulanceCode ? ` · Unit: ${m.assignedAmbulanceCode}` : ''}
                    {m.receivingHospitalName ? ` · Hospital: ${m.receivingHospitalName}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-[#dff5f2] px-3 py-1 font-mono text-[10px] font-bold text-[#066c5f]">
                  {m.etaMaxSeconds != null
                    ? `${m.isSimulatedEta ? '~' : ''}${Math.max(1, Math.round(m.etaMaxSeconds / 60))}m ${m.isSimulatedEta ? 'SIM' : 'ETA'}`
                    : 'ETA unavailable'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import { FrostedFolderLookbook, type FolderSheet } from '../ui/frosted-folder-lookbook';

function buildMissionSheetSvg(mission: OperationalMissionRow): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const stage = mission.canonicalStage.replaceAll('_', ' ');
  const dateLabel = formatIstDate(mission.updatedAt);
  const isCompleted = mission.canonicalStage === 'MISSION_COMPLETED';
  const accent = isCompleted ? '#207f61' : '#0b6e68';
  const badgeBg = isCompleted ? '#dcf7ee' : '#dff5f2';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 460" width="360" height="460">
    <rect width="360" height="460" fill="#f7fbfc"/>
    <rect x="0" y="0" width="360" height="10" fill="${accent}"/>
    <text x="26" y="48" font-family="ui-monospace,monospace" font-size="13" font-weight="700" fill="${accent}" letter-spacing="1.8">CARE MISSION RECORD</text>
    <text x="26" y="88" font-family="system-ui,sans-serif" font-size="24" font-weight="800" fill="#102533">${esc(mission.missionCode)}</text>
    <rect x="26" y="108" width="308" height="34" rx="8" fill="${badgeBg}"/>
    <text x="40" y="130" font-family="ui-monospace,monospace" font-size="12" font-weight="700" fill="${accent}">${esc(stage)}</text>
    <line x1="26" y1="170" x2="334" y2="170" stroke="#d5e4ea" stroke-width="1.5"/>
    <text x="26" y="200" font-family="ui-monospace,monospace" font-size="11" fill="#5b7280">LAST UPDATED</text>
    <text x="26" y="222" font-family="system-ui,sans-serif" font-size="15" font-weight="700" fill="#102533">${esc(dateLabel)}</text>
    <text x="26" y="264" font-family="ui-monospace,monospace" font-size="11" fill="#5b7280">HANDOVER REFERENCE</text>
    <text x="26" y="286" font-family="system-ui,sans-serif" font-size="15" font-weight="600" fill="#102533">${esc(mission.handoverReference ?? 'Not recorded')}</text>
    <rect x="26" y="330" width="308" height="62" rx="10" fill="#edf4f7" stroke="#cfe0e7"/>
    <text x="40" y="356" font-family="ui-monospace,monospace" font-size="10.5" font-weight="700" fill="#4c6270">SYNTHETIC DEMO SUMMARY</text>
    <text x="40" y="376" font-family="system-ui,sans-serif" font-size="11.5" fill="#526273">No external EHR/ABDM PDF attached.</text>
    <path d="M26 424 H96 L112 406 L128 438 L142 416 L154 424 H334" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// --- 2. My Health Records View ---
export function PatientRecordsView({
  missions,
}: {
  missions: OperationalMissionRow[];
}) {
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);

  const folderSheets = useMemo<FolderSheet[]>(
    () =>
      missions.slice(0, 4).map((m, idx) => ({
        id: m.id,
        image: buildMissionSheetSvg(m),
        alt: `Care Mission ${m.missionCode} summary document`,
        code: `Doc 0${idx + 1}`,
        title: m.missionCode,
        detail: m.canonicalStage.replaceAll('_', ' '),
      })),
    [missions]
  );

  return (
    <div className="space-y-4">
      <div className="lg-patient-card p-6">
        <h2 className="font-display text-xl font-extrabold text-[#102533]">My Health Records</h2>
        <p className="mt-1 text-xs text-[#4c6270]">
          External diagnostic PDFs, wearable vitals, prescriptions, and appointments are not yet
          connected to an external EHR/ABDM integration. Only authorized Care Mission summaries are
          displayed below.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-dashed border-[#077d73]/30 bg-white/60 p-4 text-center">
            <p className="text-xs font-bold text-[#102533]">Wearable Vitals</p>
            <p className="mt-1 text-[11px] text-[#526273]">No health readings available.</p>
          </div>
          <div className="rounded-2xl border border-dashed border-[#077d73]/30 bg-white/60 p-4 text-center">
            <p className="text-xs font-bold text-[#102533]">Medications</p>
            <p className="mt-1 text-[11px] text-[#526273]">No medication feed connected.</p>
          </div>
          <div className="rounded-2xl border border-dashed border-[#077d73]/30 bg-white/60 p-4 text-center">
            <p className="text-xs font-bold text-[#102533]">Appointments</p>
            <p className="mt-1 text-[11px] text-[#526273]">No scheduling system connected.</p>
          </div>
        </div>
      </div>

      {folderSheets.length > 0 ? (
        <div className="lg-patient-card overflow-hidden p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h3 className="font-display text-sm font-bold text-[#102533]">
                Authorized Mission Dossier
              </h3>
              <p className="text-[11px] text-[#526273]">
                Open the frosted folder to preview your latest {folderSheets.length} Care Mission
                summaries and select a record below.
              </p>
            </div>
            <span className="rounded-full border border-[#077d73]/30 bg-[#dff5f2] px-2.5 py-1 font-mono text-[10px] font-bold text-[#077d73]">
              SYNTHETIC DEMO · {missions.length} RECORDS
            </span>
          </div>
          <FrostedFolderLookbook
            title="Care Records"
            subtitle="Authorized Mission Dossier"
            line={`${missions.length} Records · Demo Archive`}
            footer="Consent-Gated"
            wordmark="GRID"
            sheets={folderSheets}
            openLabel="Open records folder"
            closeLabel="Close records folder"
            tint="#35d6c3"
            paper="#f3f7fc"
            background="#081422"
            height="420px"
            selectedSheetId={selectedMissionId}
            onSheetSelect={(sheet) => {
              if (sheet.id) setSelectedMissionId(sheet.id);
            }}
          />
        </div>
      ) : null}

      <div className="lg-patient-card p-6">
        <h3 className="font-display text-sm font-bold text-[#102533]">
          Authorized Care Mission Records ({missions.length})
        </h3>
        {missions.length === 0 ? (
          <p className="mt-3 text-xs text-[#526273]">No Care Mission records found.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#077d73]/12">
            {missions.map((m) => {
              const isSelected = selectedMissionId === m.id;
              return (
                <li
                  key={m.id}
                  onClick={() => setSelectedMissionId(m.id)}
                  className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-2 py-3 transition-colors ${
                    isSelected ? 'bg-[#dff5f2]/90 ring-1 ring-[#077d73]/45' : 'hover:bg-[#eef8f7]/70'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#dff5f2] text-[#077d73]">
                      <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-[#102533]">Care Mission {m.missionCode}</p>
                      <p className="text-[11px] text-[#526273]">
                        {m.canonicalStage.replaceAll('_', ' ')}
                        {m.handoverReference ? ` · Handover ${m.handoverReference}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-[#526273]">
                    {formatIstDateTime(m.updatedAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// --- 3. Nearby Hospitals Full View ---
export function PatientHospitalsView({
  hospitals,
  routingNote,
  onRequestLocation,
}: {
  hospitals: NearbyHospitalRecord[];
  routingNote: string;
  onRequestLocation: () => void;
}) {
  return (
    <div className="lg-patient-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#102533]">Nearby Hospitals</h2>
          <p className="mt-1 text-xs text-[#4c6270]">{routingNote}</p>
        </div>
        <button
          type="button"
          onClick={onRequestLocation}
          className="lg-patient-cta-teal inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
        >
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Use My Location</span>
        </button>
      </div>

      <div className="mt-5 grid gap-3.5 md:grid-cols-2">
        {hospitals.map((h) => {
          const isVerified = h.verificationStatus === 'VERIFIED_CURRENT';
          const isStale = h.verificationStatus === 'STALE';
          const directionsHref =
            h.latitude !== null && h.longitude !== null
              ? `https://www.openstreetmap.org/?mlat=${h.latitude}&mlon=${h.longitude}#map=15/${h.latitude}/${h.longitude}`
              : null;

          return (
            <article
              key={h.id}
              className="flex flex-col justify-between rounded-2xl border border-white/85 bg-white/80 p-4 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#102533]">
                      {h.name.replace(/\s*\[DEMO\]/i, '')}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#526273]">{h.addressLine}</p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      isVerified
                        ? 'bg-[#d5f3eb] text-[#066c5f]'
                        : isStale
                          ? 'bg-[#fff0d5] text-[#8a5104]'
                          : 'bg-[#e9edf0] text-[#475569]'
                    }`}
                  >
                    {isVerified ? (
                      <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                    ) : isStale ? (
                      <Clock className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{h.verificationStatus.replaceAll('_', ' ')}</span>
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {h.capabilities.slice(0, 4).map((c) => (
                    <span
                      key={c.code}
                      className="rounded-full bg-[#e6f6f5] px-2 py-0.5 text-[10px] font-semibold text-[#06655d]"
                    >
                      {c.name}
                    </span>
                  ))}
                  {h.capabilities.length === 0 ? (
                    <span className="text-[10px] text-[#526273]">No verified capabilities listed</span>
                  ) : null}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#077d73]/10 pt-3">
                <span className="font-mono text-[11px] text-[#4c6270]">
                  {h.distanceKm !== null
                    ? `${h.distanceKm} km (straight-line)`
                    : 'Distance unavailable'}
                </span>
                {directionsHref ? (
                  <a
                    href={directionsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-[#077d73] px-3 py-1.5 text-[11px] font-bold text-white no-underline hover:bg-[#066960]"
                  >
                    <span>Map / Directions</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-[10px] text-[#526273]">Coords unavailable</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

// --- 4. Emergency Contacts CRUD View ---
export function PatientContactsView({
  contacts,
  onAdd,
  onSetPrimary,
  onDelete,
}: {
  contacts: EmergencyContactRecord[];
  onAdd: (payload: {
    contactName: string;
    relationship: string;
    contactReference: string;
    isPrimary: boolean;
  }) => Promise<void>;
  onSetPrimary: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phoneRef, setPhoneRef] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setSaving(true);
    try {
      await onAdd({ contactName: name, relationship, contactReference: phoneRef, isPrimary });
      setName('');
      setRelationship('');
      setPhoneRef('');
      setIsPrimary(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="lg-patient-card p-6">
        <h2 className="font-display text-xl font-extrabold text-[#102533]">
          Saved Emergency Contacts ({contacts.length})
        </h2>
        {contacts.length === 0 ? (
          <p className="mt-3 text-xs text-[#526273]">
            No emergency contacts saved yet. Use the form to add a trusted family member or carer.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/85 bg-white/80 p-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-[#102533]">
                    {c.contact_name}{' '}
                    <span className="text-xs font-normal text-[#526273]">({c.relationship})</span>
                  </p>
                  <p className="font-mono text-xs text-[#4c6270]">{c.contact_reference}</p>
                </div>
                <div className="flex items-center gap-2">
                  {c.is_primary ? (
                    <span className="rounded-full bg-[#077d73] px-2.5 py-1 text-[10px] font-bold text-white">
                      Primary
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onSetPrimary(c.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#077d73]/30 bg-white px-2.5 py-1 text-[10px] font-bold text-[#077d73] hover:bg-[#ddf5f1]"
                    >
                      <Star className="h-3 w-3" aria-hidden="true" />
                      <span>Set Primary</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${c.contact_name}`}
                    onClick={() => void onDelete(c.id)}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#d7263d]/30 text-[#b42332] hover:bg-[#fce8e9]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} className="lg-patient-card space-y-3 p-6">
        <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#102533]">
          <Plus className="h-4 w-4 text-[#077d73]" aria-hidden="true" />
          <span>Add Emergency Contact</span>
        </h3>
        {err ? (
          <p role="alert" className="rounded-xl bg-[#fce8e9] p-2.5 text-xs text-[#b42332]">
            {err}
          </p>
        ) : null}
        <label className="block text-xs font-semibold text-[#172a40]">
          Full Name
          <input
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          />
        </label>
        <label className="block text-xs font-semibold text-[#172a40]">
          Relationship
          <input
            required
            minLength={2}
            placeholder="e.g. Spouse, Parent, Sibling"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          />
        </label>
        <label className="block text-xs font-semibold text-[#172a40]">
          Phone / Callback Reference
          <input
            required
            minLength={4}
            placeholder="+91-XXXXXXXXXX"
            value={phoneRef}
            onChange={(e) => setPhoneRef(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-[#172a40]">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(e) => setIsPrimary(e.target.checked)}
          />
          <span>Mark as primary emergency contact</span>
        </label>
        <button
          type="submit"
          disabled={saving}
          className="lg-patient-cta-teal w-full cursor-pointer rounded-full py-2.5 text-xs font-bold disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save Contact'}
        </button>
      </form>
    </div>
  );
}

// --- 5. Notifications View ---
export function PatientNotificationsView({
  notifications,
  deliveryMode,
}: {
  notifications: PatientNotificationRecord[];
  deliveryMode: string;
}) {
  return (
    <div className="lg-patient-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-extrabold text-[#102533]">Notifications</h2>
        <span className="rounded-full bg-[#e6f6f5] px-3 py-1 font-mono text-[10px] font-bold text-[#06655d]">
          Channel: {deliveryMode}
        </span>
      </div>
      <p className="mt-1 text-xs text-[#526273]">
        External SMS, email, and push delivery are not configured. Only persisted in-app updates appear here.
      </p>
      {notifications.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-[#077d73]/28 bg-white/60 p-8 text-center">
          <Bell className="mx-auto h-7 w-7 text-[#077d73]/65" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-[#102533]">No notifications yet</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {notifications.map((n) => (
            <li
              key={n.id}
              className="rounded-2xl border border-white/85 bg-white/80 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#102533]">{n.title}</p>
                <span className="font-mono text-[11px] text-[#526273]">
                  {formatIstDateTime(n.created_at)}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#4c6270]">{n.message}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- 6. Settings / Stay Prepared Profile Editor ---
export function PatientSettingsView({
  profile,
  fallbackName,
  onSave,
}: {
  profile: PatientProfileRecord | null;
  fallbackName: string;
  onSave: (payload: {
    displayName: string;
    contactReference: string | null;
    preferredLanguage: string;
    coordinationNotes: string | null;
    affordabilityPreference: 'PUBLIC' | 'LOW_COST' | 'INSURED' | 'ANY' | null;
  }) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(profile?.display_name ?? fallbackName);
  const [contactReference, setContactReference] = useState(profile?.contact_reference ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState(profile?.preferred_language ?? 'en');
  const [coordinationNotes, setCoordinationNotes] = useState(profile?.coordination_notes ?? '');
  const [affordability, setAffordability] = useState<string>(
    profile?.affordability_preference ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    setSavedMsg(null);
    try {
      await onSave({
        displayName,
        contactReference: contactReference.trim() || null,
        preferredLanguage,
        coordinationNotes: coordinationNotes.trim() || null,
        affordabilityPreference: (affordability || null) as
          | 'PUBLIC'
          | 'LOW_COST'
          | 'INSURED'
          | 'ANY'
          | null,
      });
      setSavedMsg('Your emergency coordination profile has been updated.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="lg-patient-card max-w-2xl space-y-4 p-6">
      <div>
        <h2 className="font-display text-xl font-extrabold text-[#102533]">
          Patient Profile &amp; Settings
        </h2>
        <p className="mt-1 text-xs text-[#526273]">
          Keep your coordination preferences up to date. Minimal data only — no Aadhaar or sensitive national IDs required.
        </p>
      </div>

      {savedMsg ? (
        <p role="status" className="rounded-xl bg-[#d5f3eb] p-3 text-xs font-semibold text-[#066c5f]">
          {savedMsg}
        </p>
      ) : null}
      {err ? (
        <p role="alert" className="rounded-xl bg-[#fce8e9] p-3 text-xs text-[#b42332]">
          {err}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-[#172a40]">
          Display Name
          <input
            required
            minLength={2}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          />
        </label>
        <label className="block text-xs font-semibold text-[#172a40]">
          Callback Reference
          <input
            value={contactReference}
            onChange={(e) => setContactReference(e.target.value)}
            placeholder="+91-XXXXXXXXXX"
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          />
        </label>
        <label className="block text-xs font-semibold text-[#172a40]">
          Preferred Language
          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          >
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="pa">Punjabi</option>
          </select>
        </label>
        <label className="block text-xs font-semibold text-[#172a40]">
          Facility Preference
          <select
            value={affordability}
            onChange={(e) => setAffordability(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
          >
            <option value="">No preference</option>
            <option value="PUBLIC">Public</option>
            <option value="LOW_COST">Low Cost</option>
            <option value="INSURED">Insured</option>
            <option value="ANY">Any</option>
          </select>
        </label>
      </div>

      <label className="block text-xs font-semibold text-[#172a40]">
        Emergency Coordination Notes
        <textarea
          rows={3}
          maxLength={500}
          value={coordinationNotes}
          onChange={(e) => setCoordinationNotes(e.target.value)}
          placeholder="Optional access or communication notes for authorized responders…"
          className="mt-1 w-full rounded-xl border border-[#b9c6cf] bg-white px-3 py-2 text-xs text-[#102533]"
        />
      </label>

      <button
        type="submit"
        disabled={saving}
        className="lg-patient-cta-teal cursor-pointer rounded-full px-6 py-2.5 text-xs font-bold disabled:opacity-60"
      >
        {saving ? 'Saving…' : 'Save Preferences'}
      </button>
    </form>
  );
}
