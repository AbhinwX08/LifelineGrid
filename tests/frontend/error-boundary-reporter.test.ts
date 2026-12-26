import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSanitizedErrorReport,
  dispatchUiErrorReport,
  registerErrorReporter,
} from '../../frontend/src/components/ui/ErrorBoundary';

describe('LG-013: ErrorBoundary pluggable sanitized reporter', () => {
  afterEach(() => {
    registerErrorReporter(null);
    vi.restoreAllMocks();
  });

  it('acts as a safe no-op when no error reporter is configured', () => {
    const report = dispatchUiErrorReport(new Error('Plain UI failure'), '/hospital?token=secret123');
    expect(report.referenceId).toMatch(/^UI-/);
    expect(report.pathname).toBe('/hospital');
    expect(report.message).toBe('Plain UI failure');
  });

  it('scrubs emails, bearer headers, tokens, passwords, and query strings from reports', () => {
    const reporter = vi.fn();
    registerErrorReporter(reporter);

    const err = new Error(
      'Failed for user test.patient@demo.lifeline.test with Bearer eyJhbGciOi.abc and token=rawTok99 password=pass123'
    );
    const report = buildSanitizedErrorReport(err, '/family-status?token=rawQueryToken#frag');
    expect(report.pathname).toBe('/family-status');
    expect(report.message).not.toContain('test.patient@demo.lifeline.test');
    expect(report.message).not.toContain('eyJhbGciOi.abc');
    expect(report.message).not.toContain('rawTok99');
    expect(report.message).not.toContain('pass123');
    expect(report.message).toContain('[redacted-email]');
    expect(report.message).toContain('Bearer [redacted]');
    expect(report.message).toContain('token=[redacted]');
    expect(report.message).toContain('password=[redacted]');
  });

  it('swallows reporter exceptions safely without recursive failure', () => {
    const throwingReporter = vi.fn(() => {
      throw new Error('APM unreachable');
    });
    registerErrorReporter(throwingReporter);

    expect(() => dispatchUiErrorReport(new Error('Render crash'), '/admin')).not.toThrow();
    expect(throwingReporter).toHaveBeenCalledTimes(1);
  });
});
