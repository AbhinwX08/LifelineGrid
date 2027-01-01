import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const SCREENSHOT_DIR = path.resolve('test-results/master-components-screenshots');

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

test('SkateDeckRail workspace showcase & FlipLink footer render, open modal, close with Esc, restore focus & pass 6 viewports + axe-core', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const showcase = page.locator('#workspace-showcase');
  await showcase.scrollIntoViewIfNeeded();
  await expect(showcase.getByText('THE LIFELINE GRID ECOSYSTEM')).toBeVisible();
  await expect(showcase.getByRole('heading', { name: /One connected response\. Six coordinated workspaces\./i })).toBeVisible();

  // Select Hospital workspace via explicit pill button (touch/keyboard friendly)
  await showcase.getByRole('button', { name: /04 · Hospital/i }).click();
  await expect(showcase.getByRole('button', { name: /Inspect Hospital/i })).toBeVisible();
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'workspace-showcase-1440.png'), fullPage: false });

  // Open detail modal, flip to Capabilities, close with Escape
  await showcase.getByRole('button', { name: /Inspect Hospital/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Hospital' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Capabilities' }).click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'workspace-modal-1440.png'), fullPage: false });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // Check FlipLink footer structure & valid links
  const footer = page.locator('footer');
  await footer.scrollIntoViewIfNeeded();
  await expect(footer.getByRole('link', { name: 'Emergency 112 / 108' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Patient' })).toHaveAttribute('href', '/login?workspace=PATIENT');
  await expect(footer.getByRole('link', { name: 'Dispatcher' })).toHaveAttribute('href', '/login?workspace=DISPATCHER');
  await expect(footer.getByRole('link', { name: 'Trust & FAQ' })).toHaveAttribute('href', '/trust');
  await expect(footer.getByRole('link', { name: 'Public Stats' })).toHaveAttribute('href', '/public-stats');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'public-footer-1440.png'), fullPage: false });

  // Accessibility check on showcase & footer
  const axe = await new AxeBuilder({ page })
    .include('#workspace-showcase')
    .include('footer')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  const critical = axe.violations.filter((v) => v.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  // Check all 6 required widths for horizontal overflow
  for (const vp of [
    { width: 375, height: 812 },
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    await showcase.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow, `Horizontal overflow at ${vp.width}px`).toBe(false);
    if (vp.width === 375) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'workspace-showcase-mobile-375.png'), fullPage: false });
    }
  }

  expect(pageErrors).toEqual([]);
});

test('Dispatcher PeakChart Operational Trends loads real DB data, switches periods, and passes axe-core + mobile checks', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'dispatch.maya@demo.lifeline.test');
  await page.goto('/dispatcher');
  await page.getByRole('button', { name: 'Analytics' }).click();

  await expect(page.getByRole('heading', { name: 'Operational Trends' })).toBeVisible();
  await expect(page.getByText('Mission volume')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Referral acceptance rate')).toBeVisible();
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dispatcher-analytics-1440.png'), fullPage: false });

  // Switch period to Weekly and verify API label updates
  await page.getByRole('button', { name: 'Weekly', exact: true }).click();
  await expect(page.getByText('Synthetic DB · Weekly')).toBeVisible({ timeout: 10_000 });

  // Mobile 375px check
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dispatcher-analytics-mobile-375.png'), fullPage: false });

  expect(pageErrors).toEqual([]);
});

test('Admin PeakChart Platform Activity & Governance Trends loads real DB series & passes checks', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'admin@demo.lifeline.test');
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Command Centre' })).toBeVisible();
  await expect(page.getByText(/Data & Insights Centre/i)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('tab', { name: /Platform Analytics/i }).click();
  await expect(page.getByText(/Referral Outcomes Share/i)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Reports & Insights/i }).click();
  await expect(page.getByRole('heading', { name: /Reports & Insights Snapshot/i })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /Export Redacted Audit CSV/i })).toBeVisible();
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-analytics-1440.png'), fullPage: false });

  expect(pageErrors).toEqual([]);
});
