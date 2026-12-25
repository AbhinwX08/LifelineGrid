import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected interface error occurred.',
    };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Lifeline Grid UI ErrorBoundary caught error:', error, info);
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
