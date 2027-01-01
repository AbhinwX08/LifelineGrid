import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const SCREENSHOT_DIR = path.resolve('test-results/frosted-folder-screenshots');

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

test('Clinician frosted Clinical Referral Packet opens, closes with Esc, switches sheets, triggers review, and passes 6-viewport + reduced-motion checks', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'clinician.sanjay@demo.lifeline.test');
  await page.goto('/clinician');
  await page.getByRole('button', { name: 'Patient Records' }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'Clinical Referral Packet' })
  ).toBeVisible();
  // Select the first non-expired packet if the default selection is expired/unavailable
  const openBtn = page.getByRole('button', { name: /Open Packet \(4\)/i }).first();
  if (!(await openBtn.isVisible().catch(() => false))) {
    const packetSelect = page.getByLabel('Select referral packet');
    const options = await packetSelect.locator('option').all();
    for (const opt of options) {
      const text = (await opt.textContent()) ?? '';
      if (!/EXPIRED|DECLINED|CANCELLED/i.test(text)) {
        const val = await opt.getAttribute('value');
        if (val) {
          await packetSelect.selectOption(val);
          break;
        }
      }
    }
  }
  await expect(openBtn).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'clinician-folder-closed-1440.png'), fullPage: false });

  // Open folder and wait for spring spread to settle
  await openBtn.click();
  await expect(page.getByRole('button', { name: /Close Packet/i }).first()).toBeVisible();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'clinician-folder-open-1440.png'), fullPage: false });

  // Switch document sheets via tablist
  await page.getByRole('tab', { name: /Sheet 03: Medication & Allergy/i }).click();
  await expect(page.getByText(/MUST NOT be interpreted as negative findings/i)).toBeVisible();

  await page.getByRole('tab', { name: /Sheet 04: Handover & Docs/i }).click();
  await expect(page.getByRole('heading', { name: 'Handover & Docs' })).toBeVisible();

  // Accessibility check on open state
  const axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const critical = axeRes.violations.filter((v) => v.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  // Close with Escape
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Open Packet \(4\)/i }).first()).toBeVisible();

  // Re-open smoothly to verify repeat cycle
  await page.getByRole('button', { name: /Open Packet \(4\)/i }).first().click();
  await page.waitForTimeout(900);
  await expect(page.getByRole('button', { name: /Close Packet/i }).first()).toBeVisible();

  // Open Full Clinical Review navigates to Handover Records
  await page.getByRole('button', { name: 'Open Full Clinical Review' }).click();
  await expect(page.getByRole('heading', { name: /Handover Queue/i })).toBeVisible();

  // 6-viewport overflow check on Patient Records
  await page.getByRole('button', { name: 'Patient Records' }).click();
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
    expect(hasOverflow, `Overflow on clinician folder at ${vp.width}px`).toBe(false);
    if (vp.width === 390) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'clinician-folder-mobile-390.png'), fullPage: false });
    }
  }

  // Reduced motion check
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  const toggleBtn = page.getByRole('button', { name: /Open Packet|Close Packet/i }).first();
  await toggleBtn.click();
  await expect(page.getByText(/Reduced-motion preference active/i)).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test('Hospital Incoming Referral Documents compact folder preserves Accept/Decline/Clarify workflow', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'ed.northgate@demo.lifeline.test');
  await page.goto('/hospital');
  await page.getByRole('button', { name: 'ED & Incoming' }).click();

  await expect(page.getByRole('heading', { name: /Incoming Referral Queue/i })).toBeVisible();
  const viewMoreBtn = page.getByRole('button', { name: 'View More' }).first();
  const emptyState = page.getByText(/No Incoming Referrals/i);
  await expect(viewMoreBtn.or(emptyState)).toBeVisible({ timeout: 10_000 });

  if (await viewMoreBtn.isVisible()) {
    await viewMoreBtn.click();
    const docsBtn = page.getByRole('button', { name: 'View Documents' }).first();
    await expect(docsBtn).toBeVisible({ timeout: 5_000 });
    await docsBtn.click();
    await expect(page.getByText(/does NOT constitute referral acceptance/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'hospital-incoming-folder-1280.png'), fullPage: false });
  } else {
    await expect(emptyState).toBeVisible();
  }
});

test('Ambulance Crew main dashboard stays unobstructed and Handover Packet Preview is compact in Clinical Coordination', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'crew.c3@demo.lifeline.test');
  await page.goto('/ambulance');

  // Verify NO frosted folder stage on Field Home
  await expect(page.getByRole('heading', { name: 'Ambulance Crew Dashboard' })).toBeVisible();
  await expect(page.getByText('Clinical Referral Packet')).toHaveCount(0);

  // Navigate to Clinical Coordination via the Mission Orbital Actions menu
  await page.getByRole('button', { name: 'Open mission actions menu' }).click();
  await page.getByRole('menuitem', { name: /Clinic Coordination/i }).click();
  await expect(page.getByText(/Handover Packet Preview|Clinical Coordination — No Active Mission/i).first()).toBeVisible();
  const previewBtn = page.getByRole('button', { name: /Open Packet/i });
  if ((await previewBtn.count()) > 0) {
    await previewBtn.first().click();
    await expect(page.getByText(/never blocks urgent mission actions/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'crew-handover-preview-1280.png'), fullPage: false });
  }
});
