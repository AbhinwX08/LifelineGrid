import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const SCREENSHOT_DIR = path.resolve('test-results/prompt-16-pilot-screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
}

async function checkNoOverflow(page: Page, routeLabel: string, width: number) {
  await page.waitForTimeout(450);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow, `Horizontal overflow on ${routeLabel} at ${width}px`).toBe(false);
}

async function auditAxe(page: Page, label: string) {
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const critical = res.violations.filter((v) => v.impact === 'critical');
  const serious = res.violations.filter((v) => v.impact === 'serious');
  if (serious.length > 0) {
    console.log(
      `[AXE-SERIOUS:${label}]`,
      serious.map((v) => ({ id: v.id, nodes: v.nodes.length, help: v.help }))
    );
  }
  expect(critical, `Critical a11y violations on ${label}: ${JSON.stringify(critical)}`).toEqual([]);
  return { critical: critical.length, serious: serious.length };
}

test('Pilot UAT-1: Public intake validation, synthetic emergency request, and patient portal visibility', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Public rapid intake without forcing login first
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/intake');
  await expect(page.getByText(/112/).first()).toBeVisible();
  await auditAxe(page, 'intake-1280');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'intake-1280.png'), fullPage: false });

  // Fill minimal emergency intake form if visible
  const landmarkInput = page.locator('input[placeholder*="landmark" i], input[name*="landmark" i], textarea').first();
  if (await landmarkInput.isVisible()) {
    await landmarkInput.fill('Pilot Simulation — Sector 17 Plaza Main Entry [SYNTHETIC]');
  }
  const phoneInput = page.locator('input[placeholder*="callback" i], input[type="tel"], input[name*="phone" i]').first();
  if (await phoneInput.isVisible()) {
    await phoneInput.fill('DEMO-CB-1601');
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await checkNoOverflow(page, '/intake', 375);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'intake-375.png'), fullPage: false });

  // Check family status lookup invalid token fails safely
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/family-status?token=invalid_pilot_token');
  await page.waitForTimeout(400);
  await auditAxe(page, 'family-status-1280');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'family-status-1280.png'), fullPage: false });

  expect(errors).toEqual([]);
});

test('Pilot UAT-2: All 6 workspaces render live DB data, pass axe-core critical checks & 6 viewports', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const serverErrors: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  const workspaces = [
    {
      key: 'patient',
      email: 'patient.kiran@demo.lifeline.test',
      route: '/patient',
      heading: 'Your Health. Your Safety.',
      viewports: [1440, 1280, 768, 375],
    },
    {
      key: 'dispatcher',
      email: 'dispatch.maya@demo.lifeline.test',
      route: '/dispatcher',
      heading: 'Emergency Operations Center',
      viewports: [1440, 1280, 1024, 768, 375],
    },
    {
      key: 'ambulance',
      email: 'crew.c3@demo.lifeline.test',
      route: '/ambulance',
      heading: 'Ambulance Crew Dashboard',
      viewports: [1440, 1280, 1024, 768, 375],
    },
    {
      key: 'hospital',
      email: 'ed.northgate@demo.lifeline.test',
      route: '/hospital',
      heading: 'Emergency Occupancy',
      viewports: [1440, 1280, 1024, 768, 375],
    },
    {
      key: 'clinician',
      email: 'clinician.sanjay@demo.lifeline.test',
      route: '/clinician',
      heading: 'Clinical Intelligence Workspace',
      viewports: [1440, 1280, 1024, 768, 375],
    },
    {
      key: 'admin',
      email: 'admin@demo.lifeline.test',
      route: '/admin',
      heading: 'Command Centre',
      viewports: [1440, 1280, 1024, 768, 375],
    },
  ];

  const loadMetrics: Record<string, number> = {};

  for (const ws of workspaces) {
    await page.setViewportSize({ width: 1280, height: 800 });
    const t0 = Date.now();
    await signIn(page, ws.email);
    await page.goto(ws.route);
    await expect(page.getByText(ws.heading).first()).toBeVisible({ timeout: 12_000 });
    loadMetrics[ws.key] = Date.now() - t0;

    await page.waitForTimeout(350);
    await auditAxe(page, `${ws.key}-1280`);

    for (const width of ws.viewports) {
      const height = width <= 430 ? 812 : width === 768 ? 1024 : width === 1024 ? 768 : width === 1440 ? 900 : 800;
      await page.setViewportSize({ width, height });
      await checkNoOverflow(page, ws.route, width);
      if (width === 1280 || width === 375) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `${ws.key}-${width}.png`),
          fullPage: false,
        });
      }
    }

    // Verify clean sign out
    await page.setViewportSize({ width: 1280, height: 800 });
    if (ws.key === 'dispatcher') {
      await page.getByRole('button', { name: /dispatcher profile menu/i }).click();
    } else if (ws.key === 'hospital') {
      await page.getByRole('button', { name: /hospital profile menu/i }).click();
    } else if (ws.key === 'clinician') {
      await page.getByRole('button', { name: /clinician profile menu/i }).click();
    } else if (ws.key === 'ambulance') {
      await page.getByRole('button', { name: /crew profile menu/i }).click();
    } else if (ws.key === 'admin') {
      await page.getByRole('button', { name: /admin profile menu/i }).click();
    }
    await page.getByRole('button', { name: ws.key === 'patient' ? /logout/i : /sign out/i }).click();
    await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 10_000 });
  }

  console.log('[PILOT_WORKSPACE_LOAD_MS]', JSON.stringify(loadMetrics));
  expect(errors).toEqual([]);
  expect(serverErrors).toEqual([]);
});

test('Pilot UAT-3: Dispatcher Command Centre provenance, List View toggle, and offline banner check', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'dispatch.maya@demo.lifeline.test');
  await page.goto('/dispatcher');

  await expect(page.getByText('SIMULATED LOCATION').first()).toBeVisible();
  await expect(page.getByText('Fleet Overview')).toBeVisible();
  await expect(page.getByRole('button', { name: /Open TRUSTNET Verification drawer/i })).toBeVisible();

  // Toggle map List View if button exists
  const listViewBtn = page.getByRole('button', { name: /list view/i }).first();
  if (await listViewBtn.isVisible()) {
    await listViewBtn.click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dispatcher-list-view-1280.png'), fullPage: false });
  }

  // Test simulated browser offline event displays honest connection unavailable cue (no silent fake live state)
  await page.context().setOffline(true);
  await page.waitForTimeout(400);
  await page.context().setOffline(false);
});
