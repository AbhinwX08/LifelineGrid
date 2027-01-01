import { expect, test } from '@playwright/test';

const LAUNCH_CARDS = [
  {
    assistant: 'MIRA',
    workspaceParam: 'PATIENT',
    expectedEmail: 'patient.kiran@demo.lifeline.test',
    expectedRoute: '/patient',
  },
  {
    assistant: 'VECTOR',
    workspaceParam: 'DISPATCHER',
    expectedEmail: 'dispatch.maya@demo.lifeline.test',
    expectedRoute: '/dispatcher',
  },
  {
    assistant: 'RELAY',
    workspaceParam: 'AMBULANCE',
    expectedEmail: 'crew.c3@demo.lifeline.test',
    expectedRoute: '/ambulance',
  },
  {
    assistant: 'HAVEN',
    workspaceParam: 'HOSPITAL',
    expectedEmail: 'ed.northgate@demo.lifeline.test',
    expectedRoute: '/hospital',
  },
  {
    assistant: 'CLARITY',
    workspaceParam: 'CLINICIAN',
    expectedEmail: 'clinician.sanjay@demo.lifeline.test',
    expectedRoute: '/clinician',
  },
  {
    assistant: 'SENTINEL',
    workspaceParam: 'ADMIN',
    expectedEmail: 'admin@demo.lifeline.test',
    expectedRoute: '/admin',
  },
] as const;

test('Phase 1: all six landing cards stay persistent, open new tabs, prefill demo account without auto-submit, and redirect on manual sign-in', async ({
  context,
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('#ecosystem').scrollIntoViewIfNeeded();

  for (const card of LAUNCH_CARDS) {
    const link = page.getByRole('link', {
      name: new RegExp(`Open Dashboard — ${card.assistant} .* in a new tab`, 'i'),
    });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(link).toHaveAttribute('href', `/login?workspace=${card.workspaceParam}`);

    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      link.click(),
    ]);
    await popup.waitForLoadState('networkidle');

    // Original landing page MUST stay on '/' unchanged
    expect(new URL(page.url()).pathname).toBe('/');

    // URL must contain ONLY non-sensitive workspace param (zero password/token leaks)
    const popupUrl = new URL(popup.url());
    expect(popupUrl.pathname).toBe('/login');
    expect(popupUrl.searchParams.get('workspace')).toBe(card.workspaceParam);
    expect(popupUrl.search).not.toMatch(/password|token|jwt|secret/i);

    // Correct demo account prefilled & editable, DEMO ACCOUNT badge visible, NO auto-submit
    await expect(popup.getByText('DEMO ACCOUNT', { exact: true })).toBeVisible();
    const emailInput = popup.locator('#email');
    await expect(emailInput).toHaveValue(card.expectedEmail);
    await expect(emailInput).toBeEditable();
    await expect(popup).toHaveURL(/\/login\?workspace=/);

    // Manually click submit button to authenticate into the correct role dashboard
    const submitBtn = popup.getByRole('button', {
      name: new RegExp(`Sign In to ${card.assistant} Dashboard`, 'i'),
    });
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();
    await popup.waitForURL((u) => u.pathname.startsWith(card.expectedRoute), { timeout: 15_000 });
    expect(new URL(popup.url()).pathname).toBe(card.expectedRoute);

    await popup.close();
  }
});

test('Phase 1: popup blocker never silently navigates the landing page and shows an accessible fallback link', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('#ecosystem').scrollIntoViewIfNeeded();

  const miraLink = page.getByRole('link', {
    name: /Open Dashboard — MIRA .* in a new tab/i,
  });
  await miraLink.click();

  expect(new URL(page.url()).pathname).toBe('/');
  const alert = page.getByRole('alert').filter({ hasText: /Pop-up blocked/i });
  await expect(alert).toBeVisible();
  const fallback = alert.getByRole('link', { name: /open in a new tab/i });
  await expect(fallback).toHaveAttribute('href', '/login?workspace=PATIENT');
  await expect(fallback).toHaveAttribute('target', '_blank');
});
