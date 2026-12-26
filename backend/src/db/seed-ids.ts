import crypto from 'node:crypto';

/**
 * Deterministic ID generator (UUID v4-shaped from SHA-256 namespace+key)
 * so repeated seed runs produce identical, conflict-free primary keys.
 */
export function deterministicUuid(key: string): string {
  const hex = crypto.createHash('sha256').update(`lifeline-grid-seed:${key}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export function hashReferralSecret(rawSecret: string): string {
  return crypto.createHash('sha256').update(rawSecret, 'utf8').digest('hex');
}

export function addMinutes(baseIso: string, minutes: number): string {
  return new Date(new Date(baseIso).getTime() + minutes * 60_000).toISOString();
}

/**
 * Configurable demonstration reference clock:
 * - Set SIMULATION_CLOCK_ISO for an explicit deterministic timestamp.
 * - Set DEMO_CLOCK_MODE=fixed for the canonical historical snapshot (2026-12-24T10:00:00.000Z).
 * - Set DEMO_CLOCK_MODE=now (default outside NODE_ENV=test) to seed synthetic evidence
 *   relative to current UTC time, keeping 2h TRUSTNET policies fresh without weakening real expiry rules.
 */
export const HISTORICAL_SIM_CLOCK_ISO = '2026-12-24T10:00:00.000Z';

function resolveSimClock(): string {
  const explicitIso = process.env['SIMULATION_CLOCK_ISO']?.trim();
  if (explicitIso) {
    return explicitIso;
  }
  const mode = process.env['DEMO_CLOCK_MODE']?.trim().toLowerCase();
  if (mode === 'fixed' || mode === 'historical') {
    return HISTORICAL_SIM_CLOCK_ISO;
  }
  if (mode === 'now') {
    return new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
  }
  // Keep automated Vitest runs deterministic unless overridden; default local demos to current UTC time.
  if (process.env['NODE_ENV'] === 'test' || process.env['VITEST'] === 'true') {
    return HISTORICAL_SIM_CLOCK_ISO;
  }
  return new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
}

export const SIM_CLOCK = resolveSimClock();

export const SEED_IDS = {
  // Tenant
  tenantDemo: deterministicUuid('tenant:demo-metro'),

  // Organizations
  orgAdmin: deterministicUuid('org:platform-admin'),
  orgDispatch: deterministicUuid('org:metro-coord'),
  orgOpMetro: deterministicUuid('org:op-metro-ems'),
  orgOpHorizon: deterministicUuid('org:op-horizon-fleet'),
  orgHospCity: deterministicUuid('org:hosp-city-central'),
  orgHospNorthgate: deterministicUuid('org:hosp-northgate'),
  orgHospRiverview: deterministicUuid('org:hosp-riverview'),
  orgHospEastvale: deterministicUuid('org:hosp-eastvale'),
  orgHospGreenfield: deterministicUuid('org:hosp-greenfield'),
  orgHospOakridge: deterministicUuid('org:hosp-oakridge'),

  // Users (local demonstration accounts only)
  userAdmin: deterministicUuid('user:admin'),
  userDispatcher: deterministicUuid('user:dispatcher'),
  userPatient1: deterministicUuid('user:patient-1'),
  userPatient2: deterministicUuid('user:patient-2'),
  userCrewA1: deterministicUuid('user:crew-a1'),
  userCrewB2: deterministicUuid('user:crew-b2'),
  userCrewC3: deterministicUuid('user:crew-c3'),
  userCrewC4: deterministicUuid('user:crew-c4'),
  userHospNorthgate: deterministicUuid('user:hosp-northgate'),
  userHospRiverview: deterministicUuid('user:hosp-riverview'),
  userClinician1: deterministicUuid('user:clinician-1'),
  userOpHorizonMgr: deterministicUuid('user:op-horizon-mgr'),

  // Patient Profiles
  patient1: deterministicUuid('patient:1'),
  patient2: deterministicUuid('patient:2'),

  // Service Zones
  zoneUrban: deterministicUuid('zone:urban-central'),
  zoneSemiUrban: deterministicUuid('zone:semi-urban-east'),
  zoneRural: deterministicUuid('zone:rural-north'),

  // Operators
  opMetro: deterministicUuid('operator:metro-ems'),
  opHorizon: deterministicUuid('operator:horizon-fleet'),

  // Ambulances (9 vehicles across 5 categories / 3 zones)
  ambA1: deterministicUuid('amb:A1-closest-oos'),
  ambB2: deterministicUuid('amb:B2-stale-crew'),
  ambC3: deterministicUuid('amb:C3-eligible-win'),
  ambC4: deterministicUuid('amb:C4-scenario2'),
  ambH1: deterministicUuid('amb:H1-horizon-rural'),
  ambH2: deterministicUuid('amb:H2-horizon-als'),
  ambH3: deterministicUuid('amb:H3-horizon-bls'),
  ambM4: deterministicUuid('amb:M4-neonatal'),
  ambM5: deterministicUuid('amb:M5-first-responder'),

  // Hospitals (6 facilities)
  hospCity: deterministicUuid('hospital:city-central'),
  hospNorthgate: deterministicUuid('hospital:northgate'),
  hospRiverview: deterministicUuid('hospital:riverview'),
  hospEastvale: deterministicUuid('hospital:eastvale'),
  hospGreenfield: deterministicUuid('hospital:greenfield'),
  hospOakridge: deterministicUuid('hospital:oakridge'),

  // Clinician
  clinician1: deterministicUuid('clinician:1'),

  // Care Missions (4 complete scenarios)
  mission1: deterministicUuid('mission:MSN-DEMO-001'),
  mission2: deterministicUuid('mission:MSN-DEMO-002'),
  mission3: deterministicUuid('mission:MSN-DEMO-003'),
  mission4: deterministicUuid('mission:MSN-DEMO-004'),
} as const;
