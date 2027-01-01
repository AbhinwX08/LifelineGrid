import { z } from 'zod';
import type { UserRole } from '../../common/types/roles.js';

export const DOMAIN_EVENT_TYPES = [
  'patient.vitals.updated',
  'patient.status.changed',
  'emergency.created',
  'emergency.priority.changed',
  'mission.assigned',
  'mission.status.changed',
  'mission.event.recorded',
  'mission.viability.evaluated',
  'mission.viability.changed',
  'mission.viability.at_risk',
  'mission.viability.non_viable',
  'mission.viability.recovered',
  'mission.viability.alert.acknowledged',
  'mission.route.calculated',
  'mission.route.alternative.available',
  'mission.route.changed',
  'mission.route.deviation.detected',
  'mission.route.eta.updated',
  'mission.traffic_assistance.requested',
  'mission.traffic_assistance.acknowledged',
  'mission.traffic_assistance.resolved',
  'offline.operation.reconciled',
  'offline.operation.conflicted',
  'ambulance.location.updated',
  'ambulance.status.changed',
  'crew.assignment.changed',
  'hospital.capacity.updated',
  'hospital.admission.created',
  'hospital.bed.inventory.updated',
  'hospital.bed.availability.changed',
  'hospital.bed.reservation.created',
  'hospital.bed.reservation.released',
  'hospital.bed.reservation.expired',
  'hospital.bed.reservation.consumed',
  'hospital.bed.inventory.reconciled',
  'referral.submitted',
  'referral.received',
  'referral.review.started',
  'referral.clarification.requested',
  'referral.clarification.responded',
  'referral.accepted',
  'referral.declined',
  'referral.expired',
  'referral.cancelled',
  'referral.superseded',
  'referral.care_offer.submitted',
  'referral.care_offer.revised',
  'referral.care_offer.acknowledged',
  'referral.care_offer.withdrawn',
  'referral.token.issued',
  'referral.token.rotated',
  'referral.token.revoked',
  'clinical.handover.created',
  'clinical.handover.acknowledged',
  'clinical.note.added',
  'referral.clinician.clarification.requested',
  'alert.triggered',
  'alert.updated',
  'notification.created',
  'evidence.submitted',
  'evidence.verified',
  'trustnet.shift.updated',
  'resource.availability.changed',
  'simulation.started',
  'simulation.paused',
  'simulation.resumed',
  'simulation.stepped',
  'simulation.completed',
] as const;

export type DomainEventType = (typeof DOMAIN_EVENT_TYPES)[number] | (string & {});

export const ChannelScopeSchema = z.enum(['TENANT', 'ROLE', 'ORG', 'USER', 'MISSION']);
export type ChannelScope = z.infer<typeof ChannelScopeSchema>;

export const VisibilityScopeSchema = z.enum([
  'PUBLIC_STATUS',
  'PATIENT_VISIBLE',
  'CARE_TEAM',
  'INTERNAL',
]);
export type VisibilityScope = z.infer<typeof VisibilityScopeSchema>;

export const DomainEventEnvelopeSchema = z
  .object({
    sequenceId: z.string().regex(/^\d+$/),
    eventId: z.string().min(1).max(128),
    tenantId: z.string().min(1).max(128),
    eventType: z.string().min(1).max(128),
    channelScope: ChannelScopeSchema,
    visibilityScope: VisibilityScopeSchema,
    careMissionId: z.string().min(1).max(128).nullable(),
    targetRole: z.string().min(1).max(64).nullable(),
    targetOrgId: z.string().min(1).max(128).nullable(),
    targetUserId: z.string().min(1).max(128).nullable(),
    payload: z.record(z.string(), z.unknown()),
    isSimulated: z.boolean(),
    occurredAt: z.string().min(1).max(64),
  })
  .strict();

export type DomainEventEnvelope = z.infer<typeof DomainEventEnvelopeSchema>;

export interface DomainEventRecipient {
  tenantId: string;
  userId: string;
  role: UserRole;
  organizationIds: readonly string[];
  /** Mission IDs this principal is explicitly authorized to observe (for non-admin/non-dispatcher roles). */
  authorizedMissionIds?: ReadonlySet<string>;
}

export interface EnqueueDomainEventInput {
  tenantId: string;
  eventId?: string;
  eventType: DomainEventType;
  channelScope: ChannelScope;
  visibilityScope: VisibilityScope;
  careMissionId?: string | null;
  targetRole?: UserRole | null;
  targetOrgId?: string | null;
  targetUserId?: string | null;
  payload?: Record<string, unknown>;
  isSimulated?: boolean;
  occurredAt?: string;
}

/**
 * Pure server-side authorization filter applied to every outgoing SSE frame
 * and every Last-Event-ID replay row before it ever leaves the backend.
 */
export function isEventAuthorizedForRecipient(
  event: DomainEventEnvelope,
  recipient: DomainEventRecipient
): boolean {
  // Hard tenant boundary — never cross tenants.
  if (event.tenantId !== recipient.tenantId) {
    return false;
  }

  // Patients only ever see PUBLIC_STATUS or PATIENT_VISIBLE events scoped to them
  // or to their own authorized missions.
  if (recipient.role === 'PATIENT') {
    if (event.visibilityScope !== 'PUBLIC_STATUS' && event.visibilityScope !== 'PATIENT_VISIBLE') {
      return false;
    }
    if (event.targetUserId) {
      return event.targetUserId === recipient.userId;
    }
    if (event.channelScope === 'MISSION' || event.careMissionId) {
      return Boolean(
        event.careMissionId && recipient.authorizedMissionIds?.has(event.careMissionId)
      );
    }
    return event.channelScope === 'TENANT' && event.visibilityScope === 'PUBLIC_STATUS';
  }

  // Explicit user-targeted events (e.g. personal notifications)
  if (event.targetUserId) {
    return event.targetUserId === recipient.userId;
  }

  // Admin & Dispatcher see all non-user-private tenant events (Dispatcher excludes ADMIN-only internal role targets).
  if (recipient.role === 'ADMIN') {
    return true;
  }
  if (recipient.role === 'DISPATCHER') {
    if (event.channelScope === 'ROLE' && event.targetRole && event.targetRole !== 'DISPATCHER') {
      return false;
    }
    return true;
  }

  // Role-scoped events (e.g. alert targeted at HOSPITAL or CLINICIAN)
  if (event.channelScope === 'ROLE') {
    return event.targetRole === recipient.role;
  }

  // Organization-scoped events (e.g. hospital capacity updates, org referrals)
  if (event.channelScope === 'ORG') {
    return Boolean(event.targetOrgId && recipient.organizationIds.includes(event.targetOrgId));
  }

  // Mission-scoped events for AMBULANCE_CREW / HOSPITAL / CLINICIAN
  if (event.channelScope === 'MISSION') {
    if (event.visibilityScope === 'INTERNAL') return false;
    // Strict cross-vehicle isolation: AMBULANCE_CREW must be explicitly assigned to the
    // mission (via authorizedMissionIds), never widened merely by sharing an EMS operator org.
    if (recipient.role === 'AMBULANCE_CREW') {
      return Boolean(
        event.careMissionId && recipient.authorizedMissionIds?.has(event.careMissionId)
      );
    }
    if (event.targetOrgId && recipient.organizationIds.includes(event.targetOrgId)) {
      return true;
    }
    return Boolean(
      event.careMissionId && recipient.authorizedMissionIds?.has(event.careMissionId)
    );
  }

  // TENANT-wide operational broadcasts (e.g. hospital capacity summary, simulation lifecycle)
  if (event.channelScope === 'TENANT') {
    if (event.visibilityScope === 'INTERNAL') return false;
    return true;
  }

  return false;
}
