import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const EXISTING_MISSION_CODE = 'CM-2026-SYN-C2DF1E';
const EXISTING_REFERRAL_ID = '250f35b5-a467-44a2-87a2-3b770f210a92';
const SCREENSHOT_DIR = path.resolve('test-results/prompt2-ui-closure');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

async function signInViaUi(page: Page, email: string) {
  await page.goto('/login');
  const loginPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST'
  );
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  const res = await loginPromise;
  expect(res.status(), `UI login failed for ${email}`).toBe(200);
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

test('Closure-1: Existing case CM-2026-SYN-C2DF1E verified & updated purely via visible UI controls (MIRA, HAVEN, CLARITY, SENTINEL)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const runId = `UI-CLOSE-${Date.now()}`;
  const uiNoteText = `SYNTHETIC UI-only care-team note [${runId}]`;
  const uiReviewText = `SYNTHETIC UI-only review [${runId}]`;

  // 1. MIRA — verify CM-2026-SYN-C2DF1E visible and survives reload
  const patientCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const patientPage = await patientCtx.newPage();
  await signInViaUi(patientPage, 'patient.kiran@demo.lifeline.test');
  await expect(patientPage.getByText(EXISTING_MISSION_CODE).first()).toBeVisible({ timeout: 20_000 });
  await patientPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(patientPage.getByText(EXISTING_MISSION_CODE).first()).toBeVisible({ timeout: 20_000 });
  await patientPage.close();
  await patientCtx.close();

  // 2. HAVEN — open ED & Incoming via sidebar and verify CM-2026-SYN-C2DF1E referral is visible & locked
  const hospitalCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const hospitalPage = await hospitalCtx.newPage();
  await signInViaUi(hospitalPage, 'ed.northgate@demo.lifeline.test');
  await hospitalPage.getByRole('button', { name: /ED & Incoming/i }).click();
  const refCard = hospitalPage.getByTestId(`referral-card-${EXISTING_REFERRAL_ID}`);
  await expect(refCard).toBeVisible({ timeout: 20_000 });
  await expect(refCard).toContainText(/Handover Confirmed|Handover Acknowledged/i);
  await hospitalPage.reload({ waitUntil: 'domcontentloaded' });
  await hospitalPage.getByRole('button', { name: /ED & Incoming/i }).click();
  await expect(hospitalPage.getByTestId(`referral-card-${EXISTING_REFERRAL_ID}`)).toBeVisible({
    timeout: 20_000,
  });
  await hospitalPage.close();
  await hospitalCtx.close();

  // 3. CLARITY — open Handover Records via sidebar, select CM-2026-SYN-C2DF1E, submit UI note & UI review
  const clinicianCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const clinicianPage = await clinicianCtx.newPage();
  await signInViaUi(clinicianPage, 'clinician.s10x.012@demo.lifeline.test');
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();

  // Click the visible Handover Queue item button for CM-2026-SYN-C2DF1E
  const queueBtn = clinicianPage.getByRole('button', {
    name: new RegExp(EXISTING_MISSION_CODE, 'i'),
  }).first();
  await expect(queueBtn).toBeVisible({ timeout: 20_000 });
  await queueBtn.click();
  await expect(clinicianPage.locator('body')).toContainText(EXISTING_MISSION_CODE, {
    timeout: 15_000,
  });

  // Visible UI Team Note submission -> POST /api/v1/clinicians/packets/:id/notes
  const noteInput = clinicianPage.getByLabel('Team note');
  await expect(noteInput).toBeVisible({ timeout: 15_000 });
  await noteInput.fill(uiNoteText);
  const noteResPromise = clinicianPage.waitForResponse(
    (res) => res.url().includes(`/clinicians/packets/${EXISTING_REFERRAL_ID}/notes`) && res.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Save Note' }).click();
  const noteRes = await noteResPromise;
  expect(noteRes.status(), 'CLARITY UI Save Note must return 201').toBe(201);
  await expect(clinicianPage.locator('body')).toContainText(uiNoteText, { timeout: 15_000 });

  // Visible UI Review submission -> POST /api/v1/clinicians/packets/:id/review
  const reviewInput = clinicianPage.locator('textarea[placeholder="Enter review note…"]');
  await expect(reviewInput).toBeVisible({ timeout: 10_000 });
  await reviewInput.fill(uiReviewText);
  const revResPromise = clinicianPage.waitForResponse(
    (res) => res.url().includes(`/clinicians/packets/${EXISTING_REFERRAL_ID}/review`) && res.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Submit Review' }).click();
  const revRes = await revResPromise;
  expect(revRes.status(), 'CLARITY UI Submit Review must return 201').toBe(201);
  await expect(clinicianPage.locator('body')).toContainText(uiReviewText, { timeout: 15_000 });

  // Reload persistence check on CLARITY
  await clinicianPage.reload({ waitUntil: 'domcontentloaded' });
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const reloadQueueBtn = clinicianPage.getByRole('button', {
    name: new RegExp(EXISTING_MISSION_CODE, 'i'),
  }).first();
  await expect(reloadQueueBtn).toBeVisible({ timeout: 20_000 });
  await reloadQueueBtn.click();
  await expect(clinicianPage.locator('body')).toContainText(uiNoteText, { timeout: 15_000 });
  await expect(clinicianPage.locator('body')).toContainText(uiReviewText, { timeout: 15_000 });
  await clinicianPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'clarity-existing-case.png'),
    fullPage: false,
  });
  await clinicianPage.close();
  await clinicianCtx.close();

  // 4. SENTINEL — open Audit Logs via sidebar, trace CM-2026-SYN-C2DF1E via visible form
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const adminPage = await adminCtx.newPage();
  await signInViaUi(adminPage, 'admin@demo.lifeline.test');
  await adminPage.getByRole('button', { name: /Audit Logs/i }).click();
  const queryInput = adminPage.getByLabel('Mission code or UUID');
  await expect(queryInput).toBeVisible({ timeout: 15_000 });
  await queryInput.fill(EXISTING_MISSION_CODE);
  const tlResPromise = adminPage.waitForResponse(
    (res) => res.url().includes(`/admin/missions/${EXISTING_MISSION_CODE}/case-timeline`) && res.request().method() === 'GET'
  );
  await adminPage.getByRole('button', { name: 'Trace Case' }).click();
  const tlRes = await tlResPromise;
  expect(tlRes.status(), 'SENTINEL UI Trace Case must return 200').toBe(200);
  const tlJson = (await tlRes.json()) as {
    data: {
      mission: { missionCode: string; patientRefCode: string | null; currentState: string };
      assignments: Array<{ vehicle_code: string; assignment_status: string }>;
      referrals: Array<{ hospital_name: string; status: string }>;
      handovers: Array<{ handover_status: string }>;
      clinicalOversight: { noteCount: number; reviewCount: number; contentRedacted: boolean };
      timeline: Array<{ type: string }>;
    };
  };
  await expect(adminPage.locator('body')).toContainText(EXISTING_MISSION_CODE);
  await expect(adminPage.locator('body')).toContainText('PAT-DEMO-001');
  await expect(adminPage.locator('body')).toContainText('AMB-B2');
  await expect(adminPage.locator('body')).toContainText('Northgate General Hospital');
  await expect(adminPage.locator('body')).toContainText('HANDOVER_COMPLETED');
  // Redaction check: UI & API response never expose clinical note/review bodies or patient name
  const bodyText = await adminPage.locator('body').innerText();
  expect(bodyText).not.toContain(uiNoteText);
  expect(bodyText).not.toContain(uiReviewText);
  expect(bodyText).not.toContain('Kiran Desai');
  await adminPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'sentinel-existing-case.png'),
    fullPage: false,
  });

  console.log(
    '[UI_CLOSURE_EXISTING_CASE]',
    JSON.stringify({
      runId,
      missionCode: tlJson.data.mission.missionCode,
      patientRefCode: tlJson.data.mission.patientRefCode,
      vehicleCode: tlJson.data.assignments[0]?.vehicle_code,
      hospitalName: tlJson.data.referrals[0]?.hospital_name,
      handoverStatus: tlJson.data.handovers[0]?.handover_status,
      noteCount: tlJson.data.clinicalOversight.noteCount,
      reviewCount: tlJson.data.clinicalOversight.reviewCount,
      timelineCount: tlJson.data.timeline.length,
      redacted: tlJson.data.clinicalOversight.contentRedacted,
    })
  );

  await adminPage.close();
  await adminCtx.close();
});

test('Closure-2: Full 6-workspace workflow driven 100% through visible UI buttons (ZERO direct API mutations)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const runId = `UI-FULL-${Date.now()}`;
  const uiNoteText = `SYNTHETIC UI-full note [${runId}]`;
  const uiReviewText = `SYNTHETIC UI-full review [${runId}]`;

  // ---------------------------------------------------------------------------
  // STEP 1 — RELAY: Real UI One-Tap Shift Check-In ("YES — Ready") on unassigned crew
  // (Supports repeatable runs by picking crew.exp07 or crew.exp02 or crew.exp14 based on run env)
  // ---------------------------------------------------------------------------
  const crewEmail = process.env['CLOSURE_CREW_EMAIL'] || 'crew.exp07@demo.lifeline.test';
  const expectedUnit = process.env['CLOSURE_VEHICLE_CODE'] || 'AMB-TRI-07';

  const crewCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const crewPage = await crewCtx.newPage();
  await signInViaUi(crewPage, crewEmail);
  const yesReadyBtn = crewPage.getByRole('button', { name: /YES — Ready/i });
  await expect(yesReadyBtn).toBeVisible({ timeout: 20_000 });
  const checkInPromise = crewPage.waitForResponse(
    (res) => res.url().includes('/trustnet/shifts/') && res.url().includes('/check-in') && res.request().method() === 'POST'
  );
  await yesReadyBtn.click();
  const checkInRes = await checkInPromise;
  expect([200, 201]).toContain(checkInRes.status());

  // ---------------------------------------------------------------------------
  // STEP 2 — MIRA: Real UI /intake form -> /patient view + reload
  // ---------------------------------------------------------------------------
  const patientCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const patientPage = await patientCtx.newPage();
  await signInViaUi(patientPage, 'patient.kiran@demo.lifeline.test');
  await patientPage.goto('/intake');
  await patientPage.locator('#intake-location').fill(`${runId} Sector 17 Plaza`);
  await patientPage.locator('#intake-landmark').fill('Demo Central Clock Tower [SYNTHETIC]');
  const intakePromise = patientPage.waitForResponse(
    (res) => res.url().includes('/api/v1/missions') && res.request().method() === 'POST'
  );
  await patientPage.getByRole('button', { name: 'Submit Coordination Request' }).click();
  const intakeRes = await intakePromise;
  expect(intakeRes.status()).toBe(201);
  const intakeJson = (await intakeRes.json()) as {
    data: {
      mission: {
        id: string;
        mission_code: string;
        patient_profile_id: string | null;
        emergency_request_id: string;
      };
    };
  };
  const missionId = intakeJson.data.mission.id;
  const missionCode = intakeJson.data.mission.mission_code;
  await expect(patientPage.getByText(`Mission Created: ${missionCode}`)).toBeVisible();
  await patientPage.getByRole('link', { name: /View in Patient Dashboard/i }).click();
  await expect(patientPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await patientPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(patientPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });

  // ---------------------------------------------------------------------------
  // STEP 3 — VECTOR: UI select mission -> Evaluate Resources -> Assign -> Send Referral
  // ---------------------------------------------------------------------------
  const dispatcherCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dispatcherPage = await dispatcherCtx.newPage();
  await signInViaUi(dispatcherPage, 'dispatch.maya@demo.lifeline.test');
  await expect(dispatcherPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await dispatcherPage.getByText(missionCode).first().click();

  const evalBtn = dispatcherPage.getByRole('button', { name: /Evaluate Resources/i });
  await expect(evalBtn).toBeVisible({ timeout: 10_000 });
  const evalPromise = dispatcherPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/recommendations/evaluate`) && res.request().method() === 'POST'
  );
  await evalBtn.click();
  const evalRes = await evalPromise;
  expect(evalRes.status()).toBe(201);
  const evalJson = (await evalRes.json()) as {
    data: {
      recommendation: {
        eligibleCount: number;
        excludedCount: number;
        candidates: Array<{ vehicleCode: string; isEligible: boolean; reserveBreached: boolean }>;
      };
    };
  };
  expect(
    evalJson.data.recommendation.eligibleCount,
    `Expected >= 1 eligible unit after UI shift check-in for ${expectedUnit}`
  ).toBeGreaterThanOrEqual(1);

  // Assign via visible UI button (standard Review & Confirm OR RecommendationPanel Override Coverage)
  let assignedVehicleCode = '';
  const reviewBtn = dispatcherPage.getByRole('button', { name: /Review & Confirm Dispatch/i });
  await expect(reviewBtn).toBeVisible({ timeout: 10_000 });
  if (await reviewBtn.isEnabled()) {
    const assignPromise = dispatcherPage.waitForResponse(
      (res) => res.url().includes(`/missions/${missionId}/recommendations/`) && res.request().method() === 'POST'
    );
    await reviewBtn.click();
    await dispatcherPage.getByRole('button', { name: /Confirm Assignment/i }).click();
    const assignRes = await assignPromise;
    expect([200, 201]).toContain(assignRes.status());
    const chosen = evalJson.data.recommendation.candidates.find((c) => c.isEligible && !c.reserveBreached);
    assignedVehicleCode = chosen?.vehicleCode ?? expectedUnit;
  } else {
    // Open Fleet tab RecommendationPanel, click Evaluate Recommendations, then Override Coverage via UI
    await dispatcherPage.getByRole('button', { name: /^Fleet$/i }).click();
    const targetMissionCombo = dispatcherPage.getByLabel('Target Care Mission');
    await expect(targetMissionCombo).toBeVisible({ timeout: 15_000 });
    const targetOptVal = await targetMissionCombo
      .locator('option', { hasText: missionCode })
      .first()
      .getAttribute('value');
    if (targetOptVal) {
      await targetMissionCombo.selectOption(targetOptVal);
    }
    const evalRecBtn = dispatcherPage.getByRole('button', { name: /Evaluate Recommendations/i });
    await expect(evalRecBtn).toBeVisible({ timeout: 10_000 });
    const evalRecPromise = dispatcherPage.waitForResponse(
      (res) => res.url().includes(`/missions/${missionId}/recommendations/evaluate`) && res.request().method() === 'POST'
    );
    await evalRecBtn.click();
    expect((await evalRecPromise).status()).toBe(201);
    const ovBtn = dispatcherPage.getByRole('button', { name: /Override Coverage/i }).first();
    await expect(ovBtn).toBeVisible({ timeout: 15_000 });
    await ovBtn.click();
    await dispatcherPage
      .locator('input[placeholder*="breaching home district reserve" i]')
      .fill(`${runId} UI closure reserve override`);
    const ovPromise = dispatcherPage.waitForResponse(
      (res) => res.url().includes('/override-coverage') && res.request().method() === 'POST'
    );
    await dispatcherPage.getByRole('button', { name: /Authorize Override/i }).click();
    const ovRes = await ovPromise;
    expect([200, 201]).toContain(ovRes.status());
    assignedVehicleCode = expectedUnit;
  }
  await dispatcherPage.screenshot({
    path: path.join(SCREENSHOT_DIR, `full-vector-assigned-${runId}.png`),
    fullPage: false,
  });

  // ---------------------------------------------------------------------------
  // STEP 4 — RELAY: Reload /ambulance, click Acknowledge -> En Route -> On Scene
  // (Natural EMS order: crew acknowledges BEFORE dispatcher sends receiving hospital referral)
  // ---------------------------------------------------------------------------
  await crewPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(crewPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });

  const ackPromise = crewPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/acknowledge`) && res.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Acknowledge Mission' }).click();
  expect((await ackPromise).status()).toBe(200);

  const enRoutePromise = crewPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/transitions`) && res.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm En Route' }).click();
  expect((await enRoutePromise).status()).toBe(200);

  const onScenePromise = crewPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/transitions`) && res.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm On Scene' }).click();
  expect((await onScenePromise).status()).toBe(200);

  // ---------------------------------------------------------------------------
  // STEP 4b — VECTOR: Hospitals tab -> Search Northgate -> Send Referral via visible UI
  // ---------------------------------------------------------------------------
  await dispatcherPage.getByRole('button', { name: /^Hospitals$/i }).click();
  const refMissionSelect = dispatcherPage
    .locator('select')
    .filter({ has: dispatcherPage.locator('option', { hasText: missionCode }) })
    .first();
  await expect(refMissionSelect).toBeVisible({ timeout: 15_000 });
  const optVal = await refMissionSelect
    .locator('option', { hasText: missionCode })
    .first()
    .getAttribute('value');
  await refMissionSelect.selectOption(optVal!);
  const hospSearch = dispatcherPage.getByRole('searchbox', { name: /Search hospital shortlist/i });
  await expect(hospSearch).toBeVisible({ timeout: 15_000 });
  await hospSearch.fill('Northgate General Hospital');
  const ngRow = dispatcherPage.locator('tr', { hasText: /Northgate General Hospital/i }).first();
  await expect(ngRow).toBeVisible({ timeout: 15_000 });
  const sendRefPromise = dispatcherPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/referrals`) && res.request().method() === 'POST'
  );
  await ngRow.getByRole('button', { name: /Send Referral/i }).click();
  const sendRefRes = await sendRefPromise;
  expect(sendRefRes.status()).toBe(201);
  const sendRefJson = (await sendRefRes.json()) as { data: { referral: { id: string } } };
  const referralId = sendRefJson.data.referral.id;

  // ---------------------------------------------------------------------------
  // STEP 5 — HAVEN: UI login -> ED & Incoming -> Accept -> Confirm Accept
  // ---------------------------------------------------------------------------
  const hospitalCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const hospitalPage = await hospitalCtx.newPage();
  await signInViaUi(hospitalPage, 'ed.northgate@demo.lifeline.test');
  await hospitalPage.getByRole('button', { name: /ED & Incoming/i }).click();
  const refCard = hospitalPage.getByTestId(`referral-card-${referralId}`);
  await expect(refCard).toBeVisible({ timeout: 20_000 });
  await refCard.getByRole('button', { name: 'Accept' }).click();
  await hospitalPage
    .locator('input[placeholder*="ED Bay" i]')
    .fill(`${runId} ED Bay 1 [SYNTHETIC]`);
  const acceptPromise = hospitalPage.waitForResponse(
    (res) => res.url().includes(`/referrals/${referralId}/accept`) && res.request().method() === 'POST'
  );
  await hospitalPage.getByRole('button', { name: 'Confirm Accept' }).click();
  expect((await acceptPromise).status()).toBe(200);

  // ---------------------------------------------------------------------------
  // STEP 6 — RELAY: Begin Transport -> Confirm Arrival -> Initiate Handover via UI
  // ---------------------------------------------------------------------------
  const transportPromise = crewPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/transitions`) && res.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Begin Transport' }).click();
  expect((await transportPromise).status()).toBe(200);

  const arrivalPromise = crewPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/arrival`) && res.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm Arrival' }).click();
  expect((await arrivalPromise).status()).toBe(200);

  const initHoPromise = crewPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/handover/initiate`) && res.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Initiate Handover' }).click();
  expect((await initHoPromise).status()).toBe(201);

  // ---------------------------------------------------------------------------
  // STEP 7 — HAVEN: Patient Admissions -> Acknowledge Handover -> Complete Handover via UI
  // ---------------------------------------------------------------------------
  await hospitalPage.getByRole('button', { name: /Patient Admissions/i }).click();
  const hoCard = hospitalPage.locator('div, article, section').filter({ hasText: missionCode }).filter({
    has: hospitalPage.getByRole('button', { name: /Acknowledge Handover/i }),
  }).last();
  await expect(hoCard).toBeVisible({ timeout: 20_000 });
  const ackHoPromise = hospitalPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/handover/acknowledge`) && res.request().method() === 'POST'
  );
  await hoCard.getByRole('button', { name: 'Acknowledge Handover' }).click();
  expect((await ackHoPromise).status()).toBe(200);

  const compHoPromise = hospitalPage.waitForResponse(
    (res) => res.url().includes(`/missions/${missionId}/handover/complete`) && res.request().method() === 'POST'
  );
  await hospitalPage.getByRole('button', { name: 'Complete Handover' }).first().click();
  expect((await compHoPromise).status()).toBe(200);

  // Close heavy earlier WebGL tabs before CLARITY + SENTINEL UI verification
  await crewPage.close();
  await crewCtx.close();
  await patientPage.close();
  await patientCtx.close();
  await dispatcherPage.close();
  await dispatcherCtx.close();
  await hospitalPage.close();
  await hospitalCtx.close();

  // ---------------------------------------------------------------------------
  // STEP 8 — CLARITY: Handover Records -> select mission -> Save Note -> Submit Review -> reload
  // ---------------------------------------------------------------------------
  const clinicianCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const clinicianPage = await clinicianCtx.newPage();
  await signInViaUi(clinicianPage, 'clinician.s10x.012@demo.lifeline.test');
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const cQueueBtn = clinicianPage.getByRole('button', { name: new RegExp(missionCode, 'i') }).first();
  await expect(cQueueBtn).toBeVisible({ timeout: 20_000 });
  await cQueueBtn.click();

  const noteInput = clinicianPage.getByLabel('Team note');
  await noteInput.fill(uiNoteText);
  const notePromise = clinicianPage.waitForResponse(
    (res) => res.url().includes(`/clinicians/packets/${referralId}/notes`) && res.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Save Note' }).click();
  expect((await notePromise).status()).toBe(201);

  const reviewInput = clinicianPage.locator('textarea[placeholder="Enter review note…"]');
  await reviewInput.fill(uiReviewText);
  const reviewPromise = clinicianPage.waitForResponse(
    (res) => res.url().includes(`/clinicians/packets/${referralId}/review`) && res.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Submit Review' }).click();
  expect((await reviewPromise).status()).toBe(201);

  await clinicianPage.reload({ waitUntil: 'domcontentloaded' });
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const cReloadBtn = clinicianPage.getByRole('button', { name: new RegExp(missionCode, 'i') }).first();
  await expect(cReloadBtn).toBeVisible({ timeout: 20_000 });
  await cReloadBtn.click();
  await expect(clinicianPage.locator('body')).toContainText(uiNoteText, { timeout: 15_000 });
  await expect(clinicianPage.locator('body')).toContainText(uiReviewText, { timeout: 15_000 });
  await clinicianPage.close();
  await clinicianCtx.close();

  // ---------------------------------------------------------------------------
  // STEP 9 — SENTINEL: Audit Logs -> Trace Case -> verify all IDs & redaction
  // ---------------------------------------------------------------------------
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const adminPage = await adminCtx.newPage();
  await signInViaUi(adminPage, 'admin@demo.lifeline.test');
  await adminPage.getByRole('button', { name: /Audit Logs/i }).click();
  await adminPage.getByLabel('Mission code or UUID').fill(missionCode);
  const tlPromise = adminPage.waitForResponse(
    (res) => res.url().includes(`/admin/missions/${missionCode}/case-timeline`) && res.request().method() === 'GET'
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
  expect(tlJson.data.clinicalOversight.noteCount).toBeGreaterThanOrEqual(1);
  expect(tlJson.data.clinicalOversight.reviewCount).toBeGreaterThanOrEqual(1);
  expect(tlJson.data.clinicalOversight.contentRedacted).toBe(true);

  const adminBody = await adminPage.locator('body').innerText();
  expect(adminBody).toContain(missionCode);
  expect(adminBody).toContain('PAT-DEMO-001');
  expect(adminBody).toContain('Northgate General Hospital');
  expect(adminBody).toContain('HANDOVER_COMPLETED');
  expect(adminBody).not.toContain(uiNoteText);
  expect(adminBody).not.toContain(uiReviewText);
  expect(adminBody).not.toContain('Kiran Desai');
  await adminPage.screenshot({
    path: path.join(SCREENSHOT_DIR, `full-sentinel-${runId}.png`),
    fullPage: false,
  });

  console.log(
    '[UI_CLOSURE_FULL_6_WORKSPACE]',
    JSON.stringify({
      runId,
      crewEmail,
      assignedVehicleCode: tlJson.data.assignments[0]?.vehicle_code ?? assignedVehicleCode,
      patientProfileId: intakeJson.data.mission.patient_profile_id,
      patientRefCode: tlJson.data.mission.patientRefCode,
      emergencyRequestId: intakeJson.data.mission.emergency_request_id,
      missionId: tlJson.data.mission.id,
      missionCode: tlJson.data.mission.missionCode,
      referralId: tlJson.data.referrals[0]?.id ?? referralId,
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

test('Closure-3: Complete UI-assigned CM-2026-SYN-59B1DF purely via visible UI controls (RELAY -> VECTOR -> HAVEN -> RELAY -> HAVEN -> CLARITY -> SENTINEL)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const missionId = '0a728b3d-0834-4f19-804e-a0a9eb456f9e';
  const missionCode = 'CM-2026-SYN-59B1DF';
  const runId = `UI-59B1DF-${Date.now()}`;
  const uiNoteText = `SYNTHETIC UI-only note [${runId}]`;
  const uiReviewText = `SYNTHETIC UI-only review [${runId}]`;

  // 1. RELAY (AMB-TRI-07 / crew.exp07): Acknowledge -> En Route -> On Scene via visible UI buttons
  const crewCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const crewPage = await crewCtx.newPage();
  await signInViaUi(crewPage, 'crew.exp07@demo.lifeline.test');
  await expect(crewPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });

  const ackP = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/acknowledge`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Acknowledge Mission' }).click();
  expect((await ackP).status()).toBe(200);

  const enRouteP = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/transitions`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm En Route' }).click();
  expect((await enRouteP).status()).toBe(200);

  const onSceneP = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/transitions`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm On Scene' }).click();
  expect((await onSceneP).status()).toBe(200);

  await crewPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(crewPage.getByText(missionCode).first()).toBeVisible({ timeout: 20_000 });
  await expect(crewPage.getByRole('button', { name: 'Begin Transport' })).toBeVisible({ timeout: 15_000 });

  // 2. VECTOR: Hospitals tab -> Search Northgate -> Send Referral via visible UI
  const dispatcherCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dispatcherPage = await dispatcherCtx.newPage();
  await signInViaUi(dispatcherPage, 'dispatch.maya@demo.lifeline.test');
  await dispatcherPage.getByRole('button', { name: /^Hospitals$/i }).click();
  const refSelect = dispatcherPage
    .locator('select')
    .filter({ has: dispatcherPage.locator('option', { hasText: missionCode }) })
    .first();
  await expect(refSelect).toBeVisible({ timeout: 20_000 });
  const optVal = await refSelect.locator('option', { hasText: missionCode }).first().getAttribute('value');
  await refSelect.selectOption(optVal!);
  const hospSearch = dispatcherPage.getByRole('searchbox', { name: /Search hospital shortlist/i });
  await hospSearch.fill('Northgate General Hospital');
  const ngRow = dispatcherPage.locator('tr', { hasText: /Northgate General Hospital/i }).first();
  await expect(ngRow).toBeVisible({ timeout: 15_000 });
  const sendRefP = dispatcherPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/referrals`) && r.request().method() === 'POST'
  );
  await ngRow.getByRole('button', { name: /Send Referral/i }).click();
  const sendRefRes = await sendRefP;
  expect(sendRefRes.status()).toBe(201);
  const referralId = ((await sendRefRes.json()) as { data: { referral: { id: string } } }).data.referral.id;
  await dispatcherPage.close();
  await dispatcherCtx.close();

  // 3. HAVEN: ED & Incoming -> Accept -> Confirm Accept via visible UI
  const hospitalCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const hospitalPage = await hospitalCtx.newPage();
  await signInViaUi(hospitalPage, 'ed.northgate@demo.lifeline.test');
  await hospitalPage.getByRole('button', { name: /ED & Incoming/i }).click();
  const refCard = hospitalPage.getByTestId(`referral-card-${referralId}`);
  await expect(refCard).toBeVisible({ timeout: 20_000 });
  await refCard.getByRole('button', { name: 'Accept' }).click();
  await hospitalPage.locator('input[placeholder*="ED Bay" i]').fill(`${runId} ED Bay 1 [SYNTHETIC]`);
  const acceptP = hospitalPage.waitForResponse(
    (r) => r.url().includes(`/referrals/${referralId}/accept`) && r.request().method() === 'POST'
  );
  await hospitalPage.getByRole('button', { name: 'Confirm Accept' }).click();
  expect((await acceptP).status()).toBe(200);

  // 4. RELAY: Begin Transport -> Confirm Arrival -> Initiate Handover via visible UI
  await crewPage.reload({ waitUntil: 'domcontentloaded' });
  await expect(crewPage.getByRole('button', { name: 'Begin Transport' })).toBeVisible({ timeout: 20_000 });
  const transP = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/transitions`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Begin Transport' }).click();
  expect((await transP).status()).toBe(200);

  const arrP = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/arrival`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Confirm Arrival' }).click();
  expect((await arrP).status()).toBe(200);

  const initHoP = crewPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/handover/initiate`) && r.request().method() === 'POST'
  );
  await crewPage.getByRole('button', { name: 'Initiate Handover' }).click();
  expect((await initHoP).status()).toBe(201);
  await crewPage.close();
  await crewCtx.close();

  // 5. HAVEN: Patient Admissions -> Acknowledge Handover -> Complete Handover via visible UI
  await hospitalPage.getByRole('button', { name: /Patient Admissions/i }).click();
  const hoCard = hospitalPage
    .locator('div, article, section')
    .filter({ hasText: missionCode })
    .filter({ has: hospitalPage.getByRole('button', { name: /Acknowledge Handover/i }) })
    .last();
  await expect(hoCard).toBeVisible({ timeout: 20_000 });
  const ackHoP = hospitalPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/handover/acknowledge`) && r.request().method() === 'POST'
  );
  await hoCard.getByRole('button', { name: 'Acknowledge Handover' }).click();
  expect((await ackHoP).status()).toBe(200);

  const compHoP = hospitalPage.waitForResponse(
    (r) => r.url().includes(`/missions/${missionId}/handover/complete`) && r.request().method() === 'POST'
  );
  await hospitalPage.getByRole('button', { name: 'Complete Handover' }).first().click();
  expect((await compHoP).status()).toBe(200);
  await hospitalPage.screenshot({
    path: path.join(SCREENSHOT_DIR, `complete-haven-${runId}.png`),
    fullPage: false,
  });
  await hospitalPage.close();
  await hospitalCtx.close();

  // 6. CLARITY: Handover Records -> Save Note -> Submit Review -> Reload via visible UI
  const clinicianCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const clinicianPage = await clinicianCtx.newPage();
  await signInViaUi(clinicianPage, 'clinician.s10x.012@demo.lifeline.test');
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const cBtn = clinicianPage.getByRole('button', { name: new RegExp(missionCode, 'i') }).first();
  await expect(cBtn).toBeVisible({ timeout: 20_000 });
  await cBtn.click();

  await clinicianPage.getByLabel('Team note').fill(uiNoteText);
  const noteP = clinicianPage.waitForResponse(
    (r) => r.url().includes(`/clinicians/packets/${referralId}/notes`) && r.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Save Note' }).click();
  expect((await noteP).status()).toBe(201);

  await clinicianPage.locator('textarea[placeholder="Enter review note…"]').fill(uiReviewText);
  const revP = clinicianPage.waitForResponse(
    (r) => r.url().includes(`/clinicians/packets/${referralId}/review`) && r.request().method() === 'POST'
  );
  await clinicianPage.getByRole('button', { name: 'Submit Review' }).click();
  expect((await revP).status()).toBe(201);

  await clinicianPage.reload({ waitUntil: 'domcontentloaded' });
  await clinicianPage.getByRole('button', { name: /Handover Records/i }).click();
  const cReloadBtn = clinicianPage.getByRole('button', { name: new RegExp(missionCode, 'i') }).first();
  await expect(cReloadBtn).toBeVisible({ timeout: 20_000 });
  await cReloadBtn.click();
  await expect(clinicianPage.locator('body')).toContainText(uiNoteText, { timeout: 15_000 });
  await expect(clinicianPage.locator('body')).toContainText(uiReviewText, { timeout: 15_000 });
  await clinicianPage.close();
  await clinicianCtx.close();

  // 7. SENTINEL: Audit Logs -> Trace Case via visible UI + redaction check
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const adminPage = await adminCtx.newPage();
  await signInViaUi(adminPage, 'admin@demo.lifeline.test');
  await adminPage.getByRole('button', { name: /Audit Logs/i }).click();
  await adminPage.getByLabel('Mission code or UUID').fill(missionCode);
  const tlP = adminPage.waitForResponse(
    (r) => r.url().includes(`/admin/missions/${missionCode}/case-timeline`) && r.request().method() === 'GET'
  );
  await adminPage.getByRole('button', { name: 'Trace Case' }).click();
  const tlRes = await tlP;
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
  const body = await adminPage.locator('body').innerText();
  expect(body).toContain(missionCode);
  expect(body).toContain('PAT-DEMO-001');
  expect(body).toContain('AMB-TRI-07');
  expect(body).toContain('Northgate General Hospital');
  expect(body).toContain('HANDOVER_COMPLETED');
  expect(body).not.toContain(uiNoteText);
  expect(body).not.toContain(uiReviewText);
  expect(body).not.toContain('Kiran Desai');
  await adminPage.screenshot({
    path: path.join(SCREENSHOT_DIR, `complete-sentinel-${runId}.png`),
    fullPage: false,
  });

  console.log(
    '[UI_CLOSURE_59B1DF_COMPLETE]',
    JSON.stringify({
      runId,
      missionId: tlJson.data.mission.id,
      missionCode: tlJson.data.mission.missionCode,
      patientRefCode: tlJson.data.mission.patientRefCode,
      vehicleCode: tlJson.data.assignments[0]?.vehicle_code,
      referralId: tlJson.data.referrals[0]?.id,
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
