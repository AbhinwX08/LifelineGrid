import {
  Activity,
  Ambulance,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Navigation,
  Route,
  UserRound,
} from 'lucide-react';
import type { CrewActiveMission, CrewWorkspacePayload } from '../../services/crew.service';
import type { PatientVitalsLatestPayload } from '../../services/vitals.service';
import { formatIstTime } from '../../utils/datetime';
import type { OrbitalTimelineNode } from '../ui/radial-orbital-timeline';

export interface MissionOrbitalHandlers {
  onOpenMission: () => void;
  onOpenPatient: () => void;
  onOpenVitals: () => void;
  onOpenCrew: () => void;
  onOpenRoute: () => void;
  onOpenHospital: () => void;
}

export function buildMissionOrbitalNodes(
  mission: CrewActiveMission | null,
  workspace: CrewWorkspacePayload,
  vitals: PatientVitalsLatestPayload | null,
  handlers: MissionOrbitalHandlers
): OrbitalTimelineNode[] {
  const passportStatus = workspace.trustnet.verification_status;
  const crewCount = workspace.teamMembers.length;
  const vehicleCode = workspace.vehicle?.vehicleCode ?? 'No unit assigned';
  const crewNames =
    crewCount > 0
      ? workspace.teamMembers.map((m) => m.display_name.replace(/\s*\[DEMO\]/gi, '').split(' ')[0]).join(', ')
      : workspace.crew.displayName.replace(/\s*\[DEMO\]/gi, '');

  // 1. Mission Overview
  const overviewStatus = !mission
    ? 'unavailable'
    : mission.canonicalStage === 'MISSION_COMPLETED'
      ? 'completed'
      : mission.isActive
        ? 'active'
        : 'pending';

  // 2. Patient Information
  const patient = mission?.patient ?? null;
  const patientStatus = !mission
    ? 'unavailable'
    : patient
      ? 'completed'
      : 'awaiting-data';

  // 3. Vital Signs
  const hasVitals = Boolean(vitals?.hasReadings);
  const vitalsFreshness = vitals?.overallFreshness ?? null;
  const metricList = vitals
    ? [
        vitals.metrics.heartRate,
        vitals.metrics.spo2,
        vitals.metrics.bloodPressure,
        vitals.metrics.temperature,
        vitals.metrics.respiratoryRate,
      ]
    : [];
  const hasAbnormalVitals = metricList.some((m) => Boolean(m.thresholdNotice));
  const vitalsStatus = !mission
    ? 'unavailable'
    : hasAbnormalVitals
      ? 'attention'
      : hasVitals && vitalsFreshness === 'CURRENT'
        ? 'completed'
        : 'awaiting-data';

  const hrVal = vitals?.metrics.heartRate.value ?? null;
  const spo2Val = vitals?.metrics.spo2.value ?? null;
  const vitalsPrimary =
    hasVitals && (hrVal !== null || spo2Val !== null)
      ? `HR ${hrVal !== null ? Math.round(hrVal) : '—'} bpm · SpO₂ ${spo2Val !== null ? Math.round(spo2Val) : '—'}%`
      : 'No readings recorded';

  // 4. Crew & Vehicle
  const crewStatus =
    passportStatus === 'SUSPENDED'
      ? 'attention'
      : passportStatus === 'VERIFIED_CURRENT' && workspace.vehicle
        ? 'completed'
        : 'awaiting-data';

  // 5. Mission Route
  const hasCoords =
    mission?.pickup.latitude != null &&
    mission?.pickup.longitude != null;
  const routeStatus = !mission
    ? 'unavailable'
    : ['EN_ROUTE_TO_PATIENT', 'EN_ROUTE_TO_HOSPITAL'].includes(mission.canonicalStage)
      ? 'active'
      : ['ARRIVED_AT_HOSPITAL', 'HANDOVER_IN_PROGRESS', 'MISSION_COMPLETED'].includes(mission.canonicalStage)
        ? 'completed'
        : hasCoords
          ? 'pending'
          : 'awaiting-data';

  const etaLabel =
    mission?.eta.minSeconds != null && mission.eta.maxSeconds != null
      ? `${Math.round(mission.eta.minSeconds / 60)}–${Math.round(mission.eta.maxSeconds / 60)} min`
      : 'ETA unavailable';

  // 6. Response Journey
  const latestEvent = mission?.timeline[mission.timeline.length - 1] ?? null;
  const journeyStatus = !mission
    ? 'unavailable'
    : mission.canonicalStage === 'MISSION_COMPLETED'
      ? 'completed'
      : mission.timeline.length > 0
        ? 'active'
        : 'pending';

  // 7. Hospital Coordination
  const dest = mission?.destination ?? null;
  const refStatus = dest?.referralStatus?.toUpperCase() ?? null;
  const hospitalStatus = !mission
    ? 'unavailable'
    : !dest
      ? 'awaiting-data'
      : refStatus === 'DECLINED' || refStatus === 'EXPIRED'
        ? 'attention'
        : refStatus === 'ACCEPTED' || refStatus === 'HANDOVER_ACKNOWLEDGED'
          ? 'completed'
          : 'active';

  // 8. Mission Handover
  const handover = mission?.handover ?? null;
  const handoverStatus = !mission
    ? 'unavailable'
    : handover?.handover_status === 'HANDOVER_COMPLETED' || mission.canonicalStage === 'MISSION_COMPLETED'
      ? 'completed'
      : handover || mission.canonicalStage === 'HANDOVER_IN_PROGRESS'
        ? 'active'
        : 'pending';

  return [
    {
      id: 'overview',
      title: 'Mission Overview',
      shortLabel: 'Overview',
      category: 'Mission',
      status: overviewStatus,
      statusLabel: overviewStatus === 'active' ? 'Active' : overviewStatus === 'completed' ? 'Completed' : 'Unavailable',
      primaryLine: mission ? mission.missionCode : 'No active mission',
      secondaryLine: mission ? mission.reportedSeverity ?? 'Severity unrecorded' : 'Standby',
      summary: mission
        ? mission.categoryName ?? 'Active emergency coordination record.'
        : 'Awaiting assigned care mission.',
      meta: mission ? `Updated ${formatIstTime(mission.updatedAt)}` : 'No mission linked',
      icon: ClipboardList,
      relatedIds: ['patient', 'crew', 'route'],
      actionLabel: mission ? 'View Details' : undefined,
      onAction: mission ? handlers.onOpenMission : undefined,
    },
    {
      id: 'patient',
      title: 'Patient Information',
      shortLabel: 'Patient',
      category: 'Patient',
      status: patientStatus,
      statusLabel: patientStatus === 'completed' ? 'Available' : patientStatus === 'awaiting-data' ? 'Awaiting Data' : 'Unavailable',
      primaryLine: patient ? patient.displayName?.replace(/\s*\[DEMO\]/gi, '') ?? patient.refCode : 'Not linked',
      secondaryLine: mission?.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? 'Location unrecorded',
      summary: patient
        ? 'Authorized patient profile linked to mission.'
        : 'No patient profile recorded yet.',
      meta: patient ? `Ref: ${patient.refCode}` : 'Awaiting mission link',
      icon: UserRound,
      relatedIds: ['overview', 'vitals'],
      actionLabel: mission ? 'View Details' : undefined,
      onAction: mission ? handlers.onOpenPatient : undefined,
    },
    {
      id: 'vitals',
      title: 'Vital Signs',
      shortLabel: 'Vitals',
      category: 'Monitoring',
      status: vitalsStatus,
      statusLabel:
        vitalsStatus === 'attention'
          ? 'Attention Required'
          : vitalsStatus === 'completed'
            ? 'Current'
            : vitalsStatus === 'awaiting-data'
              ? 'Awaiting Data'
              : 'Unavailable',
      provenanceLabel: hasVitals && vitals?.isSimulatedDemo ? 'SIMULATED' : null,
      primaryLine: vitalsPrimary,
      secondaryLine: vitalsFreshness ?? 'Offline',
      summary: hasVitals
        ? 'Latest mission vital readings loaded.'
        : 'Live monitor readings not recorded.',
      meta: vitals?.lastRecordedAt ? `Recorded ${formatIstTime(vitals.lastRecordedAt)}` : 'No device connected',
      icon: Activity,
      relatedIds: ['patient', 'hospital'],
      actionLabel: mission ? 'View Details' : undefined,
      onAction: mission ? handlers.onOpenVitals : undefined,
    },
    {
      id: 'crew',
      title: 'Crew & Vehicle',
      shortLabel: 'Crew',
      category: 'Unit',
      status: crewStatus,
      statusLabel: passportStatus,
      primaryLine: `${vehicleCode} · ${workspace.vehicle?.operationalStatus ?? 'UNKNOWN'}`,
      secondaryLine: `Crew: ${crewNames}`,
      summary:
        passportStatus === 'SUSPENDED'
          ? 'Unit readiness suspended pending review.'
          : 'Assigned unit and shift verification.',
      meta: workspace.vehicle?.isSimulatedLocation ? 'Coordinates simulated' : 'Live GPS off',
      icon: Ambulance,
      relatedIds: ['overview', 'route'],
      actionLabel: 'View Details',
      onAction: handlers.onOpenCrew,
    },
    {
      id: 'route',
      title: 'Mission Route',
      shortLabel: 'Route',
      category: 'Navigation',
      status: routeStatus,
      statusLabel:
        routeStatus === 'active'
          ? 'Active'
          : routeStatus === 'completed'
            ? 'Completed'
            : routeStatus === 'awaiting-data'
              ? 'Awaiting Data'
              : 'Pending',
      provenanceLabel: mission?.eta.isSimulated ? 'SIMULATED' : null,
      primaryLine: dest?.name?.replace(/\s*\[DEMO\]/gi, '') ?? mission?.pickup.locationLabel?.replace(/\s*\[DEMO\]/gi, '') ?? 'No destination',
      secondaryLine: etaLabel,
      summary: hasCoords
        ? 'Coordinates available; traffic feed off.'
        : 'Pickup coordinates not recorded yet.',
      meta: mission?.pickup.locationSource ?? 'Source unavailable',
      icon: Navigation,
      relatedIds: ['crew', 'journey', 'hospital'],
      actionLabel: mission ? 'View Details' : undefined,
      onAction: mission ? handlers.onOpenRoute : undefined,
    },
    {
      id: 'journey',
      title: 'Response Journey',
      shortLabel: 'Journey',
      category: 'Workflow',
      status: journeyStatus,
      statusLabel: journeyStatus === 'completed' ? 'Completed' : journeyStatus === 'active' ? 'In Progress' : 'Pending',
      primaryLine: mission ? `${mission.timeline.length} event(s) recorded` : '0 events',
      secondaryLine: mission ? mission.canonicalStage.replaceAll('_', ' ') : 'Standby',
      summary: latestEvent
        ? latestEvent.event_type.replaceAll('_', ' ')
        : 'Journey starts upon mission assignment.',
      meta: latestEvent?.event_occurred_at ? `Last ${formatIstTime(latestEvent.event_occurred_at)}` : 'No timestamp',
      icon: Route,
      relatedIds: ['overview', 'route', 'handover'],
      actionLabel: mission ? 'View Details' : undefined,
      onAction: mission ? handlers.onOpenMission : undefined,
    },
    {
      id: 'hospital',
      title: 'Hospital Coordination',
      shortLabel: 'Hospital',
      category: 'Referral',
      status: hospitalStatus,
      statusLabel: refStatus ? refStatus.replaceAll('_', ' ') : dest ? 'Pending' : 'Awaiting Data',
      primaryLine: dest ? dest.name.replace(/\s*\[DEMO\]/gi, '') : 'No facility assigned',
      secondaryLine: dest?.capacityConfirmationState ?? 'UNCONFIRMED',
      summary: dest
        ? 'Receiving facility referral status tracked.'
        : 'No hospital referral linked yet.',
      meta: dest?.arrivalStatus ? `Arrival: ${dest.arrivalStatus}` : 'Awaiting facility update',
      icon: Building2,
      relatedIds: ['route', 'handover'],
      actionLabel: 'View Details',
      onAction: handlers.onOpenHospital,
    },
    {
      id: 'handover',
      title: 'Mission Handover',
      shortLabel: 'Handover',
      category: 'Closure',
      status: handoverStatus,
      statusLabel: handover?.handover_status?.replaceAll('_', ' ') ?? 'Pending',
      primaryLine: handover ? handover.handover_status.replaceAll('_', ' ') : 'Not initiated',
      secondaryLine: handover?.exception_reason ?? 'No exception recorded',
      summary: handover
        ? 'Hospital handover record logged.'
        : 'Initiated after arrival at hospital.',
      meta: handover?.handed_over_at ? `Logged ${formatIstTime(handover.handed_over_at)}` : 'Awaiting arrival',
      icon: ClipboardCheck,
      relatedIds: ['journey', 'hospital'],
      actionLabel: mission ? 'View Details' : undefined,
      onAction: mission ? handlers.onOpenMission : undefined,
    },
  ];
}
