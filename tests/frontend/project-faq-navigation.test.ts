import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRUST_RETURN_LABEL,
  DEFAULT_TRUST_RETURN_TO,
  resolveSafeReturnTarget,
} from '../../frontend/src/utils/safe-return-navigation';

describe('Project FAQ / Trust Portal safe back-navigation (Prompt 7.1)', () => {
  it('falls back safely to / on missing, null, or non-object state', () => {
    for (const raw of [undefined, null, '', 'invalid', 123, {}]) {
      expect(resolveSafeReturnTarget(raw)).toEqual({
        to: DEFAULT_TRUST_RETURN_TO,
        label: DEFAULT_TRUST_RETURN_LABEL,
        isContextual: false,
      });
    }
  });

  it('preserves valid internal return paths and section hashes with accurate labels', () => {
    expect(resolveSafeReturnTarget({ from: '/#contact' })).toEqual({
      to: '/#contact',
      label: 'Back to Lifeline Grid',
      isContextual: true,
    });
    expect(resolveSafeReturnTarget({ from: '/public-stats' })).toEqual({
      to: '/public-stats',
      label: 'Back to Public Stats',
      isContextual: true,
    });
    expect(resolveSafeReturnTarget({ from: '/family-status' })).toEqual({
      to: '/family-status',
      label: 'Back to Family Status',
      isContextual: true,
    });
    expect(resolveSafeReturnTarget({ from: '/intake' })).toEqual({
      to: '/intake',
      label: 'Back to Emergency Intake',
      isContextual: true,
    });
  });

  it('blocks external URLs, protocol-relative paths, backslashes, self-loops, and unknown paths', () => {
    for (const bad of [
      'https://evil.example/phish',
      'http://evil.example',
      '//evil.example',
      'javascript:alert(1)',
      '/\\evil.example',
      '/trust',
      '/trust#faq',
      '/unknown-internal-path',
      '/#bad<script>',
    ]) {
      const res = resolveSafeReturnTarget({ from: bad });
      if (bad === '/#bad<script>') {
        expect(res.to).toBe('/');
      } else {
        expect(res).toEqual({
          to: DEFAULT_TRUST_RETURN_TO,
          label: DEFAULT_TRUST_RETURN_LABEL,
          isContextual: false,
        });
      }
    }
  });
});
