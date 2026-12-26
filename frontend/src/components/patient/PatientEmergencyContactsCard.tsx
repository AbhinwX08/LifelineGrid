import { ArrowRight, Plus } from 'lucide-react';
import type { EmergencyContactRecord } from '../../services/patient.service';

interface PatientEmergencyContactsCardProps {
  contacts: EmergencyContactRecord[];
  loading: boolean;
  onAddContact: () => void;
  onManage: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EC';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function PatientEmergencyContactsCard({
  contacts,
  loading,
  onAddContact,
  onManage,
}: PatientEmergencyContactsCardProps) {
  const visible = contacts.slice(0, 2);

  return (
    <section className="lg-patient-card flex flex-col justify-between p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold text-[#102533]">Emergency Contacts</h3>
        <button
          type="button"
          onClick={onManage}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#077d73] hover:underline"
        >
          <span>Manage</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {loading ? (
        <p className="mt-6 text-xs text-[#526273]">Loading emergency contacts…</p>
      ) : (
        <div className="mt-4 flex flex-wrap items-start justify-around gap-4 py-1">
          {visible.map((c) => (
            <div key={c.id} className="flex w-[88px] flex-col items-center text-center">
              <span
                className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#23c7b7] to-[#077d73] font-display text-sm font-bold text-white shadow-sm"
                aria-hidden="true"
              >
                {getInitials(c.contact_name)}
              </span>
              <p className="mt-2 truncate w-full text-xs font-bold text-[#102533]">
                {c.contact_name.replace(/\s*\[DEMO\]/i, '')}
              </p>
              <p className="truncate w-full text-[10px] text-[#526273]">({c.relationship})</p>
              {c.is_primary ? (
                <span className="mt-1 rounded-full bg-[#077d73] px-2.5 py-0.5 text-[9px] font-bold text-white">
                  Primary
                </span>
              ) : null}
            </div>
          ))}

          {/* Add Contact Circle Matching Reference */}
          <button
            type="button"
            onClick={onAddContact}
            className="group flex w-[88px] cursor-pointer flex-col items-center text-center"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-[#077d73]/45 bg-white/80 text-[#077d73] transition-colors group-hover:border-[#077d73] group-hover:bg-[#ddf5f1]">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-2 text-xs font-bold text-[#077d73]">Add Contact</p>
          </button>
        </div>
      )}

      {!loading && contacts.length === 0 ? (
        <p className="mt-2 text-center text-[11px] text-[#526273]">
          No emergency contacts saved yet. Add a trusted contact for coordination.
        </p>
      ) : null}
    </section>
  );
}
