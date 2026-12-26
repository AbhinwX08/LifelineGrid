import { expect, test } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

const WORKSPACES = [
  { param: 'PATIENT', label: 'Patient Workspace', linkName: 'Patient' },
  { param: 'DISPATCHER', label: 'Dispatcher Workspace', linkName: 'Dispatcher' },
  { param: 'AMBULANCE', label: 'Ambulance Crew Workspace', linkName: 'Ambulance Crew' },
  { param: 'HOSPITAL', label: 'Hospital Workspace', linkName: 'Hospital' },
  { param: 'CLINICIAN', label: 'Clinician Workspace', linkName: 'Clinician' },
  { param: 'ADMIN', label: 'Admin Workspace', linkName: 'Admin' },
] as const;

test('landing page workspace links carry canonical workspace query params into contextual LoginPage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  const footer = page.locator('footer');
  await footer.scrollIntoViewIfNeeded();

  for (const ws of WORKSPACES) {
    const link = footer.getByRole('link', { name: ws.linkName, exact: true });
    await expect(link).toHaveAttribute('href', `/login?workspace=${ws.param}`);
  }

  // Click Clinician workspace entry from landing page footer and verify reload preserves context
  await footer.getByRole('link', { name: 'Clinician', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?workspace=CLINICIAN$/);
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Clinician Workspace' })
  ).toBeVisible();
  await expect(page.getByRole('note', { name: 'Selected workspace context' })).toContainText(
    'You selected the Clinician Workspace'
  );

  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Clinician Workspace' })
  ).toBeVisible();
});

test('direct URLs cover all six workspaces, normalization, invalid fallback, and mobile layout', async ({ page }) => {
  // Generic /login
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in to Lifeline Grid' })).toBeVisible();
  await expect(page.getByRole('note', { name: 'Selected workspace context' })).toHaveCount(0);

  // All six canonical workspace URLs
  for (const ws of WORKSPACES) {
    await page.goto(`/login?workspace=${ws.param}`);
    await expect(page.getByRole('heading', { name: `Sign in to your ${ws.label}` })).toBeVisible();
    await expect(page.getByRole('note', { name: 'Selected workspace context' })).toContainText(
      `You selected the ${ws.label}`
    );
  }

  // Case / whitespace normalization
  await page.goto('/login?workspace=%20hospital%20');
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Hospital Workspace' })
  ).toBeVisible();

  // Repeated query parameter is handled deterministically (first wins)
  await page.goto('/login?workspace=PATIENT&workspace=ADMIN');
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Patient Workspace' })
  ).toBeVisible();

  // Alias normalization for AMBULANCE_CREW -> Ambulance Crew Workspace
  await page.goto('/login?workspace=AMBULANCE_CREW');
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Ambulance Crew Workspace' })
  ).toBeVisible();

  // Invalid / empty / non-canonical values fall back safely to generic login
  for (const query of ['?workspace=', '?workspace=UNKNOWN', '?workspace=INVALID_WS', '?workspace=https://evil.test']) {
    await page.goto(`/login${query}`);
    await expect(page.getByRole('heading', { name: 'Sign in to Lifeline Grid' })).toBeVisible();
    await expect(page.getByRole('note', { name: 'Selected workspace context' })).toHaveCount(0);
  }

  // Mobile 375px overflow check
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/login?workspace=CLINICIAN');
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Clinician Workspace' })
  ).toBeVisible();
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(hasOverflow).toBe(false);
});

test('auth failure, matching role login, and mismatched workspace guard all enforce server RBAC', async ({ page }) => {
  // 1. Auth failure still displays error alert cleanly
  await page.goto('/login?workspace=CLINICIAN');
  await page.locator('input[type="email"]').fill('clinician.sanjay@demo.lifeline.test');
  await page.locator('input[type="password"]').fill('WrongPassword!999');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login\?workspace=CLINICIAN$/);

  // 2. Matching Clinician login routes straight to /clinician
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/clinician'), { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Clinical Intelligence Workspace' })).toBeVisible();

  // Sign out
  await page.getByRole('button', { name: /clinician profile menu/i }).click();
  await page.getByRole('button', { name: /sign out/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 10_000 });

  // 3. Mismatched workspace hint: Patient tries /login?workspace=ADMIN
  await page.goto('/login?workspace=ADMIN');
  await expect(
    page.getByRole('heading', { name: 'Sign in to your Admin Workspace' })
  ).toBeVisible();
  await page.locator('input[type="email"]').fill('patient.kiran@demo.lifeline.test');
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();

  await expect(page.getByRole('alert')).toContainText(
    'This account is not authorized for the Admin Workspace.'
  );
  expect(page.url()).not.toContain('/admin');

  // Direct navigation to /admin is still blocked by ProtectedRoute
  await page.goto('/admin');
  await page.waitForURL((url) => url.pathname.startsWith('/access-denied'), { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();

  // Authorized Patient workspace remains accessible
  await page.goto('/login?workspace=PATIENT');
  await page.locator('input[type="email"]').fill('patient.kiran@demo.lifeline.test');
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/patient'), { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /Your Health\. Your Safety\./i })).toBeVisible();
});
