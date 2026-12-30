import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchMyClinicalHistoryCategoryApi,
  fetchMyClinicalSummaryApi,
  fetchPatientClinicalSummaryApi,
} from '../../frontend/src/services/patient.service';
import {
  acknowledgeVitalAlertApi,
  fetchMyVitalAlertsApi,
  fetchPatientVitalAlertsApi,
  resolveVitalAlertApi,
} from '../../frontend/src/services/vitals.service';
import {
  fetchMyClinicianAffiliationsApi,
  fetchMyClinicianLeaveApi,
  fetchMyClinicianOnCallApi,
  fetchMyClinicianSchedulesApi,
  fetchMyClinicianSpecialtiesApi,
} from '../../frontend/src/services/clinician.service';
import {
  createHospitalOnCallApi,
  fetchHospitalClinicianRostersApi,
  fetchHospitalEquipmentApi,
  updateHospitalEquipmentApi,
} from '../../frontend/src/services/hospital-ops.service';
import {
  fetchAmbulanceMaintenanceApi,
  fetchMyAmbulanceMaintenanceApi,
} from '../../frontend/src/services/crew.service';

function mockFetchJson(data: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () =>
      status >= 200 && status < 300
        ? { success: true, data, meta: { requestId: 'req-1', timestamp: '', version: 'v1' } }
        : { success: false, error: { code: 'API_ERROR', message: 'Backend failed' } },
  });
}

describe('Phase 03 — Frontend API Client Contracts for Phase 02 Endpoints', () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'document', {
      value: { cookie: 'lg_csrf=test-csrf-token' },
      configurable: true,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'document', {
      value: originalDocument,
      configurable: true,
    });
  });

  it('calls patient clinical summary, paginated category history, and vital alerts endpoints', async () => {
    const fetchSpy = mockFetchJson({
      patientProfileId: 'p1',
      noKnownAllergy: false,
      activeAllergies: [],
      counts: { activeAllergies: 0, activeConditions: 0, activeMedications: 0, procedures: 0, immunizations: 0, familyHistory: 0 },
      socialHistoryAvailable: false,
      socialHistoryNote: 'none',
      disclaimer: 'demo',
    });
    globalThis.fetch = fetchSpy;

    const sum = await fetchMyClinicalSummaryApi();
    expect(sum.socialHistoryAvailable).toBe(false);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/patients/me/clinical-summary',
      expect.objectContaining({ credentials: 'include' })
    );

    await fetchMyClinicalHistoryCategoryApi('allergies', { limit: 15, offset: 30 });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/patients/me/clinical-history?category=allergies&limit=15&offset=30',
      expect.any(Object)
    );

    await fetchPatientClinicalSummaryApi('pat/123');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/patients/pat%2F123/clinical-summary',
      expect.any(Object)
    );

    await fetchMyVitalAlertsApi({ status: 'OPEN', severity: 'WARNING', limit: 10 });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/vitals/me/alerts?status=OPEN&severity=WARNING&limit=10',
      expect.any(Object)
    );
  });

  it('calls vital alert acknowledge and resolve mutations cleanly and propagates errors without fake success', async () => {
    const okSpy = mockFetchJson({ deduplicated: false, alert: { id: 'a1', alertStatus: 'ACKNOWLEDGED' } });
    globalThis.fetch = okSpy;

    await fetchPatientVitalAlertsApi('p1');
    expect(okSpy).toHaveBeenCalledWith('/api/v1/vitals/patients/p1/alerts', expect.any(Object));

    const ack = await acknowledgeVitalAlertApi('a1', 'Reviewed');
    expect(ack.alert.alertStatus).toBe('ACKNOWLEDGED');
    expect(okSpy).toHaveBeenCalledWith(
      '/api/v1/vitals/alerts/a1/acknowledge',
      expect.objectContaining({ method: 'POST' })
    );

    await resolveVitalAlertApi('a1', 'RESOLVED', 'Done');
    expect(okSpy).toHaveBeenCalledWith(
      '/api/v1/vitals/alerts/a1/resolve',
      expect.objectContaining({ method: 'POST' })
    );

    globalThis.fetch = mockFetchJson(null, 409);
    await expect(acknowledgeVitalAlertApi('a1')).rejects.toThrow('Backend failed');
  });

  it('calls clinician specialties, affiliations, schedules, on-call, and private leave endpoints', async () => {
    const spy = mockFetchJson({ ok: true });
    globalThis.fetch = spy;

    await Promise.all([
      fetchMyClinicianSpecialtiesApi(),
      fetchMyClinicianAffiliationsApi(),
      fetchMyClinicianSchedulesApi(),
      fetchMyClinicianOnCallApi(),
      fetchMyClinicianLeaveApi(),
    ]);
    const urls = spy.mock.calls.map((c) => c[0]);
    expect(urls).toContain('/api/v1/clinicians/me/specialties');
    expect(urls).toContain('/api/v1/clinicians/me/affiliations');
    expect(urls).toContain('/api/v1/clinicians/me/schedules');
    expect(urls).toContain('/api/v1/clinicians/me/on-call');
    expect(urls).toContain('/api/v1/clinicians/me/leave');
  });

  it('calls hospital equipment, roster, and on-call endpoints cleanly', async () => {
    const spy = mockFetchJson({ equipment: [] });
    globalThis.fetch = spy;

    await fetchHospitalEquipmentApi({ operationalStatus: 'AVAILABLE', limit: 25 });
    expect(spy).toHaveBeenCalledWith(
      '/api/v1/hospitals/me/equipment?operationalStatus=AVAILABLE&limit=25',
      expect.any(Object)
    );

    await updateHospitalEquipmentApi('eq-1', { operationalStatus: 'OUT_OF_SERVICE' });
    expect(spy).toHaveBeenCalledWith(
      '/api/v1/hospitals/me/equipment/eq-1',
      expect.objectContaining({ method: 'PATCH' })
    );

    await fetchHospitalClinicianRostersApi();
    expect(spy).toHaveBeenCalledWith('/api/v1/hospitals/me/clinician-rosters', expect.any(Object));

    await createHospitalOnCallApi({
      clinicianProfileId: 'c1',
      onCallStart: '2027-01-10T08:00:00Z',
      onCallEnd: '2027-01-10T16:00:00Z',
      onCallRole: 'ED Lead',
    });
    expect(spy).toHaveBeenCalledWith(
      '/api/v1/hospitals/me/on-call',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('calls crew and dispatcher ambulance maintenance endpoints', async () => {
    const spy = mockFetchJson({ records: [] });
    globalThis.fetch = spy;

    await fetchMyAmbulanceMaintenanceApi();
    expect(spy).toHaveBeenCalledWith('/api/v1/fleet/me/maintenance', expect.any(Object));

    await fetchAmbulanceMaintenanceApi('amb-1', 'IN_PROGRESS');
    expect(spy).toHaveBeenCalledWith(
      '/api/v1/fleet-maintenance/ambulances/amb-1?status=IN_PROGRESS',
      expect.any(Object)
    );
  });
});
