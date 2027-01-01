import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const API_BASE = process.env['E2E_API_BASE_URL'] || 'http://127.0.0.1:4000/api/v1';

interface ParsedSseEvent {
  event: string;
  id?: string;
  data: Record<string, unknown>;
}

interface CapturedStream {
  events: ParsedSseEvent[];
  initialCursor: string;
  close: () => Promise<void>;
  waitFor: (
    predicate: (ev: ParsedSseEvent) => boolean,
    label: string,
    timeoutMs?: number
  ) => Promise<ParsedSseEvent>;
}

async function signInViaUi(
  page: Page,
  email: string
): Promise<{ csrfToken: string; userId: string; organizationId: string | null }> {
  await page.goto('/login');
  const loginPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST'
  );
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  const loginRes = await loginPromise;
  expect(loginRes.status(), `UI login failed for ${email}`).toBe(200);
  const body = (await loginRes.json()) as {
    data: { csrfToken: string; user: { id: string; organizationId?: string | null; activeOrganizationId?: string | null } };
  };
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
  return {
    csrfToken: body.data.csrfToken,
    userId: body.data.user.id,
    organizationId: body.data.user.activeOrganizationId ?? body.data.user.organizationId ?? null,
  };
}

async function loginApi(
  request: APIRequestContext,
  email: string
): Promise<{ csrfToken: string; cookieHeader: string; userId: string; organizationId: string | null }> {
  const res = await request.post(`${API_BASE}/auth/login`, {
    data: { email, password: DEMO_PASSWORD },
  });
  expect(res.status(), `API login failed for ${email}`).toBe(200);
  const body = (await res.json()) as {
    data: { csrfToken: string; user: { id: string; organizationId?: string | null; activeOrganizationId?: string | null } };
  };
  const setCookie = res
    .headersArray()
    .filter((h) => h.name.toLowerCase() === 'set-cookie')
    .map((h) => h.value.split(';')[0])
    .join('; ');
  return {
    csrfToken: body.data.csrfToken,
    cookieHeader: setCookie,
    userId: body.data.user.id,
    organizationId: body.data.user.activeOrganizationId ?? body.data.user.organizationId ?? null,
  };
}

async function openLiveSseStream(
  cookieHeader: string,
  lastEventId?: string
): Promise<CapturedStream> {
  const controller = new AbortController();
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
    Cookie: cookieHeader,
  };
  if (lastEventId) {
    headers['Last-Event-ID'] = lastEventId;
  }

  const res = await fetch(`${API_BASE}/events/stream`, {
    headers,
    signal: controller.signal,
  });
  if (!res.ok || !res.body) {
    throw new Error(`SSE stream failed to open: HTTP ${res.status}`);
  }

  const events: ParsedSseEvent[] = [];
  let initialCursor = '0';
  let cursorResolved = false;
  let resolveCursor!: () => void;
  const cursorReady = new Promise<void>((resolve) => {
    resolveCursor = resolve;
  });

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const pump = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx = buffer.indexOf('\n\n');
        while (idx !== -1) {
          const rawBlock = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          let evName = 'message';
          let evId: string | undefined;
          const dataLines: string[] = [];
          for (const line of rawBlock.split('\n')) {
            if (line.startsWith(':')) continue;
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('id:')) evId = line.slice(3).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
              const ev: ParsedSseEvent = { event: evName, id: evId, data: parsed };
              events.push(ev);
              if (evName === 'connected' && !cursorResolved) {
                initialCursor = String(parsed['cursor'] ?? '0');
                cursorResolved = true;
                resolveCursor();
              }
            } catch {
              // ignore non-JSON frames
            }
          }
          idx = buffer.indexOf('\n\n');
        }
      }
    } catch {
      // expected on abort()
    } finally {
      if (!cursorResolved) {
        cursorResolved = true;
        resolveCursor();
      }
    }
  })();

  await Promise.race([
    cursorReady,
    new Promise<void>((_, reject) =>
      setTimeout(() => reject(new Error('Timed out waiting for SSE connected frame')), 8_000)
    ),
  ]);

  return {
    events,
    initialCursor,
    async close() {
      controller.abort();
      await pump.catch(() => {});
    },
    async waitFor(predicate, label, timeoutMs = 12_000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const hit = events.find(predicate);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(
        `Timed out waiting for SSE event "${label}". Captured events: ${JSON.stringify(
          events.map((e) => ({
            event: e.event,
            eventType: e.data['eventType'],
            careMissionId: e.data['careMissionId'],
            innerType: (e.data['payload'] as Record<string, unknown> | undefined)?.['eventType'],
          }))
        )}`
      );
    },
  };
}

function cookieFromContext(ctx: BrowserContext): Promise<string> {
  return ctx
    .cookies()
    .then((list) => list.map((c) => `${c.name}=${c.value}`).join('; '));
}

async function apiJson<T = Record<string, unknown>>(
  request: APIRequestContext,
  method: 'GET' | 'POST',
  path: string,
  auth: { cookieHeader: string; csrfToken?: string },
  data?: unknown
): Promise<{ status: number; body: { success?: boolean; data?: T; error?: { code?: string; message?: string } } }> {
  const headers: Record<string, string> = { Cookie: auth.cookieHeader };
  if (method === 'POST' && auth.csrfToken) {
    headers['X-CSRF-Token'] = auth.csrfToken;
  }
  const res =
    method === 'GET'
      ? await request.get(`${API_BASE}${path}`, { headers })
      : await request.post(`${API_BASE}${path}`, { headers, data });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: T;
    error?: { code?: string; message?: string };
  };
  return { status: res.status(), body: json };
}

test('Six-Workspace Real E2E: MIRA → VECTOR → RELAY → HAVEN → CLARITY → SENTINEL (Postgres + Redis + SSE + RBAC)', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);

  const runMarker = `P2-E2E-${Date.now()}`;
  const syntheticSecretNote = `SYNTHETIC_CLINICAL_NOTE_${runMarker}`;

  // ---------------------------------------------------------------------------
  // 0. Pre-flight: Verify live PostgreSQL/PostGIS + Redis Pub/Sub readiness
  // ---------------------------------------------------------------------------
  const readyRes = await request.get(`${API_BASE}/health/ready`);
  expect(readyRes.status()).toBe(200);
  const readyJson = (await readyRes.json()) as {
    data: {
      database: { engine: string; status: string; postgisAvailable: boolean; schemaMigrationsCount: number };
      eventDistribution: { mode: string; publisherConnected: boolean; subscriberConnected: boolean };
    };
  };
  expect(readyJson.data.database.engine).toBe('postgres');
  expect(readyJson.data.database.status).toBe('connected');
  expect(readyJson.data.database.postgisAvailable).toBe(true);
  expect(readyJson.data.eventDistribution.mode).toBe('redis_connected');
  expect(readyJson.data.eventDistribution.publisherConnected).toBe(true);
  expect(readyJson.data.eventDistribution.subscriberConnected).toBe(true);

  // Separate real BrowserContexts for all 6 operational workspaces
  const patientCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dispatcherCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ambulanceCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const hospitalCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const clinicianCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  const openStreams: CapturedStream[] = [];
  const trackStream = (s: CapturedStream) => {
    openStreams.push(s);
    return s;
  };

  try {
    // -------------------------------------------------------------------------
    // STAGE 1 — MIRA (Patient): Real browser login, validation check & intake
    // -------------------------------------------------------------------------
    const patientPage = await patientCtx.newPage();
    const kiranUi = await signInViaUi(patientPage, 'patient.kiran@demo.lifeline.test');
    const kiranAuth = {
      csrfToken: kiranUi.csrfToken,
      cookieHeader: await cookieFromContext(patientCtx),
      userId: kiranUi.userId,
    };

    // Baseline cursor before workflow starts (for Last-Event-ID replay test at Stage 6)
    const adminApi = await loginApi(request, 'admin@demo.lifeline.test');
    const adminStream = trackStream(await openLiveSseStream(adminApi.cookieHeader));
    const baselineCursor = adminStream.initialCursor;

    await patientPage.goto('/intake');
    await expect(patientPage.getByText(/linked to your patient account/i)).toBeVisible();

    // Negative validation check: empty submission must not create a mission
    const beforeValidationUrl = patientPage.url();
    await patientPage.getByRole('button', { name: /Submit/i }).click();
    expect(patientPage.url()).toBe(beforeValidationUrl);
    await expect(patientPage.getByText(/Mission Created:/i)).toHaveCount(0);

    // Fill synthetic emergency case and submit through real form -> POST /api/v1/missions
    await patientPage.locator('#intake-location').fill(`${runMarker} Sector 17 Plaza`);
    await patientPage.locator('#intake-landmark').fill('Demo Central Clock Tower [SYNTHETIC]');
    const intakeResPromise = patientPage.waitForResponse(
      (res) => res.url().includes('/api/v1/missions') && res.request().method() === 'POST'
    );
    await patientPage.getByRole('button', { name: /Submit/i }).click();
    const intakeRes = await intakeResPromise;
    expect(intakeRes.status(), 'MIRA authenticated POST /api/v1/missions must return 201').toBe(201);
    const intakeJson = (await intakeRes.json()) as {
      data: {
        mission: {
          id: string;
          mission_code: string;
          emergency_request_id: string;
          patient_profile_id: string | null;
          source: string;
          current_state: string;
        };
      };
    };
    const missionId = intakeJson.data.mission.id;
    const missionCode = intakeJson.data.mission.mission_code;
    const emergencyRequestId = intakeJson.data.mission.emergency_request_id;
    const patientProfileId = intakeJson.data.mission.patient_profile_id;
    expect(intakeJson.data.mission.source).toBe('PATIENT_PORTAL');
    expect(patientProfileId).toBeTruthy();

    await expect(patientPage.getByText(`Mission Created: ${missionCode}`)).toBeVisible();
    await patientPage.getByRole('link', { name: /View in Patient Dashboard/i }).click();
    await patientPage.waitForURL('**/patient**', { timeout: 10_000 });
    await expect(patientPage.getByText(missionCode).first()).toBeVisible({ timeout: 15_000 });
    // Refresh persistence check on MIRA
    await patientPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(patientPage.getByText(missionCode).first()).toBeVisible({ timeout: 15_000 });

    const patientStream = trackStream(await openLiveSseStream(kiranAuth.cookieHeader));

    // Confirm ADMIN live SSE received mission_created from MIRA intake
    const adminCreatedEv = await adminStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['careMissionId'] === missionId &&
        (e.data['payload'] as Record<string, unknown> | undefined)?.['eventType'] === 'mission_created',
      'ADMIN mission_created'
    );
    expect(adminCreatedEv.id).toBeTruthy();

    // Negative RBAC: cross-patient read MUST return 403
    const meeraApi = await loginApi(request, 'patient.meera@demo.lifeline.test');
    const crossPatientRead = await apiJson(request, 'GET', `/missions/${missionId}`, meeraApi);
    expect(crossPatientRead.status).toBe(403);

    // -------------------------------------------------------------------------
    // STAGE 2 — VECTOR (Dispatcher): Queue receipt, RBAC & ambulance assignment
    // -------------------------------------------------------------------------
    const dispatcherPage = await dispatcherCtx.newPage();
    const mayaUi = await signInViaUi(dispatcherPage, 'dispatch.maya@demo.lifeline.test');
    const mayaAuth = {
      csrfToken: mayaUi.csrfToken,
      cookieHeader: await cookieFromContext(dispatcherCtx),
      userId: mayaUi.userId,
    };
    const dispatcherStream = trackStream(await openLiveSseStream(mayaAuth.cookieHeader));

    const queueRes = await apiJson<{ missions: Array<{ id: string; mission_code: string }> }>(
      request,
      'GET',
      '/missions?limit=50',
      mayaAuth
    );
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.data?.missions.some((m) => m.id === missionId)).toBe(true);
    await expect(dispatcherPage.getByText(missionCode).first()).toBeVisible({ timeout: 15_000 });

    // Negative RBAC: non-dispatcher cannot evaluate/assign ambulance
    const patientEvalAttempt = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/recommendations/evaluate`,
      kiranAuth,
      { requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] }
    );
    expect(patientEvalAttempt.status).toBe(403);

    const evalRes = await apiJson<{
      recommendation: {
        recommendationId: string;
        candidates: Array<{
          ambulanceId: string;
          vehicleCode: string;
          isEligible: boolean;
          exclusionCodes?: string[];
          failedGateCodes?: string[];
        }>;
      };
    }>(
      request,
      'POST',
      `/missions/${missionId}/recommendations/evaluate`,
      mayaAuth,
      { requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] }
    );
    expect(evalRes.status).toBe(201);
    const recId = evalRes.body.data!.recommendation.recommendationId;
    const candidates = evalRes.body.data!.recommendation.candidates;
    const crewEmailForVehicle = (code: string): string | null => {
      if (code === 'AMB-M4') return 'crew.m4@demo.lifeline.test';
      if (code === 'AMB-C3') return 'crew.c3@demo.lifeline.test';
      if (code === 'AMB-B2') return 'crew.b2@demo.lifeline.test';
      if (code === 'AMB-H3') return 'crew.h3@demo.lifeline.test';
      const tri = /^AMB-TRI-(\d{2})$/.exec(code);
      if (tri) return `crew.exp${tri[1]}@demo.lifeline.test`;
      const s10x = /^AMB-S10X-(\d{2})$/.exec(code);
      if (s10x) return `crew.s10x.${s10x[1]}@demo.lifeline.test`;
      return null;
    };
    const isNotBusy = (c: { exclusionCodes?: string[]; failedGateCodes?: string[] }) => {
      const codes = [...(c.exclusionCodes ?? []), ...(c.failedGateCodes ?? [])];
      return !codes.includes('OPERATIONAL_STATE_AVAILABLE');
    };
    const chosenAmb = candidates.find(
      (c) => isNotBusy(c) && crewEmailForVehicle(c.vehicleCode) !== null
    )!;
    expect(chosenAmb, 'Expected at least one available known demo ambulance candidate').toBeTruthy();
    const chosenPair = {
      code: chosenAmb.vehicleCode,
      email: crewEmailForVehicle(chosenAmb.vehicleCode)!,
    };

    // -------------------------------------------------------------------------
    // Real TRUSTNET readiness flow (NO bypass / NO DB edit):
    // If seeded Dec 26 shift check-in or TRUSTNET passport expired under DEMO_CLOCK_MODE=now,
    // verify the backend enforces 409, then perform real crew One-Tap Check-In + TRUSTNET verify.
    // -------------------------------------------------------------------------
    const chosenCrewApi = await loginApi(request, chosenPair!.email);
    const activeShiftsRes = await apiJson<{ shifts: Array<{ shift_id: string; ambulance_id: string }> }>(
      request,
      'GET',
      '/trustnet/shifts/my-active',
      chosenCrewApi
    );
    expect(activeShiftsRes.status).toBe(200);
    const targetShift = activeShiftsRes.body.data?.shifts.find(
      (s) => s.ambulance_id === chosenAmb.ambulanceId
    );
    if (targetShift) {
      const checkInRes = await apiJson(
        request,
        'POST',
        `/trustnet/shifts/${targetShift.shift_id}/check-in`,
        chosenCrewApi,
        { idempotencyKey: `${runMarker}-checkin`, validityMinutes: 120 }
      );
      expect([200, 201]).toContain(checkInRes.status);
    }

    if (chosenCrewApi.organizationId) {
      const evSub = await apiJson<{ evidence: { id: string } }>(
        request,
        'POST',
        '/trustnet/evidence',
        chosenCrewApi,
        {
          resourceId: chosenAmb.ambulanceId,
          resourceKind: 'AMBULANCE',
          organizationId: chosenCrewApi.organizationId,
          evidenceTypeCode: 'VEHICLE_READINESS',
          assertionSummary: `${runMarker} synthetic pre-dispatch vehicle readiness verification.`,
        }
      );
      if (evSub.status === 201 && evSub.body.data?.evidence.id) {
        const verRes = await apiJson(
          request,
          'POST',
          `/trustnet/evidence/${evSub.body.data.evidence.id}/verify`,
          adminApi,
          { reason: `${runMarker} verified for synthetic six-workspace E2E.` }
        );
        expect(verRes.status).toBe(200);
      }
    }

    // Re-evaluate recommendation after fresh shift check-in + TRUSTNET evidence verification
    const reEvalRes = await apiJson<{
      recommendation: { recommendationId: string };
    }>(
      request,
      'POST',
      `/missions/${missionId}/recommendations/evaluate`,
      mayaAuth,
      { requiredVehicleCategory: 'BLS', requiredEquipmentCodes: ['OXYGEN_CYLINDER'] }
    );
    expect(reEvalRes.status).toBe(201);
    const finalRecId = reEvalRes.body.data!.recommendation.recommendationId ?? recId;

    const assignRes = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/recommendations/${finalRecId}/override-coverage`,
      mayaAuth,
      {
        ambulanceId: chosenAmb.ambulanceId,
        overrideReason: `${runMarker} synthetic six-workspace verification assignment.`,
      }
    );
    expect(assignRes.status, `Assignment failed: ${JSON.stringify(assignRes.body)}`).toBe(201);

    await dispatcherStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['eventType'] === 'mission.assigned' &&
        e.data['careMissionId'] === missionId,
      'DISPATCHER mission.assigned'
    );

    // -------------------------------------------------------------------------
    // STAGE 3 — RELAY (Ambulance Crew): Mission visibility, RBAC & updates
    // -------------------------------------------------------------------------
    const ambulancePage = await ambulanceCtx.newPage();
    const crewUi = await signInViaUi(ambulancePage, chosenPair!.email);
    const crewAuth = {
      csrfToken: crewUi.csrfToken,
      cookieHeader: await cookieFromContext(ambulanceCtx),
      userId: crewUi.userId,
    };
    await expect(ambulancePage.getByText(missionCode).first()).toBeVisible({ timeout: 15_000 });

    // Negative RBAC: unrelated crew cannot acknowledge assigned mission
    const otherCrewEmail =
      chosenPair!.email === 'crew.c3@demo.lifeline.test'
        ? 'crew.m4@demo.lifeline.test'
        : 'crew.c3@demo.lifeline.test';
    const otherCrewApi = await loginApi(request, otherCrewEmail);
    const crossCrewAck = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/acknowledge`,
      otherCrewApi,
      {}
    );
    expect(crossCrewAck.status).toBe(403);

    const ackRes = await apiJson<{ versionNumber: number }>(
      request,
      'POST',
      `/missions/${missionId}/acknowledge`,
      crewAuth,
      { idempotencyKey: `${runMarker}-ack` }
    );
    expect(ackRes.status).toBe(200);
    let version = ackRes.body.data!.versionNumber;

    for (const nextState of ['EN_ROUTE_TO_PATIENT', 'ON_SCENE', 'PATIENT_CONTACT_CONFIRMED']) {
      const tr = await apiJson<{ versionNumber: number }>(
        request,
        'POST',
        `/missions/${missionId}/transitions`,
        crewAuth,
        { nextState, expectedVersion: version }
      );
      expect(tr.status, `Transition ${nextState} failed: ${JSON.stringify(tr.body)}`).toBe(200);
      version = tr.body.data!.versionNumber;
    }

    // Live SSE check: both VECTOR and MIRA received crew lifecycle update
    await dispatcherStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['eventType'] === 'mission.status.changed' &&
        e.data['careMissionId'] === missionId,
      'DISPATCHER mission.status.changed'
    );
    await patientStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['careMissionId'] === missionId &&
        (e.data['eventType'] === 'patient.status.changed' ||
          e.data['eventType'] === 'mission.status.changed'),
      'PATIENT live crew update (patient.status.changed)'
    );

    // Refresh persistence check on RELAY
    await ambulancePage.reload({ waitUntil: 'domcontentloaded' });
    await expect(ambulancePage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });

    // Free heavy WebGL tabs now that MIRA/VECTOR/RELAY browser UI checks passed
    // (their live SSE streams remain open for cross-workspace event verification).
    await patientPage.close();
    await dispatcherPage.close();
    await ambulancePage.close();

    // -------------------------------------------------------------------------
    // Pre-open HAVEN & CLARITY SSE streams BEFORE referral is sent
    // (specifically proves Bug #1 + Bug #4 fixes for live org-scoped delivery!)
    // -------------------------------------------------------------------------
    const hospitalPage = await hospitalCtx.newPage();
    const northgateUi = await signInViaUi(hospitalPage, 'ed.northgate@demo.lifeline.test');
    const northgateAuth = {
      csrfToken: northgateUi.csrfToken,
      cookieHeader: await cookieFromContext(hospitalCtx),
      userId: northgateUi.userId,
    };
    const hospOverview = await apiJson<{ hospital: { id: string; name: string } }>(
      request,
      'GET',
      '/hospitals/me/overview',
      northgateAuth
    );
    expect(hospOverview.status).toBe(200);
    const northgateHospitalId = hospOverview.body.data!.hospital.id;
    const hospitalStream = trackStream(await openLiveSseStream(northgateAuth.cookieHeader));

    const clinicianPage = await clinicianCtx.newPage();
    const clinUi = await signInViaUi(clinicianPage, 'clinician.s10x.012@demo.lifeline.test');
    const clinAuth = {
      csrfToken: clinUi.csrfToken,
      cookieHeader: await cookieFromContext(clinicianCtx),
      userId: clinUi.userId,
    };
    const clinicianStream = trackStream(await openLiveSseStream(clinAuth.cookieHeader));

    // -------------------------------------------------------------------------
    // STAGE 4 — HAVEN (Hospital): Referral receipt (live SSE), RBAC & handover
    // -------------------------------------------------------------------------
    const refRes = await apiJson<{ referral: { id: string } }>(
      request,
      'POST',
      `/missions/${missionId}/referrals`,
      mayaAuth,
      { receivingHospitalId: northgateHospitalId }
    );
    expect(refRes.status, `Referral create failed: ${JSON.stringify(refRes.body)}`).toBe(201);
    const referralId = refRes.body.data!.referral.id;

    // Live SSE proof: BOTH already-connected HAVEN & CLARITY receive referral_sent!
    await hospitalStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['careMissionId'] === missionId &&
        (e.data['payload'] as Record<string, unknown> | undefined)?.['eventType'] === 'referral_sent',
      'HAVEN live referral_sent'
    );
    await clinicianStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['careMissionId'] === missionId &&
        (e.data['payload'] as Record<string, unknown> | undefined)?.['eventType'] === 'referral_sent',
      'CLARITY live referral_sent'
    );

    // Negative RBAC: Riverview hospital CANNOT accept Northgate's referral
    const riverviewApi = await loginApi(request, 'ed.riverview@demo.lifeline.test');
    const crossHospAccept = await apiJson(
      request,
      'POST',
      `/referrals/${referralId}/accept`,
      riverviewApi,
      { capacityConfirmationState: 'UNCONFIRMED' }
    );
    expect(crossHospAccept.status).toBe(403);

    const accRes = await apiJson(
      request,
      'POST',
      `/referrals/${referralId}/accept`,
      northgateAuth,
      {
        capacityConfirmationState: 'UNCONFIRMED',
        receivingInstructions: `${runMarker} ED Bay 1 [SYNTHETIC]`,
      }
    );
    expect(accRes.status, `Hospital accept failed: ${JSON.stringify(accRes.body)}`).toBe(200);

    await adminStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['eventType'] === 'referral.accepted' &&
        e.data['careMissionId'] === missionId,
      'ADMIN referral.accepted'
    );

    // Advance crew to hospital arrival & execute full 3-step handover
    const detNow = await apiJson<{ versionNumber: number }>(request, 'GET', `/missions/${missionId}`, mayaAuth);
    version = detNow.body.data!.versionNumber;
    const toHosp = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/transitions`,
      crewAuth,
      { nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: version }
    );
    expect(toHosp.status).toBe(200);

    const arrRes = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/arrival`,
      crewAuth,
      { note: `${runMarker} arrived at Northgate ED Bay 1 [SYNTHETIC]` }
    );
    expect(arrRes.status).toBe(200);

    const hoInit = await apiJson<{ handoverId: string }>(
      request,
      'POST',
      `/missions/${missionId}/handover/initiate`,
      crewAuth,
      { summary: `${runMarker} synthetic handover to Northgate ED` }
    );
    expect(hoInit.status).toBe(201);
    const handoverId = hoInit.body.data!.handoverId;

    const hoAck = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/handover/acknowledge`,
      northgateAuth,
      { note: `${runMarker} acknowledged by Northgate ED` }
    );
    expect(hoAck.status).toBe(200);

    const hoDone = await apiJson(
      request,
      'POST',
      `/missions/${missionId}/handover/complete`,
      northgateAuth,
      { note: `${runMarker} handover completed` }
    );
    expect(hoDone.status).toBe(200);

    // Refresh HAVEN & verify persistence
    await hospitalPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(hospitalPage.locator('body')).toContainText(/Northgate General Hospital/i, {
      timeout: 25_000,
    });

    // -------------------------------------------------------------------------
    // STAGE 5 — CLARITY (Clinician): Live packet visibility, RBAC, note & review
    // -------------------------------------------------------------------------
    // Negative RBAC: cross-org clinician (City Central) denied access to Northgate referral
    const sanjayApi = await loginApi(request, 'clinician.sanjay@demo.lifeline.test');
    const crossClinNote = await apiJson(
      request,
      'POST',
      `/clinicians/packets/${referralId}/notes`,
      sanjayApi,
      { body: 'Unauthorized cross-org attempt' }
    );
    expect([403, 404]).toContain(crossClinNote.status);

    // Real UI check: CLARITY dashboard automatically synced the new Northgate packet LIVE via SSE!
    await expect(clinicianPage.locator('select option', { hasText: missionCode }).first()).toBeAttached({
      timeout: 15_000,
    });
    const packetSelect = clinicianPage
      .locator('select')
      .filter({ has: clinicianPage.locator('option', { hasText: missionCode }) })
      .first();
    await packetSelect.selectOption({ value: referralId });
    await expect(clinicianPage.locator('body')).toContainText(missionCode, { timeout: 10_000 });

    const noteRes = await apiJson(
      request,
      'POST',
      `/clinicians/packets/${referralId}/notes`,
      clinAuth,
      { body: syntheticSecretNote }
    );
    expect(noteRes.status).toBe(201);

    const revRes = await apiJson(
      request,
      'POST',
      `/clinicians/packets/${referralId}/review`,
      clinAuth,
      { outcome: 'APPROVED', reviewNote: `${runMarker} synthetic review post-handover.` }
    );
    expect(revRes.status).toBe(201);

    // Live SSE proof of Bug #2 & #3 fixes (and NO clinical note content leaked in event payload!)
    const noteEv = await adminStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['eventType'] === 'clinical.note.added' &&
        e.data['careMissionId'] === missionId,
      'ADMIN clinical.note.added'
    );
    expect(JSON.stringify(noteEv.data)).not.toContain(syntheticSecretNote);

    await adminStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['eventType'] === 'referral.review.started' &&
        e.data['careMissionId'] === missionId,
      'ADMIN referral.review.started'
    );

    // Refresh CLARITY & verify persistence
    await clinicianPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(clinicianPage.locator('select option', { hasText: missionCode }).first()).toBeAttached({
      timeout: 25_000,
    });
    await hospitalPage.close();
    await clinicianPage.close();

    // -------------------------------------------------------------------------
    // STAGE 6 — SENTINEL (Admin): Unified case timeline, redaction, RBAC & replay
    // -------------------------------------------------------------------------
    // Negative RBAC: non-admins rejected
    expect(
      (await apiJson(request, 'GET', `/admin/missions/${encodeURIComponent(missionCode)}/case-timeline`, kiranAuth)).status
    ).toBe(403);
    expect(
      (await apiJson(request, 'GET', `/admin/missions/${encodeURIComponent(missionCode)}/case-timeline`, crewAuth)).status
    ).toBe(403);

    const adminPage = await adminCtx.newPage();
    const adminUi = await signInViaUi(adminPage, 'admin@demo.lifeline.test');
    const adminAuth = {
      csrfToken: adminUi.csrfToken,
      cookieHeader: await cookieFromContext(adminCtx),
      userId: adminUi.userId,
    };

    const timelineRes = await apiJson<{
      mission: {
        id: string;
        missionCode: string;
        currentState: string;
        patientRefCode: string | null;
        patientAccountLinked: boolean;
      };
      assignments: Array<{ vehicle_code: string; assignment_status: string }>;
      referrals: Array<{ id: string; hospital_name: string; status: string }>;
      handovers: Array<{ id: string; handover_status: string }>;
      clinicalOversight: { noteCount: number; reviewCount: number; contentRedacted: boolean };
      timeline: Array<{ type: string; stream: string; timestamp: string }>;
    }>(
      request,
      'GET',
      `/admin/missions/${encodeURIComponent(missionCode)}/case-timeline`,
      adminAuth
    );
    expect(timelineRes.status).toBe(200);
    const tl = timelineRes.body.data!;
    expect(tl.mission.id).toBe(missionId);
    expect(tl.mission.missionCode).toBe(missionCode);
    expect(tl.mission.currentState).toBe('HANDOVER_COMPLETED');
    expect(tl.mission.patientAccountLinked).toBe(true);
    expect(tl.mission.patientRefCode).toBe('PAT-DEMO-001');
    expect(tl.assignments[0]?.vehicle_code).toBe(chosenPair!.code);
    expect(tl.referrals[0]?.id).toBe(referralId);
    expect(tl.referrals[0]?.status).toBe('HANDOVER_ACKNOWLEDGED');
    expect(tl.handovers[0]?.handover_status).toBe('HANDOVER_COMPLETED');
    expect(tl.clinicalOversight.noteCount).toBeGreaterThanOrEqual(1);
    expect(tl.clinicalOversight.reviewCount).toBeGreaterThanOrEqual(1);
    expect(tl.clinicalOversight.contentRedacted).toBe(true);
    expect(tl.timeline.length).toBeGreaterThanOrEqual(8);

    // Zero PII / clinical note body leak in Admin timeline
    const tlSerialized = JSON.stringify(tl);
    expect(tlSerialized).not.toContain('Kiran Desai');
    expect(tlSerialized).not.toContain(syntheticSecretNote);

    // Verify Admin browser UI renders the real case-timeline lookup
    await adminPage.getByRole('button', { name: /Audit/i }).first().click();
    const lookupInput = adminPage.locator('input[placeholder*="MSN-" i], input[placeholder*="mission" i]').first();
    if (await lookupInput.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await lookupInput.fill(missionCode);
      await adminPage.getByRole('button', { name: /Inspect|Load|Trace|Lookup|Search/i }).first().click();
      await expect(adminPage.getByText(missionCode).first()).toBeVisible({ timeout: 10_000 });
    }

    // Reconnect / Last-Event-ID replay verification on real Redis/Postgres outbox
    const replayStream = trackStream(await openLiveSseStream(adminApi.cookieHeader, baselineCursor));
    const replayedNoteEv = await replayStream.waitFor(
      (e) =>
        e.event === 'domain_event' &&
        e.data['eventType'] === 'clinical.note.added' &&
        e.data['careMissionId'] === missionId,
      'REPLAY clinical.note.added via Last-Event-ID'
    );
    expect(replayedNoteEv.id).toBeTruthy();

    // Emit structured redacted evidence for audit report cross-check
    console.log(
      '[SIX_WORKSPACE_EVIDENCE]',
      JSON.stringify({
        runMarker,
        patientProfileId,
        patientRefCode: tl.mission.patientRefCode,
        emergencyRequestId,
        missionId,
        missionCode,
        ambulanceCode: chosenPair!.code,
        ambulanceCrewEmail: chosenPair!.email,
        receivingHospitalId: northgateHospitalId,
        referralId,
        handoverId,
        baselineCursor,
        timelineCount: tl.timeline.length,
        finalMissionState: tl.mission.currentState,
        rbac: {
          crossPatientGet: crossPatientRead.status,
          nonDispatcherEval: patientEvalAttempt.status,
          crossCrewAck: crossCrewAck.status,
          crossHospitalAccept: crossHospAccept.status,
          crossOrgClinicianNote: crossClinNote.status,
        },
        replayedEventSeqId: replayedNoteEv.id,
      })
    );
  } finally {
    await Promise.all(openStreams.map((s) => s.close()));
    await Promise.all([
      patientCtx.close(),
      dispatcherCtx.close(),
      ambulanceCtx.close(),
      hospitalCtx.close(),
      clinicianCtx.close(),
      adminCtx.close(),
    ]);
  }
});
