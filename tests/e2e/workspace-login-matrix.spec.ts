import { expect, test } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

interface WorkspaceMatrixCase {
  workspaceParam: 'PATIENT' | 'DISPATCHER' | 'AMBULANCE' | 'HOSPITAL' | 'CLINICIAN' | 'ADMIN';
  workspaceLabel: string;
  emailWithWhitespace: string;
  expectedEmail: string;
  expectedRoutePrefix: string;
  dashboardHeading: RegExp | string;
  signOutMenuButton?: RegExp;
  signOutAction: RegExp;
}

const MATRIX_CASES: WorkspaceMatrixCase[] = [
  {
    workspaceParam: 'PATIENT',
    workspaceLabel: 'Patient Workspace',
    emailWithWhitespace: '  patient.kiran@demo.lifeline.test  ',
    expectedEmail: 'patient.kiran@demo.lifeline.test',
    expectedRoutePrefix: '/patient',
    dashboardHeading: /Your Health\. Your Safety\./i,
    signOutAction: /logout/i,
  },
  {
    workspaceParam: 'DISPATCHER',
    workspaceLabel: 'Dispatcher Workspace',
    emailWithWhitespace: '  DISPATCH.MAYA@demo.lifeline.test  ',
    expectedEmail: 'dispatch.maya@demo.lifeline.test',
    expectedRoutePrefix: '/dispatcher',
    dashboardHeading: 'Emergency Operations Center',
    signOutMenuButton: /dispatcher profile menu/i,
    signOutAction: /sign out/i,
  },
  {
    workspaceParam: 'AMBULANCE',
    workspaceLabel: 'Ambulance Crew Workspace',
    emailWithWhitespace: '  crew.c3@demo.lifeline.test  ',
    expectedEmail: 'crew.c3@demo.lifeline.test',
    expectedRoutePrefix: '/ambulance',
    dashboardHeading: 'Ambulance Crew Dashboard',
    signOutMenuButton: /crew profile menu/i,
    signOutAction: /sign out/i,
  },
  {
    workspaceParam: 'HOSPITAL',
    workspaceLabel: 'Hospital Workspace',
    emailWithWhitespace: '  ed.northgate@demo.lifeline.test  ',
    expectedEmail: 'ed.northgate@demo.lifeline.test',
    expectedRoutePrefix: '/hospital',
    dashboardHeading: 'Emergency Occupancy',
    signOutMenuButton: /hospital profile menu/i,
    signOutAction: /sign out/i,
  },
  {
    workspaceParam: 'CLINICIAN',
    workspaceLabel: 'Clinician Workspace',
    emailWithWhitespace: '  clinician.sanjay@demo.lifeline.test  ',
    expectedEmail: 'clinician.sanjay@demo.lifeline.test',
    expectedRoutePrefix: '/clinician',
    dashboardHeading: 'Clinical Intelligence Workspace',
    signOutMenuButton: /clinician profile menu/i,
    signOutAction: /sign out/i,
  },
  {
    workspaceParam: 'ADMIN',
    workspaceLabel: 'Admin Workspace',
    emailWithWhitespace: '  admin@demo.lifeline.test  ',
    expectedEmail: 'admin@demo.lifeline.test',
    expectedRoutePrefix: '/admin',
    dashboardHeading: 'Command Centre',
    signOutMenuButton: /admin profile menu/i,
    signOutAction: /sign out/i,
  },
];

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
] as const;

test('Workspace Login Matrix: all 6 workspaces login, reload persistence, sign-out, and zero overflow', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 500 && res.url().includes('/api/')) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  for (const item of MATRIX_CASES) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/login?workspace=${item.workspaceParam}`);

    await expect(
      page.getByRole('heading', { name: `Sign in to your ${item.workspaceLabel}` })
    ).toBeVisible();

    // Check quick-fill button works cleanly
    const quickFillBtn = page.getByRole('button', {
      name: new RegExp(`Fill ${item.workspaceLabel} Demo Credentials`, 'i'),
    });
    await expect(quickFillBtn).toBeVisible();
    await quickFillBtn.click();
    await expect(page.locator('#email')).toHaveValue(item.expectedEmail);
    await expect(page.locator('#password')).toHaveValue(DEMO_PASSWORD);

    // Overwrite email with leading/trailing spaces & mixed case to verify trimming & normalization
    await page.locator('#email').fill(item.emailWithWhitespace);
    await page.locator('form button[type="submit"]').click();

    await page.waitForURL((url) => url.pathname.startsWith(item.expectedRoutePrefix), {
      timeout: 15_000,
    });
    await expect(page.getByText(item.dashboardHeading).first()).toBeVisible({ timeout: 12_000 });

    // Session persists cleanly across browser reload
    await page.reload();
    await page.waitForURL((url) => url.pathname.startsWith(item.expectedRoutePrefix), {
      timeout: 15_000,
    });
    await expect(page.getByText(item.dashboardHeading).first()).toBeVisible({ timeout: 12_000 });

    // Verify /api/v1/auth/me returns 200 for the restored authenticated session
    const meStatus = await page.evaluate(async () => {
      const res = await fetch('/api/v1/auth/me', { credentials: 'include' });
      return res.status;
    });
    expect(meStatus).toBe(200);

    // Readability metrics check at 1280px desktop
    const desktopBodySize = await page.evaluate(() =>
      Number.parseFloat(window.getComputedStyle(document.body).fontSize || '0')
    );
    expect(desktopBodySize).toBeGreaterThanOrEqual(15);

    // Verify all 6 viewports have no horizontal overflow
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `Overflow detected on ${item.expectedRoutePrefix} at ${vp.width}px`).toBe(
        false
      );
    }

    // Log out cleanly and verify /api/v1/auth/me returns 401 afterward
    await page.setViewportSize({ width: 1280, height: 800 });
    if (item.signOutMenuButton) {
      await page.getByRole('button', { name: item.signOutMenuButton }).click();
    }
    await page.getByRole('button', { name: item.signOutAction }).click();
    await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 10_000 });

    const postLogoutStatus = await page.evaluate(async () => {
      const res = await fetch('/api/v1/auth/me', { credentials: 'include' });
      return res.status;
    });
    expect(postLogoutStatus).toBe(401);
  }

  expect(pageErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});

test('Multi-role direct switch, wrong-workspace clarity, and readable error messages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  // 1. Multi-role user logging in from ?workspace=CLINICIAN lands straight in /clinician
  await page.goto('/login?workspace=CLINICIAN');
  await page.locator('#email').fill('multi.role@demo.lifeline.test');
  await page.locator('#password').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname.startsWith('/clinician'), { timeout: 15_000 });
  await expect(page.getByText('Clinical Intelligence Workspace').first()).toBeVisible();

  await page.getByRole('button', { name: /clinician profile menu/i }).click();
  await page.getByRole('button', { name: /sign out/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 10_000 });

  // 2. Wrong password returns friendly human-readable error
  await page.goto('/login?workspace=AMBULANCE');
  await page.locator('#email').fill('crew.c3@demo.lifeline.test');
  await page.locator('#password').fill('WrongPassword!999');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('alert')).toContainText('Email or password is incorrect.');

  // 3. Wrong workspace explains actual workspace and lets user continue there with one click
  await page.locator('#email').fill('hospital.admin@demo.lifeline.test');
  await page.locator('#password').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();

  const alert = page.getByRole('alert');
  await expect(alert).toContainText('This account is not authorized for the Ambulance Crew Workspace.');
  await expect(alert).toContainText('This account belongs to the Hospital Workspace.');

  await page.getByRole('button', { name: /Continue to Hospital Workspace/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/hospital'), { timeout: 15_000 });
  await expect(page.getByText('Emergency Occupancy').first()).toBeVisible();
});

test('Landing page and LoginPage remain overflow-free and readable across all 6 viewports', async ({
  page,
}) => {
  for (const route of ['/', '/login?workspace=AMBULANCE']) {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.goto(route);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `Overflow on ${route} at ${vp.width}px`).toBe(false);
    }
  }
});
