import { z } from 'zod';
import { MISSION_STATES } from './mission.state-machine.js';

export const INTAKE_CATEGORY_CODES = [
  'ROAD_INCIDENT',
  'MEDICAL_EMERGENCY',
  'INJURY',
  'OTHER_EMERGENCY',
  'CARDIAC_EVENT',
  'ROAD_TRAUMA',
  'STROKE_CONCERN',
  'PEDIATRIC_URGENT',
  'GENERAL_EMERGENCY',
] as const;

export const MISSION_SOURCES = [
  'PATIENT_PORTAL',
  'PUBLIC_SYNTHETIC_INTAKE',
  'CALL_CENTER',
  'DISPATCHER_ASSISTED',
  'PARTNER_API',
  'CLINICIAN_TRANSFER',
  'OFFLINE_RELAY',
  'SIMULATION',
] as const;

export const LocationInputSchema = z
  .object({
    locationLabel: z.string().trim().min(2).max(200),
    villageOrLocality: z.string().trim().max(120).optional(),
    landmarkDescription: z.string().trim().min(2, 'Provide a landmark or recognizable reference.').max(300),
    addressLine: z.string().trim().max(250).optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    coordinateAccuracyMeters: z.number().min(0).nullable().optional(),
    locationConfidence: z.enum(['HIGH', 'MEDIUM', 'LOW', 'NONE']).optional(),
    locationSource: z
      .enum(['DEVICE_GPS', 'CALLER_PIN', 'LANDMARK_ONLY', 'DISPATCHER_ENTRY', 'SIMULATION'])
      .optional(),
    isRuralArea: z.boolean().optional(),
  })
  .refine(
    (loc) =>
      (loc.latitude == null && loc.longitude == null) ||
      (loc.latitude != null && loc.longitude != null),
    'Both latitude and longitude must be provided together, or omitted.'
  );

export const CreateMissionSchema = z.object({
  categoryCode: z.enum(INTAKE_CATEGORY_CODES),
  location: LocationInputSchema,
  jurisdictionCode: z.string().trim().min(2).max(40).default('IN-DEMO-01'),
  source: z.enum(MISSION_SOURCES).default('PATIENT_PORTAL'),
  callbackReference: z.string().trim().max(40).optional(),
  operationalNotes: z.string().trim().max(500).optional(),
  eventTime: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().min(3).max(100).optional(),
});

export const TransitionMissionSchema = z.object({
  nextState: z.enum(MISSION_STATES),
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().max(500).optional(),
  closureEvidenceRef: z.string().trim().max(120).optional(),
  authorizedExceptionReason: z.string().trim().max(400).optional(),
  eventTime: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().min(3).max(100).optional(),
});

export const AppendMissionEventSchema = z.object({
  eventType: z.string().trim().min(3).max(80).regex(/^[a-z0-9_]+$/i),
  reason: z.string().trim().max(500).optional(),
  correctsEventId: z.string().uuid().optional(),
  visibilityScope: z
    .enum(['PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM', 'INTERNAL'])
    .default('INTERNAL'),
  payload: z.record(z.string(), z.unknown()).default({}),
  eventTime: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().min(3).max(100).optional(),
  isOfflineOrigin: z.boolean().default(false),
});

export const AddParticipantSchema = z.object({
  organizationId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  participantRole: z.enum([
    'CALLER',
    'PATIENT',
    'DISPATCHER',
    'AMBULANCE_OPERATOR',
    'AMBULANCE_CREW',
    'HOSPITAL',
    'CLINICIAN',
    'ADMIN_OBSERVER',
  ]),
  accessScope: z.enum([
    'PATIENT_LIMITED',
    'DISPATCH_FULL',
    'ASSIGNED_CREW',
    'REFERRAL_SCOPED',
    'CLINICAL_AUTHOR',
    'ADMIN_OVERSIGHT',
  ]),
});

export const CreateExceptionSchema = z.object({
  exceptionType: z.enum([
    'INCOMPLETE_LOCATION',
    'NO_DISPATCHER_AVAILABLE',
    'NO_ELIGIBLE_AMBULANCE',
    'AMBULANCE_DECLINED',
    'HOSPITAL_DECLINED',
    'NETWORK_INTERRUPTION',
    'CONCURRENT_CONFLICT',
    'OTHER',
  ]),
  severity: z.enum(['INFO', 'WARNING', 'HIGH', 'CRITICAL']),
  summary: z.string().trim().min(3).max(300),
  detail: z.record(z.string(), z.unknown()).default({}),
});
