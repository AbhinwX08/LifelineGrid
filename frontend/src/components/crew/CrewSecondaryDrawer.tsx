import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';
import type { PatientVitalsLatestPayload } from '../../services/vitals.service';
import { formatIstDateTime } from '../../utils/datetime';
import { CrewBottomRow } from './CrewBottomRow';
import { CrewMaintenancePanel } from './CrewMaintenancePanel';

type DisclosureTab = 'operations' | 'evidence' | 'maintenance' | 'diagnostics';

interface CrewSecondaryDrawerProps {
  mission: CrewActiveMission | null;
  workspace: CrewWorkspacePayload;
  ambulanceId?: string | null;
  vitals: PatientVitalsLatestPayload | null;
  actionBusy: boolean;
  onAcknowledge: () => void;
  onTransition: (nextState: string) => void;
  onArrival: () => void;
  onInitiateHandover: () => void;
  onShiftReadyYes: () => void;
  onShiftReadyNo: () => void;
  onOpenNavigation: () => void;
  onOpenCommunication: () => void;
  onOpenSupport: () => void;
  onOpenEscalate: () => void;
  onOpenMissionDetails: () => void;
  onOpenPatient: () => void;
  onOpenVitals: () => void;
  onOpenCrew: () => void;
  onOpenClinicalCoordination: () => void;
}

const TABS: ReadonlyArray<{ id: DisclosureTab; label: string; icon: typeof ClipboardList }> = [
  { id: 'operations', label: 'Timeline, Crew 3D & Orbital', icon: Users },
  { id: 'evidence', label: 'TRUSTNET Evidence', icon: ShieldCheck },
  { id: 'maintenance', label: 'Maintenance Records', icon: Wrench },
  { id: 'diagnostics', label: 'Diagnostics & Location Meta', icon: Activity },
];

export function CrewSecondaryDrawer(props: CrewSecondaryDrawerProps) {
  const { mission, workspace, ambulanceId } = props;
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<DisclosureTab>('operations');

  const openTab = (tab: DisclosureTab) => {
    if (expanded && activeTab === tab) {
      setExpanded(false);
    } else {
      setActiveTab(tab);
      setExpanded(true);
    }
  };

  return (
    <section
      aria-label="Secondary operational details"
      className="lg-crew-panel overflow-hidden rounded-2xl border border-[#17445b] bg-[#081d2d]/95"
      data-testid="relay-secondary-drawer"
    >
      {/* Compact Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/70 bg-[#051828]/90 px-3 py-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Secondary crew details"
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const isSelected = expanded && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => openTab(id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? 'border-[#27e8f2]/70 bg-[#0b3146] text-[#eaf7fc]'
                    : 'border-[#17445b] bg-[#071d2f] text-[#9eb8c7] hover:border-[#27e8f2]/40 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          aria-expanded={expanded}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#071d2f] px-2.5 py-1.5 font-mono text-[10px] font-semibold text-[#cbe5f0] hover:border-[#27e8f2]/60 hover:text-white"
        >
          <span>{expanded ? 'Collapse' : 'Expand Details'}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Progressive Disclosure Content */}
      {expanded ? (
        <div className="p-4">
          {activeTab === 'operations' ? (
            <CrewBottomRow
              mission={mission}
              workspace={workspace}
              vitals={props.vitals}
              actionBusy={props.actionBusy}
              onAcknowledge={props.onAcknowledge}
              onTransition={props.onTransition}
              onArrival={props.onArrival}
              onInitiateHandover={props.onInitiateHandover}
              onShiftReadyYes={props.onShiftReadyYes}
              onShiftReadyNo={props.onShiftReadyNo}
              onOpenNavigation={props.onOpenNavigation}
              onOpenCommunication={props.onOpenCommunication}
              onOpenSupport={props.onOpenSupport}
              onOpenEscalate={props.onOpenEscalate}
              onOpenMissionDetails={props.onOpenMissionDetails}
              onOpenPatient={props.onOpenPatient}
              onOpenVitals={props.onOpenVitals}
              onOpenCrew={props.onOpenCrew}
              onOpenClinicalCoordination={props.onOpenClinicalCoordination}
            />
          ) : activeTab === 'evidence' ? (
            <div className="grid gap-4 lg:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[#17445b] bg-[#061826] p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                  TRUSTNET Passport Details
                </h3>
                <dl className="space-y-1.5">
                  {[
                    ['Status', workspace.trustnet.verification_status],
                    ['Category', workspace.trustnet.verification_category],
                    ['Evidence Ref', workspace.trustnet.evidence_reference ?? 'None recorded'],
                    [
                      'Verified At',
                      workspace.trustnet.verification_timestamp
                        ? formatIstDateTime(workspace.trustnet.verification_timestamp)
                        : 'Not recorded',
                    ],
                    [
                      'Expires At',
                      workspace.trustnet.expiry_timestamp
                        ? formatIstDateTime(workspace.trustnet.expiry_timestamp)
                        : 'Not recorded',
                    ],
                    ['Suspension Reason', workspace.trustnet.suspension_reason ?? 'None'],
                    ['Notes', workspace.trustnet.status_reason],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="flex justify-between gap-2 border-b border-[#17445b]/40 pb-1 last:border-b-0">
                      <dt className="text-[#8ba7b8]">{k}</dt>
                      <dd className="text-right font-mono font-semibold text-[#eaf7fc]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="rounded-xl border border-[#17445b] bg-[#061826] p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                  Open Operational Issues ({workspace.openIssues.length})
                </h3>
                {workspace.openIssues.length === 0 ? (
                  <p className="text-[#8ba7b8]">No operational issues recorded for this unit.</p>
                ) : (
                  <ul className="space-y-2">
                    {workspace.openIssues.map((iss) => (
                      <li key={iss.id} className="rounded-lg border border-[#17445b]/80 bg-[#082033] p-2.5">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-mono font-bold text-[#eaf7fc]">
                            {iss.issue_category} · {iss.severity}
                          </span>
                          <span className="font-mono text-[10px] text-[#ffd38f]">
                            {iss.resolution_status}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#b8d4e3]">
                          {iss.explanation ?? 'No additional explanation recorded.'}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : activeTab === 'maintenance' ? (
            <CrewMaintenancePanel ambulanceId={ambulanceId} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[#17445b] bg-[#061826] p-4 space-y-1.5">
                <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                  Vehicle &amp; Location Metadata
                </h3>
                <dl className="space-y-1.5">
                  {[
                    ['Vehicle Code', workspace.vehicle?.vehicleCode ?? 'Unassigned'],
                    ['Registration', workspace.vehicle?.registrationReference ?? '—'],
                    ['Type', workspace.vehicle?.typeName ?? workspace.vehicle?.typeCode ?? '—'],
                    ['Service Zone', workspace.vehicle?.zoneName?.replace(/\s*\[DEMO\]/gi, '') ?? '—'],
                    [
                      'Coordinates',
                      workspace.vehicle?.latitude != null && workspace.vehicle?.longitude != null
                        ? `${workspace.vehicle.latitude.toFixed(5)}, ${workspace.vehicle.longitude.toFixed(5)}`
                        : 'Unavailable',
                    ],
                    ['Location Source', workspace.vehicle?.locationSource ?? 'UNKNOWN'],
                    ['Simulated Position', workspace.vehicle?.isSimulatedLocation ? 'YES (Synthetic)' : 'NO'],
                    [
                      'Crew Identity',
                      `${workspace.crew.displayName.replace(/\s*\[DEMO\]/gi, '')} (${workspace.crew.email ?? 'Session-bound'})`,
                    ],
                    ['Organization', workspace.crew.organizationName?.replace(/\s*\[DEMO\]/gi, '') ?? workspace.crew.operatorName],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="flex justify-between gap-2 border-b border-[#17445b]/40 pb-1 last:border-b-0">
                      <dt className="text-[#8ba7b8]">{k}</dt>
                      <dd className="text-right font-mono font-semibold text-[#eaf7fc]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="rounded-xl border border-[#17445b] bg-[#061826] p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                  Integration Readiness &amp; Mission History
                </h3>
                <ul className="space-y-1.5">
                  {[
                    ['Live Vehicle GPS', workspace.integrations.liveGpsConfigured],
                    ['Live Vital Signs Hardware', workspace.integrations.liveVitalsConfigured],
                    ['Live Routing & Traffic', workspace.integrations.liveRoutingConfigured],
                    ['Open-Meteo Weather', workspace.integrations.weatherProviderConfigured],
                    ['External SMS / Voice / Push', workspace.integrations.externalMessagingConfigured],
                  ].map(([label, enabled]) => (
                    <li key={String(label)} className="flex items-center justify-between gap-2 rounded-lg border border-[#17445b]/60 bg-[#082033] px-3 py-1.5">
                      <span className="text-[#cbe5f0]">{String(label)}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                          enabled
                            ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
                            : 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
                        }`}
                      >
                        {enabled ? 'CONFIGURED' : 'NOT CONFIGURED'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
