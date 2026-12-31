import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../frontend/src/services/http-client';
import { classifyFamilyStatusError } from '../../frontend/src/pages/FamilyStatusPage';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('Family Status safe error classification', () => {
  it('maps invalid/expired/revoked responses without echoing raw tokens', () => {
    const out = classifyFamilyStatusError(
      new ApiClientError(404, 'NOT_FOUND', 'Token raw_secret_123 not found')
    );
    expect(out.kind).toBe('invalid_token');
    expect(out.message).not.toContain('raw_secret_123');
    expect(out.title).toContain('could not be verified');
  });

  it('maps 429 rate-limit and 5xx/network errors distinctly', () => {
    expect(classifyFamilyStatusError(new ApiClientError(429, 'RATE_LIMITED', 'Slow down')).kind).toBe(
      'rate_limited'
    );
    expect(
      classifyFamilyStatusError(new ApiClientError(503, 'UNAVAILABLE', 'DB down')).kind
    ).toBe('service_unavailable');
    expect(classifyFamilyStatusError(new TypeError('Failed to fetch')).kind).toBe(
      'service_unavailable'
    );
  });

  it('replaces the raw missing-token error with a guided access view', () => {
    const src = read('frontend/src/pages/FamilyStatusPage.tsx');
    expect(src).not.toContain('Missing access token link.');
    expect(src).toContain('Open a Family Status Link');
    expect(src).toContain('/login?workspace=PATIENT');
  });
});

describe('Removed unwanted user-facing content sections', () => {
  it('removes Current Platform Limitations section and nav anchor from TrustPortalPage', () => {
    const trust = read('frontend/src/pages/TrustPortalPage.tsx');
    expect(trust).not.toContain('Current Platform Limitations');
    expect(trust).not.toContain('#limitations');
    expect(trust).not.toContain('PLATFORM_LIMITATIONS');
  });

  it('removes Design System link, route, and return-nav label while keeping design tokens intact', () => {
    const nav = read('frontend/src/components/public/public-nav.ts');
    const router = read('frontend/src/routes/AppRouter.tsx');
    const backNav = read('frontend/src/utils/safe-return-navigation.ts');
    expect(nav).not.toContain('/style-guide');
    expect(nav).not.toContain('Design System');
    expect(router).not.toContain('/style-guide');
    expect(router).not.toContain('StyleGuidePage');
    expect(backNav).not.toContain('/style-guide');
    expect(read('frontend/src/styles/tokens.css').length).toBeGreaterThan(100);
  });
});
