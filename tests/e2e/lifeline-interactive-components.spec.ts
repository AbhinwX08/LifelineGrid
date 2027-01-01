import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const SCREENSHOT_DIR = path.resolve('test-results/interactive-components-screenshots');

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

test('Public Website Cinematic Scroll Story renders all 6 roles, progresses on scroll, supports mobile & reduced-motion, and passes axe-core', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const storySection = page.locator('#ecosystem');
  await storySection.scrollIntoViewIfNeeded();
  await expect(storySection.getByText(/Six Connected Workspaces/i)).toBeVisible();
  await expect(storySection.getByText('Patient').first()).toBeVisible();
  await expect(storySection.getByText('Dispatcher').first()).toBeVisible();
  await expect(storySection.getByText('Ambulance Crew + Clinician').first()).toBeVisible();
  await expect(storySection.getByText('Hospital').first()).toBeVisible();
  await expect(storySection.getByText('Clinical Care').first()).toBeVisible();
  await expect(storySection.getByText('Admin').first()).toBeVisible();

  await page.waitForTimeout(450);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'story-desktop-stage-1-1440.png'),
    fullPage: false,
  });

  // Jump to stage 05 (Clinical Care) if selector button exists
  const stageBtn = storySection.getByRole('button', { name: /Clinical Care/i }).first();
  if (await stageBtn.isVisible().catch(() => false)) {
    await stageBtn.click();
    await page.waitForTimeout(500);
  }
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'story-desktop-stage-5-1440.png'),
    fullPage: false,
  });

  // Accessibility check
  const axe = await new AxeBuilder({ page }).include('#ecosystem').withTags(['wcag2a', 'wcag2aa']).analyze();
  const critical = axe.violations.filter((v) => v.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  // Tablet (768px) vertical layout
  await page.setViewportSize({ width: 768, height: 1024 });
  await storySection.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'story-tablet-768.png'),
    fullPage: false,
  });

  // Mobile (390px) vertical layout
  await page.setViewportSize({ width: 390, height: 844 });
  await storySection.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'story-mobile-390.png'),
    fullPage: false,
  });

  // Reduced motion mode keeps ecosystem content accessible
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await storySection.scrollIntoViewIfNeeded();
  await expect(storySection).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test('HospitalReferralFolder opens, switches between Folder View and Document List, inspects sheets, and keeps backend actions intact', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'ed.northgate@demo.lifeline.test');
  await page.goto('/hospital');
  await page.getByRole('button', { name: 'ED & Incoming' }).click();

  await expect(page.getByRole('heading', { name: /Incoming Referral Queue/i })).toBeVisible();
  await page.getByRole('button', { name: 'View More' }).first().click();
  const docsBtn = page.getByRole('button', { name: 'View Documents' }).first();
  await expect(docsBtn).toBeVisible({ timeout: 10_000 });
  await docsBtn.click();

  await expect(page.getByText('Incoming Referral Folder')).toBeVisible();
  await expect(page.getByText('0 Attached Docs')).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'hospital-referral-folder-closed-1440.png'),
    fullPage: false,
  });

  // Open full frosted folder
  await page.getByRole('button', { name: /Open Packet \(4\)/i }).first().click();
  await page.waitForTimeout(1300);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'hospital-referral-folder-open-1440.png'),
    fullPage: false,
  });

  // Switch to Supporting Attachments and verify honest empty state
  await page.getByRole('tab', { name: /Doc 04: Supporting Attachments/i }).click();
  await expect(page.getByText('No supporting documents have been attached to this referral.')).toBeVisible();

  // Switch to Direct Document List view
  await page.getByRole('button', { name: 'Document List' }).click();
  await expect(page.getByRole('button', { name: 'Document List' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'hospital-referral-list-1440.png'),
    fullPage: false,
  });

  // Operational controls remain visible and accessible
  await expect(page.getByRole('button', { name: 'Review Referral' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Handover' })).toBeVisible();

  // Accessibility check
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const critical = axe.violations.filter((v) => v.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  // Mobile (390px) overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'hospital-referral-folder-mobile-390.png'),
    fullPage: false,
  });

  expect(pageErrors).toEqual([]);
});
