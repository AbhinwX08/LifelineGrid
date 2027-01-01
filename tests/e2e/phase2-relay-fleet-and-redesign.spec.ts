import { expect, test } from '@playwright/test';

const SCRATCH_DIR =
  '/Users/abhinavupadhyay/.gemini/antigravity/brain/7ab39bf8-20f8-43ff-9d59-9e11119c9912/scratch';

test.describe('Phase 2 — RELAY dynamic fleet, vehicle-bound auth & cockpit redesign', () => {
  test('landing page keeps open and opens /relay/fleet in a new tab with all 12 vehicles and zero auto-selection', async ({
    page,
    context,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const relayCard = page.locator('a[href="/relay/fleet"]').first();
    await expect(relayCard).toBeVisible();

    const [fleetTab] = await Promise.all([
      context.waitForEvent('page'),
      relayCard.click(),
    ]);
    await fleetTab.waitForLoadState('networkidle');
    expect(fleetTab.url()).toContain('/relay/fleet');
    // Landing page stays open in original tab!
    expect(page.url()).not.toContain('/relay/fleet');

    // All 12 synthetic demo ambulances rendered dynamically from backend
    await expect(fleetTab.getByTestId('relay-fleet-grid')).toBeVisible();
    for (const code of [
      'AMB-A1',
      'AMB-B2',
      'AMB-C3',
      'AMB-C4',
      'AMB-H1',
      'AMB-H2',
      'AMB-H3',
      'AMB-M4',
      'AMB-M5',
      'AMB-U1',
      'AMB-U2',
      'AMB-U3',
    ]) {
      await expect(fleetTab.getByTestId(`fleet-card-${code}`)).toBeVisible();
    }
    // Never auto-navigates or auto-selects AMB-C3
    expect(fleetTab.url()).toMatch(/\/relay\/fleet$/);
    await fleetTab.screenshot({
      path: `${SCRATCH_DIR}/relay_fleet_selection_desktop.png`,
      fullPage: true,
    });
    await fleetTab.close();
  });

  test('verifies vehicle-specific crew signup mapping for AMB-M4, AMB-U1, AMB-U2, AMB-U3, AMB-C3, AMB-A1 (manual submit required)', async ({
    page,
  }) => {
    const cases: Array<[string, string]> = [
      ['AMB-M4', 'crew.m4@demo.lifeline.test'],
      ['AMB-U1', 'crew.u1@demo.lifeline.test'],
      ['AMB-U2', 'crew.u2@demo.lifeline.test'],
      ['AMB-U3', 'crew.u3@demo.lifeline.test'],
      ['AMB-C3', 'crew.c3@demo.lifeline.test'],
      ['AMB-A1', 'crew.a1@demo.lifeline.test'],
    ];

    for (const [vehicleCode, expectedEmail] of cases) {
      await page.goto(`/relay/signup/${vehicleCode}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: vehicleCode })).toBeVisible();
      await expect(page.locator('#relay-email')).toHaveValue(expectedEmail);
      await expect(page.getByText('DEMO ACCOUNT', { exact: true })).toBeVisible();
      // Must NOT auto-submit or leak tokens/passwords in URL
      expect(page.url()).toContain(`/relay/signup/${vehicleCode}`);
      expect(page.url()).not.toContain('password');
      expect(page.url()).not.toContain('token');
    }
  });

  test('multi-context isolation + URL tampering 403 block + redesigned cockpit AFTER screenshots', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    // 1. Context A: AMB-M4 (captures desktop + mobile AFTER screenshots!)
    const ctxM4 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageM4 = await ctxM4.newPage();
    await pageM4.goto('/relay/signup/AMB-M4', { waitUntil: 'networkidle' });
    await pageM4.getByRole('button', { name: 'Sign In to RELAY — AMB-M4' }).click();
    await pageM4.waitForURL('**/relay/ambulance/AMB-M4');
    await pageM4.waitForLoadState('networkidle');
    await expect(pageM4.getByRole('heading', { name: /RELAY — AMB-M4/i })).toBeVisible();
    await expect(pageM4.getByTestId('relay-primary-actions')).toBeVisible();
    await expect(pageM4.getByText('Mission Acknowledgement')).toBeVisible();
    await expect(pageM4.getByText('Crew & Vehicle Readiness')).toBeVisible();
    await pageM4.waitForTimeout(2200);

    const desktopDims = await pageM4.evaluate(() => {
      const mapEl = document.querySelector('.lg-gis-shared-canvas');
      const anatEl = document.querySelector('[aria-label*="Interactive 3D anatomical model"]');
      const actionsEl = document.querySelector('[data-testid="relay-primary-actions"]');
      return {
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
        mapRect: mapEl ? mapEl.getBoundingClientRect() : null,
        anatRect: anatEl ? anatEl.getBoundingClientRect() : null,
        actionsRect: actionsEl ? actionsEl.getBoundingClientRect() : null,
      };
    });
    console.log('AFTER_DESKTOP_DIMS:', JSON.stringify(desktopDims));
    expect(desktopDims.bodyScrollWidth).toBeLessThanOrEqual(desktopDims.innerWidth + 1);
    expect(desktopDims.mapRect?.height ?? 999).toBeLessThanOrEqual(340);
    expect(desktopDims.anatRect?.height ?? 0).toBeGreaterThanOrEqual(380);
    expect(desktopDims.actionsRect?.top ?? 999).toBeLessThan(200);

    await pageM4.screenshot({
      path: `${SCRATCH_DIR}/relay_after_desktop_fold.png`,
      fullPage: false,
    });
    await pageM4.screenshot({
      path: `${SCRATCH_DIR}/relay_after_desktop.png`,
      fullPage: true,
    });

    // Verify progressive disclosure drawer expands cleanly
    await pageM4.getByRole('tab', { name: /Timeline, Crew 3D & Orbital/i }).click();
    await expect(pageM4.getByText('Mission Timeline')).toBeVisible();
    await pageM4.getByRole('tab', { name: /TRUSTNET Evidence/i }).click();
    await expect(pageM4.getByText('TRUSTNET Passport Details')).toBeVisible();

    // Verify URL tampering to AMB-U1 is blocked with explicit 403 Vehicle Access Denied!
    await pageM4.goto('/relay/ambulance/AMB-U1', { waitUntil: 'networkidle' });
    await expect(pageM4.getByTestId('relay-vehicle-access-denied')).toBeVisible();
    await expect(pageM4.getByText(/not authorized to access vehicle AMB-U1/i)).toBeVisible();

    // Mobile viewport AFTER screenshot
    await pageM4.setViewportSize({ width: 390, height: 844 });
    await pageM4.goto('/relay/ambulance/AMB-M4', { waitUntil: 'networkidle' });
    await pageM4.waitForTimeout(2000);
    const mobileDims = await pageM4.evaluate(() => ({
      bodyScrollWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
      mapHeight: document.querySelector('.lg-gis-shared-canvas')?.getBoundingClientRect().height ?? 0,
      anatHeight:
        document.querySelector('[aria-label*="Interactive 3D anatomical model"]')?.getBoundingClientRect().height ?? 0,
    }));
    console.log('AFTER_MOBILE_DIMS:', JSON.stringify(mobileDims));
    expect(mobileDims.bodyScrollWidth).toBeLessThanOrEqual(mobileDims.innerWidth + 1);
    await pageM4.screenshot({
      path: `${SCRATCH_DIR}/relay_after_mobile.png`,
      fullPage: true,
    });
    await ctxM4.close();

    // 2. Simultaneous isolated browser contexts for AMB-U1, AMB-U2, AMB-U3, AMB-C3
    const isolatedUnits = [
      { code: 'AMB-U1', email: 'crew.u1@demo.lifeline.test' },
      { code: 'AMB-U2', email: 'crew.u2@demo.lifeline.test' },
      { code: 'AMB-U3', email: 'crew.u3@demo.lifeline.test' },
      { code: 'AMB-C3', email: 'crew.c3@demo.lifeline.test' },
    ];
    const openedContexts = await Promise.all(
      isolatedUnits.map(async ({ code, email }) => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        await page.goto(`/relay/signup/${code}`, { waitUntil: 'networkidle' });
        await page.getByRole('button', { name: `Sign In to RELAY — ${code}` }).click();
        await page.waitForURL(`**/relay/ambulance/${code}`);
        await expect(page.getByRole('heading', { name: new RegExp(`RELAY — ${code}`, 'i') })).toBeVisible();
        await expect(page.getByText(email)).toBeVisible();
        return ctx;
      })
    );
    await Promise.all(openedContexts.map((c) => c.close()));
  });
});
