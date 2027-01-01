import type { UserRole } from '../../common/types/roles.js';

export const MISSION_STATES = [
  // Preserved Prompt 02–07 states
  'RECEIVED',
  'INTAKE_REVIEW',
  'AWAITING_RESOURCE_RECOMMENDATION',
  'AWAITING_DISPATCHER_DECISION',
  'ASSIGNMENT_PENDING',
  'CREATED',
  'ASSESSING',
  'RECOMMENDATION_READY',
  'ASSIGNED',
  'CREW_ACKNOWLEDGED',
  'EN_ROUTE_TO_PICKUP',
  'ARRIVED_AT_PICKUP',
  'PATIENT_PICKED_UP',
  'PATIENT_ONBOARD',
  'EN_ROUTE_TO_FACILITY',
  'FACILITY_COORDINATION_PENDING',
  'REFERRAL_PENDING',
  'FACILITY_ACCEPTED',
  'DESTINATION_ACCEPTED',
  'TRANSPORTING',
  'ARRIVED_AT_FACILITY',
  'AT_RECEIVING_FACILITY',
  'HANDOVER_PENDING',
  'HANDED_OVER',
  'HANDOVER_COMPLETE',
  'ESCALATED',
  'ESCALATED_NO_ELIGIBLE_RESOURCE',
  'UNRESOLVED',
  'CLOSED',
  'CANCELLED',
  // Canonical Prompt 08 operational lifecycle & exception states
  'AWAITING_ALLOCATION',
  'RESOURCE_RECOMMENDED',
  'RESOURCE_ASSIGNED',
  'EN_ROUTE_TO_PATIENT',
  'ON_SCENE',
  'PATIENT_CONTACT_CONFIRMED',
  'TRANSPORT_DECISION_RECORDED',
  'EN_ROUTE_TO_HOSPITAL',
  'ARRIVED_AT_HOSPITAL',
  'HANDOVER_IN_PROGRESS',
  'HANDOVER_COMPLETED',
  'MISSION_COMPLETED',
  'NO_ELIGIBLE_RESOURCE',
  'ALLOCATION_FAILED',
  'CREW_UNAVAILABLE',
  'MISSION_CANCELLED',
  'MISSION_ESCALATED',
  'DESTINATION_CHANGE_PENDING',
] as const;

export type MissionState = (typeof MISSION_STATES)[number];

export const TERMINAL_STATES = new Set<MissionState>([
  'CLOSED',
  'CANCELLED',
  'MISSION_COMPLETED',
  'MISSION_CANCELLED',
]);

/**
 * Maps legacy Prompt 02–07 states to Prompt 08 canonical display stages
 * without breaking any existing persisted records or tests.
 */
export function toCanonicalStage(state: string): string {
  switch (state) {
    case 'RECEIVED':
    case 'CREATED':
      return 'CREATED';
    case 'INTAKE_REVIEW':
    case 'ASSESSING':
    case 'AWAITING_RESOURCE_RECOMMENDATION':
    case 'AWAITING_ALLOCATION':
      return 'AWAITING_ALLOCATION';
    case 'RECOMMENDATION_READY':
    case 'AWAITING_DISPATCHER_DECISION':
    case 'RESOURCE_RECOMMENDED':
      return 'RESOURCE_RECOMMENDED';
    case 'ASSIGNMENT_PENDING':
    case 'ASSIGNED':
    case 'RESOURCE_ASSIGNED':
      return 'RESOURCE_ASSIGNED';
    case 'CREW_ACKNOWLEDGED':
      return 'CREW_ACKNOWLEDGED';
    case 'EN_ROUTE_TO_PICKUP':
    case 'EN_ROUTE_TO_PATIENT':
      return 'EN_ROUTE_TO_PATIENT';
    case 'ARRIVED_AT_PICKUP':
    case 'ON_SCENE':
      return 'ON_SCENE';
    case 'PATIENT_PICKED_UP':
    case 'PATIENT_ONBOARD':
    case 'PATIENT_CONTACT_CONFIRMED':
      return 'PATIENT_CONTACT_CONFIRMED';
    case 'TRANSPORT_DECISION_RECORDED':
      return 'TRANSPORT_DECISION_RECORDED';
    case 'EN_ROUTE_TO_FACILITY':
    case 'TRANSPORTING':
    case 'EN_ROUTE_TO_HOSPITAL':
      return 'EN_ROUTE_TO_HOSPITAL';
    case 'ARRIVED_AT_FACILITY':
    case 'AT_RECEIVING_FACILITY':
    case 'ARRIVED_AT_HOSPITAL':
      return 'ARRIVED_AT_HOSPITAL';
    case 'HANDOVER_PENDING':
    case 'HANDOVER_IN_PROGRESS':
      return 'HANDOVER_IN_PROGRESS';
    case 'HANDED_OVER':
    case 'HANDOVER_COMPLETE':
    case 'HANDOVER_COMPLETED':
      return 'HANDOVER_COMPLETED';
    case 'CLOSED':
    case 'MISSION_COMPLETED':
      return 'MISSION_COMPLETED';
    case 'CANCELLED':
    case 'MISSION_CANCELLED':
      return 'MISSION_CANCELLED';
    case 'ESCALATED':
    case 'MISSION_ESCALATED':
      return 'MISSION_ESCALATED';
    case 'ESCALATED_NO_ELIGIBLE_RESOURCE':
    case 'NO_ELIGIBLE_RESOURCE':
      return 'NO_ELIGIBLE_RESOURCE';
    case 'DESTINATION_CHANGE_PENDING':
      return 'DESTINATION_CHANGE_PENDING';
    default:
      return state;
  }
}

export interface TransitionRule {
  nextStates: readonly MissionState[];
  allowedRoles: readonly UserRole[];
  requiresReason?: boolean;
  requiresEvidenceOnClose?: boolean;
}

const CANCEL_TARGETS: readonly MissionState[] = ['CANCELLED', 'MISSION_CANCELLED'];

/**
 * Central, explicit Care Mission lifecycle transition matrix.
 * Prevents arbitrary state jumps and enforces role boundaries server-side.
 * A mission NEVER advances automatically because an ETA elapsed.
 */
export const MISSION_TRANSITIONS: Record<MissionState, TransitionRule> = {
  RECEIVED: {
    nextStates: ['INTAKE_REVIEW', 'AWAITING_RESOURCE_RECOMMENDATION', 'AWAITING_ALLOCATION', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  CREATED: {
    nextStates: ['INTAKE_REVIEW', 'ASSESSING', 'AWAITING_RESOURCE_RECOMMENDATION', 'AWAITING_ALLOCATION', 'RESOURCE_RECOMMENDED', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  INTAKE_REVIEW: {
    nextStates: ['AWAITING_RESOURCE_RECOMMENDATION', 'AWAITING_ALLOCATION', 'AWAITING_DISPATCHER_DECISION', 'ESCALATED', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  ASSESSING: {
    nextStates: ['RECOMMENDATION_READY', 'RESOURCE_RECOMMENDED', 'AWAITING_RESOURCE_RECOMMENDATION', 'AWAITING_ALLOCATION', 'ESCALATED', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  AWAITING_RESOURCE_RECOMMENDATION: {
    nextStates: ['AWAITING_DISPATCHER_DECISION', 'RECOMMENDATION_READY', 'RESOURCE_RECOMMENDED', 'NO_ELIGIBLE_RESOURCE', 'ESCALATED', 'ESCALATED_NO_ELIGIBLE_RESOURCE', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  AWAITING_ALLOCATION: {
    nextStates: ['RESOURCE_RECOMMENDED', 'RESOURCE_ASSIGNED', 'NO_ELIGIBLE_RESOURCE', 'ALLOCATION_FAILED', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  RECOMMENDATION_READY: {
    nextStates: ['AWAITING_DISPATCHER_DECISION', 'ASSIGNMENT_PENDING', 'ASSIGNED', 'RESOURCE_ASSIGNED', 'NO_ELIGIBLE_RESOURCE', 'ESCALATED', 'ESCALATED_NO_ELIGIBLE_RESOURCE', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  RESOURCE_RECOMMENDED: {
    nextStates: ['RESOURCE_ASSIGNED', 'ASSIGNMENT_PENDING', 'ASSIGNED', 'NO_ELIGIBLE_RESOURCE', 'ALLOCATION_FAILED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  AWAITING_DISPATCHER_DECISION: {
    nextStates: ['ASSIGNMENT_PENDING', 'ASSIGNED', 'RESOURCE_ASSIGNED', 'NO_ELIGIBLE_RESOURCE', 'ESCALATED', 'ESCALATED_NO_ELIGIBLE_RESOURCE', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  ASSIGNMENT_PENDING: {
    nextStates: ['CREW_ACKNOWLEDGED', 'CREW_UNAVAILABLE', 'AWAITING_DISPATCHER_DECISION', 'AWAITING_ALLOCATION', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'],
  },
  ASSIGNED: {
    nextStates: ['CREW_ACKNOWLEDGED', 'CREW_UNAVAILABLE', 'AWAITING_DISPATCHER_DECISION', 'AWAITING_ALLOCATION', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'],
  },
  RESOURCE_ASSIGNED: {
    nextStates: ['CREW_ACKNOWLEDGED', 'CREW_UNAVAILABLE', 'AWAITING_ALLOCATION', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'],
  },
  CREW_ACKNOWLEDGED: {
    nextStates: ['EN_ROUTE_TO_PICKUP', 'EN_ROUTE_TO_PATIENT', 'CREW_UNAVAILABLE', 'AWAITING_DISPATCHER_DECISION', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  EN_ROUTE_TO_PICKUP: {
    nextStates: ['ARRIVED_AT_PICKUP', 'ON_SCENE', 'PATIENT_PICKED_UP', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  EN_ROUTE_TO_PATIENT: {
    nextStates: ['ON_SCENE', 'ARRIVED_AT_PICKUP', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  ARRIVED_AT_PICKUP: {
    nextStates: ['PATIENT_ONBOARD', 'PATIENT_PICKED_UP', 'PATIENT_CONTACT_CONFIRMED', 'ESCALATED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  ON_SCENE: {
    nextStates: ['PATIENT_CONTACT_CONFIRMED', 'PATIENT_ONBOARD', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  PATIENT_CONTACT_CONFIRMED: {
    nextStates: ['TRANSPORT_DECISION_RECORDED', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'EN_ROUTE_TO_HOSPITAL', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'CLINICIAN', 'ADMIN'],
  },
  TRANSPORT_DECISION_RECORDED: {
    nextStates: ['EN_ROUTE_TO_HOSPITAL', 'EN_ROUTE_TO_FACILITY', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  PATIENT_ONBOARD: {
    nextStates: ['TRANSPORT_DECISION_RECORDED', 'FACILITY_COORDINATION_PENDING', 'FACILITY_ACCEPTED', 'EN_ROUTE_TO_FACILITY', 'EN_ROUTE_TO_HOSPITAL', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'CLINICIAN', 'HOSPITAL', 'ADMIN'],
  },
  PATIENT_PICKED_UP: {
    nextStates: ['TRANSPORT_DECISION_RECORDED', 'FACILITY_COORDINATION_PENDING', 'REFERRAL_PENDING', 'FACILITY_ACCEPTED', 'EN_ROUTE_TO_FACILITY', 'EN_ROUTE_TO_HOSPITAL', 'TRANSPORTING', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'CLINICIAN', 'HOSPITAL', 'ADMIN'],
  },
  FACILITY_COORDINATION_PENDING: {
    nextStates: ['FACILITY_ACCEPTED', 'EN_ROUTE_TO_FACILITY', 'EN_ROUTE_TO_HOSPITAL', 'TRANSPORT_DECISION_RECORDED', 'DESTINATION_CHANGE_PENDING', 'ESCALATED', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['HOSPITAL', 'CLINICIAN', 'DISPATCHER', 'ADMIN'],
  },
  REFERRAL_PENDING: {
    nextStates: ['DESTINATION_ACCEPTED', 'FACILITY_ACCEPTED', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'ESCALATED', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['HOSPITAL', 'CLINICIAN', 'DISPATCHER', 'ADMIN'],
  },
  DESTINATION_CHANGE_PENDING: {
    nextStates: ['FACILITY_ACCEPTED', 'EN_ROUTE_TO_HOSPITAL', 'FACILITY_COORDINATION_PENDING', 'ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'MISSION_ESCALATED', 'ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'HOSPITAL', 'ADMIN'],
  },
  FACILITY_ACCEPTED: {
    nextStates: ['TRANSPORT_DECISION_RECORDED', 'EN_ROUTE_TO_FACILITY', 'EN_ROUTE_TO_HOSPITAL', 'TRANSPORTING', 'ARRIVED_AT_FACILITY', 'ARRIVED_AT_HOSPITAL', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'],
  },
  DESTINATION_ACCEPTED: {
    nextStates: ['EN_ROUTE_TO_FACILITY', 'EN_ROUTE_TO_HOSPITAL', 'TRANSPORTING', 'ARRIVED_AT_FACILITY', 'ARRIVED_AT_HOSPITAL', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'],
  },
  EN_ROUTE_TO_FACILITY: {
    nextStates: ['ARRIVED_AT_FACILITY', 'ARRIVED_AT_HOSPITAL', 'AT_RECEIVING_FACILITY', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'],
  },
  EN_ROUTE_TO_HOSPITAL: {
    nextStates: ['ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'DESTINATION_CHANGE_PENDING', 'MISSION_ESCALATED', 'ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'],
  },
  TRANSPORTING: {
    nextStates: ['ARRIVED_AT_FACILITY', 'ARRIVED_AT_HOSPITAL', 'AT_RECEIVING_FACILITY', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'],
  },
  ARRIVED_AT_FACILITY: {
    nextStates: ['HANDOVER_PENDING', 'HANDOVER_IN_PROGRESS', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'HOSPITAL', 'DISPATCHER', 'ADMIN'],
  },
  ARRIVED_AT_HOSPITAL: {
    nextStates: ['HANDOVER_IN_PROGRESS', 'HANDOVER_PENDING', 'MISSION_ESCALATED', 'ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'HOSPITAL', 'DISPATCHER', 'ADMIN'],
  },
  AT_RECEIVING_FACILITY: {
    nextStates: ['HANDOVER_PENDING', 'HANDOVER_IN_PROGRESS', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['AMBULANCE_CREW', 'HOSPITAL', 'DISPATCHER', 'ADMIN'],
  },
  HANDOVER_PENDING: {
    nextStates: ['HANDOVER_IN_PROGRESS', 'HANDED_OVER', 'HANDOVER_COMPLETE', 'HANDOVER_COMPLETED', 'ESCALATED', 'MISSION_ESCALATED'],
    allowedRoles: ['HOSPITAL', 'AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  HANDOVER_IN_PROGRESS: {
    nextStates: ['HANDOVER_COMPLETED', 'MISSION_ESCALATED', 'ESCALATED'],
    allowedRoles: ['HOSPITAL', 'ADMIN'], // Explicit hospital acknowledgement required!
  },
  HANDED_OVER: {
    nextStates: ['CLOSED', 'MISSION_COMPLETED'],
    allowedRoles: ['DISPATCHER', 'HOSPITAL', 'ADMIN'],
    requiresEvidenceOnClose: true,
  },
  HANDOVER_COMPLETE: {
    nextStates: ['CLOSED', 'MISSION_COMPLETED'],
    allowedRoles: ['DISPATCHER', 'HOSPITAL', 'ADMIN'],
    requiresEvidenceOnClose: true,
  },
  HANDOVER_COMPLETED: {
    nextStates: ['MISSION_COMPLETED', 'CLOSED'],
    allowedRoles: ['DISPATCHER', 'HOSPITAL', 'ADMIN'],
    requiresEvidenceOnClose: true,
  },
  ESCALATED: {
    nextStates: ['INTAKE_REVIEW', 'AWAITING_RESOURCE_RECOMMENDATION', 'AWAITING_ALLOCATION', 'AWAITING_DISPATCHER_DECISION', 'FACILITY_COORDINATION_PENDING', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  MISSION_ESCALATED: {
    nextStates: ['AWAITING_ALLOCATION', 'RESOURCE_ASSIGNED', 'EN_ROUTE_TO_PATIENT', 'ON_SCENE', 'EN_ROUTE_TO_HOSPITAL', 'FACILITY_COORDINATION_PENDING', 'DESTINATION_CHANGE_PENDING', 'HANDOVER_IN_PROGRESS', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  ESCALATED_NO_ELIGIBLE_RESOURCE: {
    nextStates: ['INTAKE_REVIEW', 'AWAITING_RESOURCE_RECOMMENDATION', 'AWAITING_ALLOCATION', 'AWAITING_DISPATCHER_DECISION', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  NO_ELIGIBLE_RESOURCE: {
    nextStates: ['AWAITING_ALLOCATION', 'RESOURCE_RECOMMENDED', 'MISSION_ESCALATED', 'UNRESOLVED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  ALLOCATION_FAILED: {
    nextStates: ['AWAITING_ALLOCATION', 'NO_ELIGIBLE_RESOURCE', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  CREW_UNAVAILABLE: {
    nextStates: ['AWAITING_ALLOCATION', 'RESOURCE_RECOMMENDED', 'MISSION_ESCALATED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  UNRESOLVED: {
    nextStates: ['INTAKE_REVIEW', 'ESCALATED', 'MISSION_ESCALATED', 'CLOSED', 'MISSION_COMPLETED', ...CANCEL_TARGETS],
    allowedRoles: ['DISPATCHER', 'ADMIN'],
    requiresReason: true,
  },
  CLOSED: {
    nextStates: [],
    allowedRoles: [],
  },
  MISSION_COMPLETED: {
    nextStates: [],
    allowedRoles: [],
  },
  CANCELLED: {
    nextStates: [],
    allowedRoles: [],
  },
  MISSION_CANCELLED: {
    nextStates: [],
    allowedRoles: [],
  },
};

export function validateMissionTransition(params: {
  currentState: MissionState;
  nextState: MissionState;
  actorRole: UserRole;
  reason?: string;
  closureEvidenceRef?: string;
  authorizedExceptionReason?: string;
}):
  | { ok: true }
  | {
      ok: false;
      code:
        | 'TERMINAL_STATE'
        | 'INVALID_TRANSITION'
        | 'FORBIDDEN_TRANSITION'
        | 'MISSING_REASON'
        | 'MISSING_CLOSURE_EVIDENCE';
      message: string;
    } {
  if (TERMINAL_STATES.has(params.currentState)) {
    return {
      ok: false,
      code: 'TERMINAL_STATE',
      message: `Care Mission is ${params.currentState} and cannot be modified without an authorized reopen procedure.`,
    };
  }

  const rule = MISSION_TRANSITIONS[params.currentState];
  if (!rule.nextStates.includes(params.nextState)) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      message: `Invalid Care Mission state transition from ${params.currentState} to ${params.nextState}.`,
    };
  }

  if (!rule.allowedRoles.includes(params.actorRole)) {
    return {
      ok: false,
      code: 'FORBIDDEN_TRANSITION',
      message: `Role ${params.actorRole} is not permitted to transition mission from ${params.currentState} to ${params.nextState}.`,
    };
  }

  // Operational mission cancellation requires DISPATCHER or ADMIN authority even
  // from active states where crew or clinicians may advance normal care steps.
  if (
    (params.nextState === 'CANCELLED' || params.nextState === 'MISSION_CANCELLED') &&
    params.actorRole !== 'DISPATCHER' &&
    params.actorRole !== 'ADMIN'
  ) {
    return {
      ok: false,
      code: 'FORBIDDEN_TRANSITION',
      message: `Role ${params.actorRole} cannot cancel a Care Mission; dispatcher or administrator authorization is required.`,
    };
  }

  const requiresReason =
    params.nextState === 'ESCALATED' ||
    params.nextState === 'MISSION_ESCALATED' ||
    params.nextState === 'CANCELLED' ||
    params.nextState === 'MISSION_CANCELLED' ||
    rule.requiresReason;

  if (requiresReason && (!params.reason || params.reason.trim().length < 3)) {
    return {
      ok: false,
      code: 'MISSING_REASON',
      message: `A descriptive reason is required when transitioning from ${params.currentState} to ${params.nextState}.`,
    };
  }

  if (
    (params.nextState === 'CLOSED' || params.nextState === 'MISSION_COMPLETED') &&
    !params.closureEvidenceRef?.trim() &&
    !params.authorizedExceptionReason?.trim()
  ) {
    return {
      ok: false,
      code: 'MISSING_CLOSURE_EVIDENCE',
      message: 'Completing/closing a Care Mission requires closureEvidenceRef or authorizedExceptionReason.',
    };
  }

  return { ok: true };
}
