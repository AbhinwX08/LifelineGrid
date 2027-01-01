import { Router } from 'express';
import {
  adminAuthRouter,
  authRouter,
  organizationsRouter,
  usersRouter,
  workspacesRouter,
} from '../modules/auth/auth.routes.js';
import {
  allocationMonitoringRouter,
  coverageRouter,
  missionAssignmentDeclineRouter,
  missionRecommendationsRouter,
} from '../modules/allocation/allocation.routes.js';
import {
  hospitalReferralsRouter,
  missionAcceptedHospitalRouter,
  missionHospitalsRouter,
  missionReferralsRouter,
  missionReferralTimelineRouter,
  referralsRouter,
} from '../modules/referrals/referral.routes.js';
import {
  familyReferralRouter,
  publicFamilyRouter,
} from '../modules/family/family-referral.routes.js';
import { adminGovernanceRouter } from '../modules/admin/admin-governance.routes.js';
import { adminEcosystemRouter } from '../modules/admin/admin-ecosystem.routes.js';
import { cliniciansRouter } from '../modules/clinicians/clinician.routes.js';
import { aiAssistRouter } from '../modules/ai-assist/ai-assist.routes.js';
import { chatbotsRouter } from '../modules/ai-assist/chatbots.routes.js';
import { commandCentreRouter } from '../modules/command-centre/command-centre.routes.js';
import { coordinationRouter } from '../modules/coordination/clinical-coordination.routes.js';
import { eventsRouter } from '../modules/events/events.routes.js';
import { publicStatsRouter } from '../modules/external/public-stats.routes.js';
import { routingRouter } from '../modules/routing/routing.routes.js';
import { simulationRouter } from '../modules/simulation/simulation.routes.js';
import { trackingRouter } from '../modules/tracking/tracking.routes.js';
import { fleetCrewRouter } from '../modules/fleet/crew.routes.js';
import { relayFleetDiscoveryRouter } from '../modules/fleet/relay-fleet.routes.js';
import { fleetMaintenanceRouter } from '../modules/fleet/fleet-maintenance.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import {
  hospitalCapabilityAdminRouter,
  hospitalOpsRouter,
} from '../modules/hospitals/hospital-ops.routes.js';
import { hospitalDirectoryRouter } from '../modules/hospitals/hospital-directory.routes.js';
import { missionsRouter, publicIntakeRouter } from '../modules/missions/mission.routes.js';
import { offlineSyncRouter } from '../modules/missions/offline-sync.routes.js';
import {
  missionViabilityRouter,
  viabilityMonitoringRouter,
} from '../modules/missions/mission-viability.routes.js';
import { patientsRouter } from '../modules/patients/patient.routes.js';
import { vitalsRouter } from '../modules/patients/patient-vitals.routes.js';
import { trustnetRouter } from '../modules/trustnet/trustnet.routes.js';
import { lifecycleRouter } from '../modules/lifecycle/lifecycle-remediation.routes.js';
import { moduleCatalogRouter } from '../modules/index.js';

export const v1Router = Router();

v1Router.use('/health', healthRouter);
v1Router.use('/events', eventsRouter);
v1Router.use('/public-stats', publicStatsRouter);
v1Router.use('/routing', routingRouter);
v1Router.use('/tracking', trackingRouter);
v1Router.use('/simulation', simulationRouter);
v1Router.use('/modules', moduleCatalogRouter);
v1Router.use('/auth', authRouter);
v1Router.use('/organizations', organizationsRouter);
v1Router.use('/workspaces', workspacesRouter);
v1Router.use('/users', usersRouter);
v1Router.use('/patients', patientsRouter);
v1Router.use('/vitals', vitalsRouter);
v1Router.use('/admin/hospitals', hospitalCapabilityAdminRouter);
v1Router.use('/admin', adminAuthRouter);
v1Router.use('/admin', adminGovernanceRouter);
v1Router.use('/admin', adminEcosystemRouter);
v1Router.use('/clinicians', cliniciansRouter);
v1Router.use('/command-centre', commandCentreRouter);
v1Router.use('/coordination', coordinationRouter);
v1Router.use('/fleet/relay', relayFleetDiscoveryRouter);
v1Router.use('/fleet', fleetCrewRouter);
v1Router.use('/hospitals/directory', hospitalDirectoryRouter);
v1Router.use('/fleet-maintenance', fleetMaintenanceRouter);
v1Router.use('/missions/:missionId/recommendations', missionRecommendationsRouter);
v1Router.use('/missions/:missionId/assignments', missionAssignmentDeclineRouter);
v1Router.use('/allocation', allocationMonitoringRouter);
v1Router.use('/missions/:missionId/hospitals', missionHospitalsRouter);
v1Router.use('/missions/:missionId/referrals', missionReferralsRouter);
v1Router.use('/missions/:missionId/accepted-hospital', missionAcceptedHospitalRouter);
v1Router.use('/missions/:missionId/referral-timeline', missionReferralTimelineRouter);
v1Router.use('/missions/:missionId/viability', missionViabilityRouter);
v1Router.use('/viability', viabilityMonitoringRouter);
v1Router.use('/ai-assist', aiAssistRouter);
v1Router.use('/chatbots', chatbotsRouter);
v1Router.use('/offline-sync', offlineSyncRouter);
v1Router.use('/missions', missionsRouter);
v1Router.use('/public/family', publicFamilyRouter);
v1Router.use('/public', publicIntakeRouter);
v1Router.use('/family-referrals', familyReferralRouter);
v1Router.use('/trustnet', trustnetRouter);
v1Router.use('/coverage', coverageRouter);
v1Router.use('/hospitals', hospitalOpsRouter);
v1Router.use('/hospitals', hospitalReferralsRouter);
v1Router.use('/referrals', referralsRouter);
v1Router.use('/lifecycle', lifecycleRouter);
