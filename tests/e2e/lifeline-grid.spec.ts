import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const SCREENSHOT_DIR = path.resolve('test-results/prompt-13c-screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
}

test('Prompt 13C public website, dropdowns, 112/108, 6 viewports & axe-core checks', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  const serverErrors: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A Smarter');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Emergency');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Response Network');
  await expect(page.getByRole('link', { name: /Get Started/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Explore Features/i })).toBeVisible();
  await expect(page.getByText('Connected Coordination')).toBeVisible();
  await expect(page.getByText('Operational Visibility')).toBeVisible();
  await expect(page.getByText('Evidence-Based Trust')).toBeVisible();
  await expect(page.getByText('Call 112 (National)')).toBeVisible();
  await expect(page.getByText('Call 108 (Ambulance)')).toBeVisible();

  // Verify dropdown opens and closes via Escape
  await page.getByRole('button', { name: 'Solutions' }).click();
  await expect(page.getByRole('menuitem', { name: /TRUSTNET/i })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: /TRUSTNET/i })).toHaveCount(0);

  // Accessibility check on landing page
  const axeLanding = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const criticalLanding = axeLanding.violations.filter((v) => v.impact === 'critical');
  expect(criticalLanding, JSON.stringify(criticalLanding, null, 2)).toEqual([]);

  // Check all 6 viewports for horizontal overflow and capture key screenshots
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(250);
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasOverflow, `Horizontal overflow on / at ${vp.width}px`).toBe(false);
    if ([1440, 1280, 768, 375].includes(vp.width)) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `home-${vp.width}.png`),
        fullPage: false,
      });
    }
  }

  // Capture scrolled full-section view at 1280px via style guide + intake too
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/intake');
  await expect(page.getByText(/112/).first()).toBeVisible();
  await page.goto('/style-guide');
  await expect(page.getByText('Lifeline Grid — Visual Identity & Design System')).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});

test('unauthenticated protected route redirects cleanly to /login', async ({ page }) => {
  await page.goto('/dispatcher');
  await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 10_000 });
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
});

test('dispatcher Command Centre, charts, map & reload persistence remain intact', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'dispatch.maya@demo.lifeline.test');
  await page.goto('/dispatcher');

  await expect(page.getByText('Tricity Emergency Command Centre')).toBeVisible();
  await expect(page.getByText('Fleet Readiness Breakdown')).toBeVisible();
  await expect(page.getByText('Tricity Interactive Operations Map')).toBeVisible();
  await expect(page.getByText('SIMULATED LOCATION')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Tricity Emergency Command Centre')).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dispatcher-1280.png'), fullPage: false });
});

test('all remaining five workspaces authenticate cleanly', async ({ page }) => {
  const accounts = [
    { email: 'patient.kiran@demo.lifeline.test', route: '/patient', heading: 'Patient & Caller Portal' },
    { email: 'crew.c3@demo.lifeline.test', route: '/ambulance', heading: 'Ambulance & Crew Operations' },
    { email: 'ed.northgate@demo.lifeline.test', route: '/hospital', heading: 'Hospital Operations' },
    { email: 'clinician.sanjay@demo.lifeline.test', route: '/clinician', heading: 'Clinician Referral Workspace' },
    { email: 'admin@demo.lifeline.test', route: '/admin', heading: 'Platform Governance & Admin' },
  ];

  for (const acct of accounts) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, acct.email);
    await page.goto(acct.route);
    await expect(page.getByRole('heading', { name: acct.heading })).toBeVisible();
    await page.getByRole('button', { name: /sign out/i }).click();
    await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 10_000 });
  }
});
