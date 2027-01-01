import { expect, test } from '@playwright/test';

const SCRATCH_DIR =
  '/Users/abhinavupadhyay/.gemini/antigravity/brain/7ab39bf8-20f8-43ff-9d59-9e11119c9912/scratch';

const ALL_12_VEHICLES: ReadonlyArray<[string, string]> = [
  ['AMB-A1', 'crew.a1@demo.lifeline.test'],
  ['AMB-B2', 'crew.b2@demo.lifeline.test'],
  ['AMB-C3', 'crew.c3@demo.lifeline.test'],
  ['AMB-C4', 'crew.c4@demo.lifeline.test'],
  ['AMB-H1', 'ops.horizon@demo.lifeline.test'],
  ['AMB-H2', 'crew.h2@demo.lifeline.test'],
  ['AMB-H3', 'crew.h3@demo.lifeline.test'],
  ['AMB-M4', 'crew.m4@demo.lifeline.test'],
  ['AMB-M5', 'crew.m5@demo.lifeline.test'],
  ['AMB-U1', 'crew.u1@demo.lifeline.test'],
  ['AMB-U2', 'crew.u2@demo.lifeline.test'],
  ['AMB-U3', 'crew.u3@demo.lifeline.test'],
];

test.describe('RELAY Fleet Selection Integrated With Verified Multi-Tab Launch Flow', () => {
  test('tests all 12 configured ambulances, preserves Tab 1 (/) & Tab 2 (/relay/fleet), opens login & cockpit in new tabs', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const tab1 = await ctx.newPage();

    // Tab 1: Original Landing Page
    await tab1.goto('/', { waitUntil: 'networkidle' });
    await tab1.locator('#ecosystem').scrollIntoViewIfNeeded();
    const relayCard = tab1.getByRole('link', { name: /Open Dashboard — RELAY .* in a new tab/i });
    await expect(relayCard).toHaveAttribute('href', '/relay/fleet');

    // Click RELAY -> opens Tab 2 (/relay/fleet)
    const [tab2] = await Promise.all([ctx.waitForEvent('page'), relayCard.click()]);
    await tab2.waitForLoadState('networkidle');
    expect(new URL(tab1.url()).pathname).toBe('/');
    await expect(tab1.getByText(/Pop-up blocked/i)).toHaveCount(0);
    expect(new URL(tab2.url()).pathname).toBe('/relay/fleet');
    await expect(tab2.getByTestId('relay-fleet-grid')).toBeVisible();

    // Fetch authoritative backend fleet to cross-verify subcard counts dynamically
    const apiRes = await tab2.evaluate(async () => {
      const r = await fetch('/api/v1/fleet/relay/vehicles');
      return r.json();
    });
    const backendVehicles = apiRes.data.vehicles as Array<{
      vehicleCode: string;
      crewCount: number;
      crewOptions: Array<{ crewMemberId: string; email: string }>;
    }>;
    expect(backendVehicles.length).toBe(12);

    // Verify ALL 12 vehicles: subcard count matches backend, clicking Select Crew opens a NEW tab while Tab 1 & Tab 2 stay intact!
    for (const [code, expectedEmail] of ALL_12_VEHICLES) {
      const bv = backendVehicles.find((v) => v.vehicleCode === code)!;
      const card = tab2.getByTestId(`fleet-card-${code}`);
      await expect(card).toBeVisible();
      await expect(tab2.getByTestId(`crew-count-${code}`)).toContainText(
        new RegExp(`${bv.crewCount}\\s+Crew Option`, 'i')
      );

      const [loginTab] = await Promise.all([
        ctx.waitForEvent('page'),
        card.getByRole('button', { name: /Open Ambulance Workspace|Select Crew/i }).click(),
      ]);
      await loginTab.waitForURL(new RegExp(`/relay/signup/${code}\\?crew=`));
      await loginTab.waitForLoadState('networkidle');

      // Tab 1 & Tab 2 remain completely intact with zero green success banner and zero popup warnings!
      expect(new URL(tab1.url()).pathname).toBe('/');
      expect(new URL(tab2.url()).pathname).toBe('/relay/fleet');
      await expect(tab2.getByTestId('fleet-login-opened-new-tab')).toHaveCount(0);
      await expect(tab2.getByText(/opened in a new tab/i)).toHaveCount(0);
      await expect(loginTab.locator('#relay-email')).toHaveValue(expectedEmail);
      await expect(loginTab.getByText('DEMO ACCOUNT', { exact: true })).toBeVisible();
      expect(loginTab.url()).not.toContain('password');
      expect(loginTab.url()).not.toContain('token');

      if (code === 'AMB-M4') {
        // Save proof screenshots across ALL tabs for AMB-M4!
        await tab1.screenshot({ path: `${SCRATCH_DIR}/int_relay_tab1_landing.png` });
        await tab2.screenshot({ path: `${SCRATCH_DIR}/int_relay_tab2_fleet.png` });
        await loginTab.screenshot({ path: `${SCRATCH_DIR}/int_relay_tab3_login.png` });

        // Manual Sign In on loginTab opens the authenticated dashboard in a NEW tab!
        const [dashTab] = await Promise.all([
          ctx.waitForEvent('page'),
          loginTab.getByRole('button', { name: 'Sign In to RELAY — AMB-M4' }).click(),
        ]);
        await dashTab.waitForURL('**/relay/ambulance/AMB-M4', { timeout: 20_000 });
        await dashTab.waitForLoadState('networkidle');
        await expect(dashTab.getByRole('heading', { name: /RELAY — AMB-M4/i })).toBeVisible();
        await dashTab.waitForTimeout(1400);

        // ALL tabs remain open simultaneously!
        expect(ctx.pages().length).toBe(4);
        expect(new URL(tab1.url()).pathname).toBe('/');
        expect(new URL(tab2.url()).pathname).toBe('/relay/fleet');
        expect(new URL(loginTab.url()).pathname).toBe('/relay/signup/AMB-M4');
        expect(new URL(dashTab.url()).pathname).toBe('/relay/ambulance/AMB-M4');
        await expect(loginTab.getByTestId('relay-dashboard-opened-new-tab')).toHaveCount(0);
        await expect(loginTab.getByText(/opened in a new tab/i)).toHaveCount(0);
        expect(await tab1.title()).toBe('Lifeline Grid — Every Second Connects a Life to Care');
        expect(await tab2.title()).toBe('RELAY — Fleet Selection | Lifeline Grid');
        expect(await loginTab.title()).toBe('Sign In — RELAY AMB-M4 | Lifeline Grid');
        expect(await dashTab.title()).toBe('RELAY — AMB-M4 Dashboard | Lifeline Grid');

        await dashTab.screenshot({ path: `${SCRATCH_DIR}/int_relay_tab4_cockpit.png` });

        // URL tampering to AMB-U1 blocked with 403 VEHICLE_ACCESS_DENIED
        await dashTab.goto('/relay/ambulance/AMB-U1', { waitUntil: 'networkidle' });
        await expect(dashTab.getByTestId('relay-vehicle-access-denied')).toBeVisible();
        await dashTab.close();
      }

      await loginTab.close();
    }

    await ctx.close();
  });

  test('wrong crew mapping, wrong credentials, and popup blocking on fleet & signup tabs all fail safely', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1. Wrong crew selection (AMB-M4 crewMemberId on AMB-U1 URL)
    const fleetJson = await (await fetch('http://127.0.0.1:4000/api/v1/fleet/relay/vehicles')).json();
    const m4CrewId = fleetJson.data.vehicles.find(
      (v: { vehicleCode: string }) => v.vehicleCode === 'AMB-M4'
    ).crewOptions[0].crewMemberId;
    await page.goto(`/relay/signup/AMB-U1?crew=${m4CrewId}`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('alert')).toContainText(/not associated with ambulance AMB-U1/i);

    // 2. Wrong password closes reserved blank tab and keeps login tab open with error
    await page.goto('/relay/signup/AMB-U1', { waitUntil: 'networkidle' });
    await page.locator('#relay-password').fill('WrongPassword!999');
    await page.getByRole('button', { name: 'Sign In to RELAY — AMB-U1' }).click();
    await expect(page.getByRole('alert')).toContainText(/invalid|incorrect/i);
    expect(ctx.pages().length).toBe(1);
    expect(new URL(page.url()).pathname).toBe('/relay/signup/AMB-U1');

    // 3. Popup blocked on /relay/fleet keeps /relay/fleet open with manual fallback link
    const blockedFleet = await ctx.newPage();
    await blockedFleet.addInitScript(() => {
      window.open = () => null;
    });
    await blockedFleet.goto('/relay/fleet', { waitUntil: 'networkidle' });
    await blockedFleet
      .getByTestId('fleet-card-AMB-U2')
      .getByRole('button', { name: /Open Ambulance Workspace|Select Crew/i })
      .click();
    const fleetFallback = blockedFleet.getByTestId('fleet-login-popup-blocked');
    await expect(fleetFallback).toBeVisible();
    await expect(fleetFallback.getByRole('link', { name: /Open AMB-U2 Login/i })).toHaveAttribute(
      'target',
      '_blank'
    );
    expect(new URL(blockedFleet.url()).pathname).toBe('/relay/fleet');

    // 4. Popup blocked on /relay/signup/AMB-U2 keeps login tab open with manual fallback link
    const blockedSignup = await ctx.newPage();
    await blockedSignup.addInitScript(() => {
      window.open = () => null;
    });
    await blockedSignup.goto('/relay/signup/AMB-U2', { waitUntil: 'networkidle' });
    await blockedSignup.getByRole('button', { name: 'Sign In to RELAY — AMB-U2' }).click();
    const signupFallback = blockedSignup.getByTestId('relay-popup-blocked-fallback');
    await expect(signupFallback).toBeVisible();
    await expect(signupFallback.getByRole('link', { name: /Open AMB-U2 Cockpit/i })).toHaveAttribute(
      'href',
      '/relay/ambulance/AMB-U2'
    );
    expect(new URL(blockedSignup.url()).pathname).toBe('/relay/signup/AMB-U2');

    await ctx.close();
  });
});
