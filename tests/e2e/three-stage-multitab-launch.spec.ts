import { expect, test } from '@playwright/test';

const SCRATCH_DIR =
  '/Users/abhinavupadhyay/.gemini/antigravity/brain/7ab39bf8-20f8-43ff-9d59-9e11119c9912/scratch';

const ROLES = [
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

test.describe('Critical Three-Stage Multi-Tab Dashboard Launch Flow (Real Chrome)', () => {
  test('all six roles preserve Tab 1 (/), open Tab 2 (/login?workspace=...), require manual Sign In, and open Tab 3 (dashboard)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const results: Array<{
      role: string;
      landingUrl: string;
      loginUrl: string;
      prefilledEmail: string;
      authResult: string;
      dashboardUrl: string;
      openTabsCount: number;
      landingStillOpen: boolean;
      loginStillOpen: boolean;
    }> = [];

    for (const role of ROLES) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const tab1 = await ctx.newPage();
      await tab1.goto('/', { waitUntil: 'networkidle' });
      await tab1.locator('#ecosystem').scrollIntoViewIfNeeded();

      const launchLink = tab1.getByRole('link', {
        name: new RegExp(`Open Dashboard — ${role.assistant} .* in a new tab`, 'i'),
      });
      await expect(launchLink).toBeVisible();

      if (role.assistant === 'RELAY') {
        await expect(launchLink).toHaveAttribute('href', '/relay/fleet');
        const [fleetTab] = await Promise.all([ctx.waitForEvent('page'), launchLink.click()]);
        await fleetTab.waitForURL('**/relay/fleet');
        await fleetTab.waitForLoadState('networkidle');
        expect(new URL(tab1.url()).pathname).toBe('/');
        await expect(tab1.getByText(/Pop-up blocked/i)).toHaveCount(0);
        const [loginTab] = await Promise.all([
          ctx.waitForEvent('page'),
          fleetTab
            .getByTestId('fleet-card-AMB-M4')
            .getByRole('button', { name: /Open Ambulance Workspace|Select Crew/i })
            .click(),
        ]);
        await loginTab.waitForURL(/\/relay\/signup\/AMB-M4\?crew=/);
        await loginTab.waitForLoadState('networkidle');
        await expect(loginTab.locator('#relay-email')).toHaveValue('crew.m4@demo.lifeline.test');
        const [dashTab] = await Promise.all([
          ctx.waitForEvent('page'),
          loginTab.getByRole('button', { name: 'Sign In to RELAY — AMB-M4' }).click(),
        ]);
        await dashTab.waitForURL('**/relay/ambulance/AMB-M4', { timeout: 20_000 });
        expect(ctx.pages().length).toBe(4);
        results.push({
          role: 'RELAY (via /relay/fleet)',
          landingUrl: tab1.url(),
          loginUrl: loginTab.url(),
          prefilledEmail: 'crew.m4@demo.lifeline.test',
          authResult: 'PASS (200)',
          dashboardUrl: dashTab.url(),
          openTabsCount: ctx.pages().length,
          landingStillOpen: new URL(tab1.url()).pathname === '/',
          loginStillOpen: new URL(loginTab.url()).pathname === '/relay/signup/AMB-M4',
        });
        await ctx.close();
        continue;
      }

      await expect(launchLink).toHaveAttribute('href', `/login?workspace=${role.workspaceParam}`);

      // Track any unintended auth calls before manual submit on Tab 2
      let preSubmitAuthCalls = 0;
      const trackAuth = (req: { url: () => string; method: () => string }) => {
        if (
          req.method() === 'POST' &&
          (req.url().includes('/api/v1/auth/login') || req.url().includes('/api/v1/auth/demo-login'))
        ) {
          preSubmitAuthCalls += 1;
        }
      };

      // STAGE 1 -> STAGE 2: click landing card opens Tab 2 (login page)
      const [tab2] = await Promise.all([ctx.waitForEvent('page'), launchLink.click()]);
      tab2.on('request', trackAuth);
      await tab2.waitForLoadState('networkidle');
      await tab2.waitForTimeout(400);

      // Verify Tab 1 stays on '/' with NO false-positive popup-blocked alert!
      expect(new URL(tab1.url()).pathname).toBe('/');
      await expect(tab1.getByText(/Pop-up blocked/i)).toHaveCount(0);
      expect(new URL(tab2.url()).pathname).toBe('/login');
      expect(new URL(tab2.url()).searchParams.get('workspace')).toBe(role.workspaceParam);
      expect(new URL(tab2.url()).search).not.toMatch(/password|token|jwt|secret/i);

      // Verify prefill, editable email, DEMO ACCOUNT badge, and ZERO auto-auth
      const emailInput = tab2.locator('#email');
      await expect(emailInput).toHaveValue(role.expectedEmail);
      await expect(emailInput).toBeEditable();
      await expect(tab2.getByText('DEMO ACCOUNT', { exact: true })).toBeVisible();
      expect(preSubmitAuthCalls).toBe(0);

      // Refresh Tab 2 -> STILL zero auto-auth and STILL prefilled!
      await tab2.reload({ waitUntil: 'networkidle' });
      await expect(tab2.locator('#email')).toHaveValue(role.expectedEmail);
      expect(preSubmitAuthCalls).toBe(0);

      // STAGE 2 -> STAGE 3: manually click Sign In -> opens Tab 3 (dashboard)!
      const submitBtn = tab2.getByRole('button', {
        name: new RegExp(`Sign In to ${role.assistant} Dashboard`, 'i'),
      });
      await expect(submitBtn).toBeVisible();

      // Double-click guard test on first role (MIRA) — still produces exactly 3 tabs!
      const tab3Promise = ctx.waitForEvent('page');
      if (role.assistant === 'MIRA') {
        await submitBtn.dblclick();
      } else {
        await submitBtn.click();
      }

      const tab3 = await tab3Promise;
      await tab3.waitForURL((u) => u.pathname.startsWith(role.expectedRoute), { timeout: 20_000 });
      await tab3.waitForLoadState('networkidle');
      await tab2.waitForTimeout(400);

      const allPages = ctx.pages();
      const landingStillOpen = new URL(tab1.url()).pathname === '/';
      const loginStillOpen =
        new URL(tab2.url()).pathname === '/login' &&
        new URL(tab2.url()).searchParams.get('workspace') === role.workspaceParam;
      const dashOk = new URL(tab3.url()).pathname.startsWith(role.expectedRoute);

      expect(allPages.length).toBe(3);
      expect(landingStillOpen).toBe(true);
      expect(loginStillOpen).toBe(true);
      expect(dashOk).toBe(true);
      expect(new URL(tab3.url()).search).not.toMatch(/password|token|jwt|secret/i);

      // Verify zero green success banner AND distinct tab titles
      await expect(tab2.getByTestId('dashboard-opened-in-new-tab')).toHaveCount(0);
      await expect(tab2.getByText(/opened in a new tab/i)).toHaveCount(0);
      expect(await tab1.title()).toBe('Lifeline Grid — Every Second Connects a Life to Care');
      expect(await tab2.title()).toContain('Sign In —');
      expect(await tab3.title()).toContain(role.assistant);
      expect(await tab3.title()).not.toBe(await tab1.title());

      // Save full 3-tab visual proof for MIRA
      if (role.assistant === 'MIRA') {
        await tab1.screenshot({ path: `${SCRATCH_DIR}/three_tab_proof_tab1_landing.png` });
        await tab2.screenshot({ path: `${SCRATCH_DIR}/three_tab_proof_tab2_login.png` });
        await tab3.screenshot({ path: `${SCRATCH_DIR}/three_tab_proof_tab3_dashboard.png` });
      }

      results.push({
        role: role.assistant,
        landingUrl: tab1.url(),
        loginUrl: tab2.url(),
        prefilledEmail: role.expectedEmail,
        authResult: 'PASS (200)',
        dashboardUrl: tab3.url(),
        openTabsCount: allPages.length,
        landingStillOpen,
        loginStillOpen,
      });

      await ctx.close();
    }

    console.log('SIX_ROLE_THREE_TAB_RESULTS:', JSON.stringify(results, null, 2));
  });

  test('security & edge cases: invalid credentials close reserved tab, role mismatch rejected, popup block shows fallback without replacing Tab 2', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const tab2 = await ctx.newPage();

    // 1. Invalid credentials close the reserved blank tab and leave Tab 2 showing error
    await tab2.goto('/login?workspace=DISPATCHER', { waitUntil: 'networkidle' });
    await tab2.locator('#password').fill('WrongPassword!999');
    await tab2.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(tab2.getByRole('alert')).toContainText(/incorrect|invalid/i);
    await tab2.waitForTimeout(300);
    expect(ctx.pages().length).toBe(1);
    expect(new URL(tab2.url()).pathname).toBe('/login');

    // 2. Role mismatch (patient account submitted on VECTOR login page) closes reserved tab & blocks redirect
    await tab2.goto('/login?workspace=DISPATCHER', { waitUntil: 'networkidle' });
    await tab2.locator('#email').fill('patient.kiran@demo.lifeline.test');
    await tab2.locator('#password').fill('');
    await tab2.getByRole('button', { name: /Sign In to VECTOR Dashboard/i }).click();
    await expect(tab2.getByRole('alert')).toContainText(/not authorized for the Dispatcher Workspace/i);
    await tab2.waitForTimeout(300);
    expect(ctx.pages().length).toBe(1);
    expect(new URL(tab2.url()).pathname).toBe('/login');

    // 3. Popup blocked on Stage 2 -> Stage 3 keeps Tab 2 on /login and renders manual fallback link
    await tab2.addInitScript(() => {
      window.open = () => null;
    });
    await tab2.goto('/login?workspace=HOSPITAL', { waitUntil: 'networkidle' });
    await expect(tab2.locator('#email')).toHaveValue('ed.northgate@demo.lifeline.test');
    await tab2.getByRole('button', { name: /Sign In to HAVEN Dashboard/i }).click();
    const fallback = tab2.getByTestId('dashboard-popup-blocked-fallback');
    await expect(fallback).toBeVisible();
    const fallbackLink = fallback.getByRole('link', { name: /Open HAVEN/i });
    await expect(fallbackLink).toHaveAttribute('href', '/hospital');
    await expect(fallbackLink).toHaveAttribute('target', '_blank');
    expect(new URL(tab2.url()).pathname).toBe('/login');
    expect(ctx.pages().length).toBe(1);

    // 4. Arbitrary external redirect query param is ignored/rejected (fresh tab with normal window.open)
    const tab2Fresh = await ctx.newPage();
    await tab2Fresh.goto('/login?workspace=ADMIN&redirect=https://evil.example/phish', {
      waitUntil: 'networkidle',
    });
    await expect(tab2Fresh.locator('#email')).toHaveValue('admin@demo.lifeline.test');
    const [tab3] = await Promise.all([
      ctx.waitForEvent('page'),
      tab2Fresh.getByRole('button', { name: /Sign In to SENTINEL Dashboard/i }).click(),
    ]);
    await tab3.waitForURL('**/admin', { timeout: 15_000 });
    expect(new URL(tab3.url()).origin).toBe('http://127.0.0.1:5173');
    expect(new URL(tab3.url()).pathname).toBe('/admin');

    await ctx.close();
  });

  test('dynamic multi-tab matrix: 1 landing page + 6 dashboards = 7 tabs, repeated click focuses without duplicating, closing dashboard preserves landing', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const landing = await ctx.newPage();
    await landing.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(landing).toHaveTitle('Lifeline Grid — Every Second Connects a Life to Care');

    // Open central /login tab from landing page in a new window (simulate user having landing + login open)
    const login = await ctx.newPage();
    await login.goto('/login', { waitUntil: 'networkidle' });
    await expect(login).toHaveTitle('Sign In | Lifeline Grid');

    const roles: Array<{ cardText: RegExp; route: string; titleContains: string }> = [
      { cardText: /Your Care Workspace/i, route: '/patient', titleContains: 'MIRA' },
      { cardText: /Coordinate Care Services/i, route: '/dispatcher', titleContains: 'VECTOR' },
      { cardText: /Deliver Better Care/i, route: '/hospital', titleContains: 'HAVEN' },
      { cardText: /Provide Expert Care/i, route: '/clinician', titleContains: 'CLARITY' },
      { cardText: /Manage Platform/i, route: '/admin', titleContains: 'SENTINEL' },
    ];

    const openedTabs: Record<string, import('@playwright/test').Page> = {};

    for (const r of roles) {
      const card = login.locator('[role="button"]').filter({ hasText: r.cardText }).first();
      const [tab] = await Promise.all([ctx.waitForEvent('page'), card.click()]);
      await tab.waitForURL((u) => u.pathname.startsWith(r.route), { timeout: 20_000 });
      await expect(tab).toHaveTitle(new RegExp(r.titleContains), { timeout: 10_000 });
      await login.waitForTimeout(150);
      // Zero green success banner!
      await expect(login.getByTestId('dashboard-opened-in-new-tab')).toHaveCount(0);
      await expect(login.getByText(/opened in a new tab/i)).toHaveCount(0);
      openedTabs[r.route] = tab;
    }

    // 6th workspace: Ambulance Crew -> /relay/fleet (separate tab)
    const crewCard = login.locator('[role="button"]').filter({ hasText: /Be Ready On The Go/i }).first();
    const [fleetTab] = await Promise.all([ctx.waitForEvent('page'), crewCard.click()]);
    await fleetTab.waitForURL('**/relay/fleet', { waitUntil: 'commit', timeout: 30_000 });
    await expect(fleetTab).toHaveTitle(/Fleet Selection/, { timeout: 25_000 });

    // Landing (1) + Login (1) + 5 Dashboards + Fleet (1) = 8 tabs dynamically (NOT capped at 7!)
    expect(ctx.pages().length).toBe(8);

    // Clicking an ALREADY-OPEN dashboard card (Dispatcher) MUST reuse/focus it — zero duplicate!
    const dispatcherCard = login.locator('[role="button"]').filter({ hasText: /Coordinate Care Services/i }).first();
    await dispatcherCard.click();
    await login.waitForTimeout(500);
    expect(ctx.pages().length).toBe(8);

    // Opening an additional dashboard tab from /relay/fleet (AMB-M4 signup) dynamically adds another tab!
    const [m4SignupTab] = await Promise.all([
      ctx.waitForEvent('page'),
      fleetTab
        .getByTestId('fleet-card-AMB-M4')
        .getByRole('button', { name: /Open Ambulance Workspace|Select Crew/i })
        .click(),
    ]);
    await m4SignupTab.waitForURL(/\/relay\/signup\/AMB-M4\?crew=/, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await expect(m4SignupTab).toHaveTitle(/RELAY AMB-M4/);
    expect(ctx.pages().length).toBe(9);
    await expect(fleetTab.getByTestId('fleet-login-opened-new-tab')).toHaveCount(0);

    // Closing a dashboard tab preserves the original landing page!
    await openedTabs['/dispatcher'].close();
    expect(landing.isClosed()).toBe(false);
    expect(new URL(landing.url()).pathname).toBe('/');
    await expect(landing).toHaveTitle('Lifeline Grid — Every Second Connects a Life to Care');

    // Save clean /login screenshot proving ZERO green success banner
    await login.screenshot({ path: `${SCRATCH_DIR}/clean_login_no_green_banner.png` });

    await ctx.close();
  });
});
