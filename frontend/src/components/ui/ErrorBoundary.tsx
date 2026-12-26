import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface SanitizedUiErrorReport {
  referenceId: string;
  errorName: string;
  message: string;
  pathname: string;
  timestamp: string;
}

export type UiErrorReporter = (report: SanitizedUiErrorReport) => void;

let registeredReporter: UiErrorReporter | null = null;
let reportingInProgress = false;

/**
 * Registers an optional client error reporter (LG-013).
 * Safe no-op when unconfigured; never sends patient PII, tokens, or query strings.
 */
export function registerErrorReporter(reporter: UiErrorReporter | null): void {
  registeredReporter = reporter;
}

function scrubMessage(raw: string): string {
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/(token|password|secret)=[^&\s]+/gi, '$1=[redacted]')
    .slice(0, 240);
}

export function buildSanitizedErrorReport(error: Error, pathname?: string): SanitizedUiErrorReport {
  const safePath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  return {
    referenceId: `UI-${Date.now().toString(36).toUpperCase()}`,
    errorName: error.name || 'Error',
    message: scrubMessage(error.message || 'An unexpected interface error occurred.'),
    pathname: safePath.split('?')[0]?.split('#')[0] || '/',
    timestamp: new Date().toISOString(),
  };
}

export function dispatchUiErrorReport(error: Error, pathname?: string): SanitizedUiErrorReport {
  const report = buildSanitizedErrorReport(error, pathname);
  if (registeredReporter && !reportingInProgress) {
    reportingInProgress = true;
    try {
      registeredReporter(report);
    } catch {
      // Never allow an error reporter failure to cause recursive crashes.
    } finally {
      reportingInProgress = false;
    }
  }
  return report;
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  referenceId: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    referenceId: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const report = buildSanitizedErrorReport(error);
    return {
      hasError: true,
      message: report.message,
      referenceId: report.referenceId,
    };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    const report = dispatchUiErrorReport(error);
    if (import.meta.env.DEV) {
      console.error('Lifeline Grid UI ErrorBoundary caught error:', report, info.componentStack);
    }
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-start justify-center px-6 py-16">
          <div className="w-full rounded-[var(--radius-lg)] border border-[var(--color-coral)]/40 bg-[var(--color-surface)] p-6">
            <div className="flex items-center gap-2 text-[var(--color-coral-ink)]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              <h1 className="text-lg font-bold">Interface Error</h1>
            </div>
            <p className="mt-3 text-sm text-[var(--color-ink-muted)]">{this.state.message}</p>
            {this.state.referenceId ? (
              <p className="mt-2 font-mono text-[11px] text-[var(--color-ink-muted)]">
                Reference: {this.state.referenceId} · Reporting:{' '}
                {registeredReporter ? 'Configured adapter notified' : 'Local console only (no APM configured)'}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 cursor-pointer rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-sm font-medium text-[var(--color-ink-inverse)] transition-colors hover:bg-[var(--color-slate)]"
            >
              Reload Application
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
