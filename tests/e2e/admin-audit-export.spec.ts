import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';
const BACKEND_ORIGIN = process.env['E2E_BACKEND_ORIGIN'] || 'http://localhost:4000';
const PREVIEW_ORIGIN = process.env['E2E_BASE_URL'] || 'http://localhost:4173';

async function signInAsAdmin(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('admin@demo.lifeline.test');
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Command Centre' })).toBeVisible();
  await page.getByRole('button', { name: 'Audit Logs' }).click();
  await expect(page.getByRole('heading', { name: 'Audit Log Investigation' })).toBeVisible();
}

test('unauthenticated export is rejected with 401 JSON on both backend and Vite preview proxy', async ({ request }) => {
  const directRes = await request.get(`${BACKEND_ORIGIN}/api/v1/admin/audit/export`);
  expect(directRes.status()).toBe(401);
  expect(directRes.headers()['content-type']).toContain('application/json');

  const proxiedRes = await request.get(`${PREVIEW_ORIGIN}/api/v1/admin/audit/export`);
  expect(proxiedRes.status()).toBe(401);
  expect(proxiedRes.headers()['content-type']).toContain('application/json');
  const body = await proxiedRes.json();
  expect(body.success).toBe(false);
});

test('split-origin Vite preview (:4173 -> :4000) downloads redacted CSV cleanly for authenticated Admin', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAsAdmin(page);

  const exportResponsePromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/admin/audit/export') && res.request().method() === 'GET'
  );
  const downloadPromise = page.waitForEvent('download');

  await page.getByRole('button', { name: /Export Redacted CSV/i }).click();

  const exportResponse = await exportResponsePromise;
  expect(exportResponse.status()).toBe(200);
  // http-client uses relative /api/v1 so HttpOnly auth/CSRF cookies stay first-party via the Vite preview proxy (:4173 -> :4000).
  expect(exportResponse.url()).toBe(`${PREVIEW_ORIGIN}/api/v1/admin/audit/export`);
  expect(exportResponse.headers()['content-type']).toContain('text/csv');
  expect(exportResponse.headers()['content-disposition']).toContain('lifeline-audit-redacted.csv');

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('lifeline-audit-redacted.csv');

  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const csvContent = fs.readFileSync(filePath!, 'utf-8');
  const lines = csvContent.trim().split('\n');
  expect(lines[0]).toBe(
    'id,event_timestamp,action,entity_type,entity_id,actor_role,organization_name,source,reason'
  );
  expect(lines.length).toBeGreaterThanOrEqual(2);
  expect(csvContent).not.toContain('password_hash');

  await expect(page.getByRole('status')).toContainText('Exported lifeline-audit-redacted.csv.');

  // Verify no horizontal overflow on Audit Logs view at 375px
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);

  expect(pageErrors).toEqual([]);
});

test('filtered export forwards action filter and handles 500, 403, network failure with retry', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAsAdmin(page);

  let downloadCount = 0;
  page.on('download', () => {
    downloadCount += 1;
  });

  // 1. Simulate HTTP 500
  await page.route('**/api/v1/admin/audit/export*', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'Internal failure' },
      }),
    })
  );
  await page.getByRole('button', { name: /Export Redacted CSV/i }).click();
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  expect(downloadCount).toBe(0);

  // 2. Simulate HTTP 403
  await page.unroute('**/api/v1/admin/audit/export*');
  await page.route('**/api/v1/admin/audit/export*', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Forbidden' },
      }),
    })
  );
  await page.getByRole('button', { name: /Export Redacted CSV/i }).click();
  await expect(page.getByRole('alert')).toContainText('not authorized');
  expect(downloadCount).toBe(0);

  // 3. Simulate network failure
  await page.unroute('**/api/v1/admin/audit/export*');
  await page.route('**/api/v1/admin/audit/export*', (route) => route.abort('failed'));
  await page.getByRole('button', { name: /Export Redacted CSV/i }).click();
  await expect(page.getByRole('alert')).toContainText('Network error');
  expect(downloadCount).toBe(0);

  // 4. Retry succeeds with action filter forwarded
  await page.unroute('**/api/v1/admin/audit/export*');
  const auditSection = page.locator('section', {
    has: page.getByRole('heading', { name: 'Audit Log Investigation' }),
  });
  await auditSection.getByRole('button', { name: 'Open search' }).click();
  await auditSection.getByPlaceholder(/Filter by action/i).fill('AUDIT_CSV_EXPORTED');
  const filteredResponsePromise = page.waitForResponse((res) =>
    res.url().includes('/api/v1/admin/audit/export?action=AUDIT_CSV_EXPORTED')
  );
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export Redacted CSV/i }).click();

  const filteredRes = await filteredResponsePromise;
  expect(filteredRes.status()).toBe(200);
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('lifeline-audit-redacted.csv');
  expect(downloadCount).toBe(1);
  await expect(page.getByRole('status')).toContainText('Exported lifeline-audit-redacted.csv.');
});
