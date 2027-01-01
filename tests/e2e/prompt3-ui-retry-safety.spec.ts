import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

async function signInAsPatient(page: Page) {
  await page.goto('/login');
  const loginPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST'
  );
  await page.locator('input[type="email"]').fill('patient.kiran@demo.lifeline.test');
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  const res = await loginPromise;
  expect(res.status()).toBe(200);
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
}

test.describe('Prompt 3: UI Double-Click Prevention & Lost-Response Retry Safety', () => {
  test('1. disables submit button while in flight so rapid double-clicks dispatch only one POST', async ({
    page,
  }) => {
    await signInAsPatient(page);
    await page.goto('/intake');

    const label = `P3 UI Double-Click ${Date.now()}`;
    await page.locator('#intake-location').fill(label);
    await page.locator('#intake-landmark').fill('Near Demo Park Gate');
    await page.locator('input[type="checkbox"]').check();

    let postCount = 0;
    let firstKey = '';
    await page.route('**/api/v1/missions', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }
      postCount += 1;
      const body = route.request().postDataJSON() as { idempotencyKey?: string };
      firstKey = body.idempotencyKey ?? '';
      // Introduce a brief in-flight delay so a rapid second click hits the disabled state
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });

    const submitBtn = page.getByRole('button', { name: /Submit Coordination Request/i });
    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/missions') && res.request().method() === 'POST'
    );

    // Click once, immediately verify disabled + loading text, try a second click via force:true
    await submitBtn.click();
    await expect(page.getByRole('button', { name: /Submitting Request/i })).toBeDisabled();
    await page.getByRole('button', { name: /Submitting Request/i }).click({ force: true }).catch(() => {});

    const apiRes = await responsePromise;
    expect(apiRes.status()).toBe(201);
    const json = (await apiRes.json()) as { data: { mission: { id: string; mission_code: string } } };
    expect(postCount).toBe(1);
    expect(firstKey.startsWith('intake-')).toBe(true);

    // Confirmation visible with mission code
    const missionCode = json.data.mission.mission_code;
    await expect(page.getByText(missionCode)).toBeVisible({ timeout: 10_000 });

    // Reload Patient dashboard and verify persisted mission is shown after reload
    await page.goto('/patient');
    await expect(page.getByText(missionCode).first()).toBeVisible({ timeout: 10_000 });
  });

  test('2. lost-response after server commit reuses the same idempotencyKey and reconciles to one mission', async ({
    page,
  }) => {
    await signInAsPatient(page);
    await page.goto('/intake');

    const label = `P3 UI Lost-Response ${Date.now()}`;
    await page.locator('#intake-location').fill(label);
    await page.locator('#intake-landmark').fill('Near Demo Water Tank');
    await page.locator('input[type="checkbox"]').check();

    const capturedKeys: string[] = [];
    const capturedStatuses: number[] = [];
    const capturedMissionIds: string[] = [];
    let attempt = 0;

    await page.route('**/api/v1/missions', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }
      attempt += 1;
      const body = route.request().postDataJSON() as { idempotencyKey?: string };
      capturedKeys.push(body.idempotencyKey ?? '');

      // Always forward to the real backend so attempt 1 genuinely COMMITS in PostgreSQL 16!
      const backendRes = await route.fetch();
      capturedStatuses.push(backendRes.status());
      const json = (await backendRes.json()) as {
        data?: { deduplicated?: boolean; mission?: { id: string; mission_code: string } };
      };
      if (json.data?.mission?.id) {
        capturedMissionIds.push(json.data.mission.id);
      }

      if (attempt === 1) {
        // Simulate dropped network connection AFTER the backend committed!
        await route.abort('failed');
        return;
      }

      await route.fulfill({ response: backendRes });
    });

    // Attempt 1 commits server-side, client sees network failure
    await page.getByRole('button', { name: /Submit Coordination Request/i }).click();
    await expect(page.locator('[role="alert"]')).toBeVisible({ timeout: 10_000 });

    // Button re-enabled cleanly for user retry
    const retryBtn = page.getByRole('button', { name: /Submit Coordination Request/i });
    await expect(retryBtn).toBeEnabled();

    // Attempt 2 retries via visible UI button without changing form fields
    const retryPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/missions') && res.request().method() === 'POST'
    );
    await retryBtn.click();
    const retryRes = await retryPromise;
    expect(retryRes.status()).toBe(200);
    const retryJson = (await retryRes.json()) as {
      data: { deduplicated: boolean; mission: { id: string; mission_code: string } };
    };
    expect(retryJson.data.deduplicated).toBe(true);

    // Same idempotencyKey reused, first returned 201, retry returned 200, SAME mission UUID!
    expect(capturedKeys).toHaveLength(2);
    expect(capturedKeys[0]).toBe(capturedKeys[1]);
    expect(capturedStatuses).toEqual([201, 200]);
    expect(capturedMissionIds).toHaveLength(2);
    expect(capturedMissionIds[0]).toBe(capturedMissionIds[1]);

    // UI shows clean confirmation for the single persisted mission
    await expect(page.getByText(retryJson.data.mission.mission_code)).toBeVisible({ timeout: 10_000 });
  });
});
