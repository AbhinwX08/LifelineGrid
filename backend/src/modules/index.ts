import { Router } from 'express';
import { Errors } from '../common/errors/app-error.js';
import { sendSuccess } from '../common/http/api-response.js';
import { requireAuth } from '../common/middleware/authenticate.js';
import { requireRoles } from '../common/middleware/authorize.js';
import type { UserRole } from '../common/types/roles.js';

export interface ModuleDefinition {
  key: string;
  basePath: string;
  plannedPrompt: string;
  status: 'implemented' | 'planned';
  summary: string;
  allowedRoles: readonly UserRole[] | 'public';
}

export const PLATFORM_MODULES: readonly ModuleDefinition[] = [
  {
    key: 'health',
    basePath: '/health',
    plannedPrompt: 'Prompt 01',
    status: 'implemented',
    summary: 'Liveness, readiness, database engine, PostGIS, and integration status checks.',
    allowedRoles: 'public',
  },
  {
    key: 'auth',
    basePath: '/auth',
    plannedPrompt: 'Prompt 03',
    status: 'implemented',
    summary: 'Login, logout, refresh rotation, sessions, CSRF, password reset/change, and RBAC.',
    allowedRoles: 'public',
  },
  {
    key: 'missions',
    basePath: '/missions',
    plannedPrompt: 'Prompt 04',
    status: 'implemented',
    summary: 'Central Care Mission lifecycle, state machine, append-only events, exceptions, duplicate signals, and SSE stream.',
    allowedRoles: ['PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'],
  },
  {
    key: 'emergencies',
    basePath: '/emergencies',
    plannedPrompt: 'Prompt 04',
    status: 'implemented',
    summary: 'Emergency request intake, landmark/GPS location records, and assessments (mounted via /api/v1/public/intake and /api/v1/missions).',
    allowedRoles: ['PATIENT', 'DISPATCHER', 'ADMIN'],
  },
  {
    key: 'patients',
    basePath: '/patients',
    plannedPrompt: 'Prompt 04',
    status: 'implemented',
    summary: 'Minimal consent-gated patient profile, owned emergency contacts CRUD, mission overview, and truthful nearby hospitals lookup.',
    allowedRoles: ['PATIENT', 'DISPATCHER', 'ADMIN'],
  },
  {
    key: 'fleet',
    basePath: '/fleet',
    plannedPrompt: 'Prompt 04',
    status: 'implemented',
    summary: 'Crew-scoped ambulance workspace read model, team/shift readiness, TRUSTNET passport, assigned mission context, and in-app care-team messaging.',
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'],
  },
  {
    key: 'trustnet',
    basePath: '/trustnet',
    plannedPrompt: 'Prompt 05',
    status: 'implemented',
    summary: 'TRUSTNET Evidence Passports, provenance, 5 truth states, one-tap shift check-in, issues, freshness sweep, and factual Hospital Trust History.',
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'],
  },
  {
    key: 'allocation',
    basePath: '/allocation',
    plannedPrompt: 'Prompt 06',
    status: 'implemented',
    summary: 'Eligibility-first 8-gate ambulance recommendation engine, District Coverage Guard, live revalidation, and explicit coverage overrides.',
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  {
    key: 'tracking',
    basePath: '/tracking',
    plannedPrompt: 'Prompt 07',
    status: 'implemented',
    summary: 'Simulated GPS location history and live updates broadcast over multiplexed SSE.',
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'],
  },
  {
    key: 'routing',
    basePath: '/routing',
    plannedPrompt: 'Prompt 07',
    status: 'implemented',
    summary: 'OSRM road-network routing adapter with GeoJSON geometry, caching, and explicit Haversine fallback.',
    allowedRoles: ['DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN'],
  },
  {
    key: 'hospitals',
    basePath: '/hospitals',
    plannedPrompt: 'Prompt 04',
    status: 'implemented',
    summary: 'Hospital-scoped overview, departments, capabilities, append-only capacity snapshots, TRUSTNET status, and incoming referral queues.',
    allowedRoles: ['DISPATCHER', 'HOSPITAL', 'CLINICIAN', 'ADMIN'],
  },
  {
    key: 'referrals',
    basePath: '/referrals',
    plannedPrompt: 'Prompt 07',
    status: 'implemented',
    summary: 'Closed-loop hospital referral orchestration, explicit accept/decline/clarify workflows, hashed tokens, separate capacity confirmation, and arrival coordination.',
    allowedRoles: ['DISPATCHER', 'HOSPITAL', 'CLINICIAN', 'AMBULANCE_CREW', 'ADMIN'],
  },
  {
    key: 'clinicians',
    basePath: '/clinicians',
    plannedPrompt: 'Prompt 06',
    status: 'implemented',
    summary: 'Clinician profiles, credentials, referral packet review, care-team notes, clarifications, and deterministic record checks.',
    allowedRoles: ['CLINICIAN', 'HOSPITAL', 'ADMIN'],
  },
  {
    key: 'sync',
    basePath: '/offline-sync',
    plannedPrompt: 'Prompt 07',
    status: 'implemented',
    summary: 'Offline synchronization batches, idempotency checks, and conflict reconciliation (mounted at /api/v1/offline-sync).',
    allowedRoles: ['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'],
  },
  {
    key: 'notifications',
    basePath: '/notifications',
    plannedPrompt: 'Prompt 08',
    status: 'planned',
    summary: 'Durable notification records, preferences, and delivery tracking.',
    allowedRoles: ['PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'],
  },
  {
    key: 'admin',
    basePath: '/admin',
    plannedPrompt: 'Prompt 10',
    status: 'implemented',
    summary: 'Admin governance overview, organization verification lifecycle, TRUSTNET oversight, audit investigation & redacted CSV export, factual analytics, service health, and incident tracking.',
    allowedRoles: ['ADMIN'],
  },
  {
    key: 'command-centre',
    basePath: '/command-centre',
    plannedPrompt: 'Prompt 11',
    status: 'implemented',
    summary: 'Tricity Emergency Command Centre overview, live map snapshots, and time-series operational trends.',
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
  {
    key: 'coordination',
    basePath: '/coordination',
    plannedPrompt: 'Prompt 17A',
    status: 'implemented',
    summary: 'Shared mission-linked Ambulance Crew and Clinician clinical coordination messages, vitals, and handover packets.',
    allowedRoles: ['AMBULANCE_CREW', 'CLINICIAN'],
  },
  {
    key: 'analytics',
    basePath: '/analytics',
    plannedPrompt: 'Prompt 08',
    status: 'planned',
    summary: 'Response times, fleet utilization, decline patterns, and coordination reports.',
    allowedRoles: ['DISPATCHER', 'ADMIN'],
  },
];

export function createPlannedModuleRouter(mod: ModuleDefinition): Router {
  const router = Router();

  if (mod.allowedRoles !== 'public') {
    router.use(requireAuth, requireRoles(...mod.allowedRoles));
  }

  router.all('/{*splat}', (_req, _res, next) => {
    next(
      Errors.notImplemented(
        `Module "${mod.key}" is architected and scheduled for ${mod.plannedPrompt}.`
      )
    );
  });

  router.all('/', (_req, _res, next) => {
    next(
      Errors.notImplemented(
        `Module "${mod.key}" is architected and scheduled for ${mod.plannedPrompt}.`
      )
    );
  });

  return router;
}

export const moduleCatalogRouter = Router();

moduleCatalogRouter.get('/', (_req, res) => {
  sendSuccess(res, 200, {
    modules: PLATFORM_MODULES.map(({ key, basePath, plannedPrompt, status, summary }) => ({
      key,
      basePath,
      plannedPrompt,
      status,
      summary,
    })),
  });
});
