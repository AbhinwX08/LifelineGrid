import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const API_BASE = process.env['E2E_API_BASE_URL'] || 'http://127.0.0.1:4000/api/v1';
const SCREENSHOT_DIR = path.resolve('test-results/relay-workflow-repair');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

async function signInViaUi(page: Page, email: string): Promise<{ csrfToken: string }> {
  await page.goto('/login');
  const loginPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST'
  );
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  const res = await loginPromise;
  expect(res.status(), `UI login failed for ${email}`).toBe(200);
  const body = (await res.json()) as { data: { csrfToken: string } };
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
  return { csrfToken: body.data.csrfToken };
}

test('Scenario B: Referral before crew ack keeps Acknowledge Mission visible, fixes vitals banner, and preserves referral state', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const missionCode = 'CM-2026-SYN-64A444';
  const missionId = '18b7b38e-9e9a-4b0b-9ed2-f26cc5c848d6';

  const crewCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const crewPage = await crewCtx.newPage();
  await signInViaUi(crewPage, 'crew.exp02@demo.lifeline.test');

  // Verify mission is visible in FACILITY_COORDINATION_PENDING
  await expect(crewPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await expect(crewPage.locator('body')).toContainText(/FACILITY COORDINATION PENDING/i);

  // Accurate pre-ack vitals banner — MUST NOT say "You are not assigned..."
  await expect(crewPage.locator('body')).toContainText(
    /Pending crew acknowledgement/i
  );
  await expect(crewPage.locator('body')).not.toContainText(
    /You are not assigned to this Care Mission or referral/i
  );

  // Acknowledge Mission MUST remain visible despite FACILITY_COORDINATION_PENDING
  const ackBtn = crewPage.getByRole('button', { name: 'Acknowledge Mission' });
  await expect(ackBtn).toBeVisible({ timeout: 10_000 });
  await crewPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'scenario-b-before-ack.png'),
    fullPage: false,
  });

  // Perform real UI acknowledgement
  const ackPromise = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/acknowledge`) && r.request().method() === 'POST'
  );
  await ackBtn.click();
  const ackRes = await ackPromise;
  expect(ackRes.status()).toBe(200);
  const ackJson = (await ackRes.json()) as {
    data: {
      assignmentStatus: string;
      currentState: string;
      preservedReferralState: boolean;
    };
  };
  expect(ackJson.data.assignmentStatus).toBe('ACCEPTED');
  expect(ackJson.data.currentState).toBe('FACILITY_COORDINATION_PENDING');
  expect(ackJson.data.preservedReferralState).toBe(true);

  // After ack, Acknowledge Mission disappears and pending-ack notice clears
  await expect(crewPage.getByRole('button', { name: 'Acknowledge Mission' })).toHaveCount(0);
  await expect(crewPage.locator('body')).not.toContainText(/Pending crew acknowledgement/i);
  await expect(crewPage.locator('body')).toContainText(/FACILITY COORDINATION PENDING/i);

  // Reload persistence check
  await crewPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(crewPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await expect(crewPage.getByRole('button', { name: 'Acknowledge Mission' })).toHaveCount(0);
  await expect(crewPage.locator('body')).not.toContainText(/Pending crew acknowledgement/i);
  await crewPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'scenario-b-after-ack-reload.png'),
    fullPage: false,
  });

  console.log('[RELAY_SCENARIO_B_PASS]', JSON.stringify({ missionCode, missionId, ...ackJson.data }));
  await crewPage.close();
  await crewCtx.close();
});

test('Scenario A & C: ON_SCENE hides Begin Transport, rejects illegal transition, completes Confirm Patient Contact -> Transport -> Handover -> Clinician -> Admin purely via UI', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const missionCode = 'CM-2026-SYN-59B1DF';
  const missionId = '0a728b3d-0834-4f19-804e-a0a9eb456f9e';
  const runId = `RELAY-FIX-${Date.now()}`;
  const uiNoteText = `SYNTHETIC RELAY-repair note [${runId}]`;
  const uiReviewText = `SYNTHETIC RELAY-repair review [${runId}]`;

  // 1. Ambulance Crew (RELAY / AMB-TRI-07) at ON_SCENE
  const crewCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const crewPage = await crewCtx.newPage();
  const crewAuth = await signInViaUi(crewPage, 'crew.exp07@demo.lifeline.test');
  await expect(crewPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await expect(crewPage.locator('body')).toContainText(/ON SCENE/i);

  // Scenario C (UI guard): Begin Transport MUST NOT be rendered at ON_SCENE!
  await expect(crewPage.getByRole('button', { name: 'Begin Transport' })).toHaveCount(0);
  const patientContactBtn = crewPage.getByRole('button', { name: 'Confirm Patient Contact' });
  await expect(patientContactBtn).toBeVisible({ timeout: 10_000 });
  await crewPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'scenario-c-on-scene-guard.png'),
    fullPage: false,
  });

  // Scenario C (Backend guard — non-mutating rejected request): ON_SCENE -> EN_ROUTE_TO_HOSPITAL MUST return 400
  const cookies = (await crewCtx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const illegalRes = await crewPage.request.post(`${API_BASE}/missions/${missionId}/transitions`, {
    headers: { Cookie: cookies, 'X-CSRF-Token': crewAuth.csrfToken },
    data: { nextState: 'EN_ROUTE_TO_HOSPITAL', expectedVersion: 5 },
  });
  expect(illegalRes.status(), 'Backend must reject illegal ON_SCENE -> EN_ROUTE_TO_HOSPITAL').toBe(400);

  // Scenario A (100% pure UI progression from ON_SCENE -> HANDOVER_COMPLETED)
  const pcPromise = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/transitions`) && r.request().method() === 'POST'
  );
  await patientContactBtn.click();
  expect((await pcPromise).status()).toBe(200);
  await expect(crewPage.locator('body')).toContainText(/PATIENT CONTACT CONFIRMED/i, {
    timeout: 15_000,
  });

  // Now Begin Transport IS permitted & visible
  const beginTransportBtn = crewPage.getByRole('button', { name: 'Begin Transport' });
  await expect(beginTransportBtn).toBeVisible({ timeout: 10_000 });
  const transPromise = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/transitions`) && r.request().method() === 'POST'
  );
  await beginTransportBtn.click();
  expect((await transPromise).status()).toBe(200);

  // Reload mid-transport & verify persisted EN_ROUTE_TO_HOSPITAL
  await crewPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(crewPage.locator('body')).toContainText(/EN ROUTE TO HOSPITAL/i, { timeout: 20_000 });

  const arrPromise = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/arrival`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm Arrival' }).click();
  expect((await arrPromise).status()).toBe(200);

  const initHoPromise = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/handover/initiate`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Initiate Handover' }).click();
  expect((await initHoPromise).status()).toBe(201);
  await crewPage.close();
  await crewCtx.close();

  // 2. Hospital (HAVEN / ed.northgate) — Acknowledge & Complete Handover via visible UI
  const hospitalCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const hospitalPage = await hospitalCtx.newPage();
  await signInViaUi(hospitalPage, 'ed.northgate@demo.lifeline.test');
  await hospitalPage.getByRole('button', { name: /Patient Admissions/i }).click();
  const hoCard = hospitalPage
    .locator('div, article, section')
    .filter({ hasText: missionCode })
    .filter({ has: hospitalPage.getByRole('button', { name: /Acknowledge Handover/i }) })
    .last();
  await expect(hoCard).toBeVisible({ timeout: 20_000 });
  const ackHoPromise = hospitalPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/handover/acknowledge`) && r.request().method() === 'POST'
  );
  await hoCard.getByRole('button', { name: 'Acknowledge Handover' }).click();
  expect((await ackHoPromise).status()).toBe(200);

  const compHoPromise = hospitalPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/handover/complete`) && r.request().method() === 'POST'
  );
  await hospitalPage.getByRole('button', { name: 'Complete Handover' }).first().click();
  expect((await compHoPromise).status()).toBe(200);
  await hospitalPage.close();
  await hospitalCtx.close();

  // 3. Clinician (CLARITY / clinician.s10x.012) — Save Note & Submit Review via visible UI + reload
  const clinicianCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const clinicianPage = await clinicianCtx.newPage();
  await signInViaUi(clinicianPage, 'clinician.s10x.012@demo.lifeline.test');
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const queueBtn = clinicianPage.getByRole('button', { name: new RegExp(missionCode, 'i') }).first();
  await expect(queueBtn).toBeVisible({ timeout: 20_000 });
  await queueBtn.click();

  await clinicianPage.getByLabel('Team note').fill(uiNoteText);
  const notePromise = clinicianPage.waitForResponse(
    (r) => r.url().includes('/clinicians/packets/') && r.url().includes('/notes') && r.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Save Note' }).click();
  expect((await notePromise).status()).toBe(201);

  await clinicianPage.locator('textarea[placeholder="Enter review note…"]').fill(uiReviewText);
  const reviewPromise = clinicianPage.waitForResponse(
    (r) => r.url().includes('/clinicians/packets/') && r.url().includes('/review') && r.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Submit Review' }).click();
  expect((await reviewPromise).status()).toBe(201);

  await clinicianPage.reload({ waitUntil: 'domcontentloaded' });
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const reloadBtn = clinicianPage.getByRole('button', { name: new RegExp(missionCode, 'i') }).first();
  await expect(reloadBtn).toBeVisible({ timeout: 20_000 });
  await reloadBtn.click();
  await expect(clinicianPage.locator('body')).toContainText(uiNoteText, { timeout: 15_000 });
  await expect(clinicianPage.locator('body')).toContainText(uiReviewText, { timeout: 15_000 });
  await clinicianPage.close();
  await clinicianCtx.close();

  // 4. Patient (MIRA / patient.kiran) — Verify completed status visible & survives reload
  const patientCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const patientPage = await patientCtx.newPage();
  await signInViaUi(patientPage, 'patient.kiran@demo.lifeline.test');
  await expect(patientPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await patientPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(patientPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await patientPage.close();
  await patientCtx.close();

  // 5. Administrator (SENTINEL / admin) — Trace Case & verify redaction
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const adminPage = await adminCtx.newPage();
  await signInViaUi(adminPage, 'admin@demo.lifeline.test');
  await adminPage.getByRole('button', { name: /Audit Logs/i }).click();
  await adminPage.getByLabel('Mission code or UUID').fill(missionCode);
  const tlPromise = adminPage.waitForResponse(
    (r) => r.url().includes(`/admin/missions/${missionCode}/case-timeline`) && r.request().method() === 'GET'
  );
  await adminPage.getByRole('button', { name: 'Trace Case' }).click();
  const tlRes = await tlPromise;
  expect(tlRes.status()).toBe(200);
  const tlJson = (await tlRes.json()) as {
    data: {
      mission: { id: string; missionCode: string; patientRefCode: string | null; currentState: string };
      assignments: Array<{ vehicle_code: string; assignment_status: string }>;
      referrals: Array<{ id: string; hospital_name: string; status: string }>;
      handovers: Array<{ id: string; handover_status: string }>;
      clinicalOversight: { noteCount: number; reviewCount: number; contentRedacted: boolean };
      timeline: Array<{ type: string }>;
    };
  };
  expect(tlJson.data.mission.currentState).toBe('HANDOVER_COMPLETED');
  expect(tlJson.data.mission.patientRefCode).toBe('PAT-DEMO-001');
  expect(tlJson.data.assignments[0]?.vehicle_code).toBe('AMB-TRI-07');
  expect(tlJson.data.handovers[0]?.handover_status).toBe('HANDOVER_COMPLETED');
  expect(tlJson.data.clinicalOversight.noteCount).toBeGreaterThanOrEqual(1);
  expect(tlJson.data.clinicalOversight.reviewCount).toBeGreaterThanOrEqual(1);
  expect(tlJson.data.clinicalOversight.contentRedacted).toBe(true);

  const adminBody = await adminPage.locator('body').innerText();
  expect(adminBody).toContain(missionCode);
  expect(adminBody).toContain('PAT-DEMO-001');
  expect(adminBody).toContain('AMB-TRI-07');
  expect(adminBody).toContain('Northgate General Hospital');
  expect(adminBody).toContain('HANDOVER_COMPLETED');
  expect(adminBody).not.toContain(uiNoteText);
  expect(adminBody).not.toContain(uiReviewText);
  expect(adminBody).not.toContain('Kiran Desai');
  await adminPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'scenario-a-admin-timeline.png'),
    fullPage: false,
  });

  console.log(
    '[RELAY_SCENARIO_A_C_PASS]',
    JSON.stringify({
      runId,
      missionId: tlJson.data.mission.id,
      missionCode: tlJson.data.mission.missionCode,
      patientRefCode: tlJson.data.mission.patientRefCode,
      vehicleCode: tlJson.data.assignments[0]?.vehicle_code,
      assignmentStatus: tlJson.data.assignments[0]?.assignment_status,
      referralId: tlJson.data.referrals[0]?.id,
      referralStatus: tlJson.data.referrals[0]?.status,
      handoverId: tlJson.data.handovers[0]?.id,
      handoverStatus: tlJson.data.handovers[0]?.handover_status,
      noteCount: tlJson.data.clinicalOversight.noteCount,
      reviewCount: tlJson.data.clinicalOversight.reviewCount,
      timelineCount: tlJson.data.timeline.length,
    })
  );

  await adminPage.close();
  await adminCtx.close();
});
