import { Activity, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { clientEnv } from '../../config/env';

export function AppFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid gap-6 border-b border-[var(--color-border)] pb-6 sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--color-navy)]">
              <Activity className="h-4 w-4 text-[var(--color-coral)]" aria-hidden="true" />
              <span>LIFELINE GRID</span>
            </div>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-[var(--color-ink-muted)]">
              Emergency-to-care continuity and coordination platform connecting patients, ambulances,
              dispatchers, hospitals, clinicians, and governance teams.
            </p>
          </div>

          <div>
            <h2 className="font-mono text-[11px] font-semibold tracking-wider text-[var(--color-navy)] uppercase">
              Platform Access
            </h2>
            <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--color-ink-muted)]">
              <li><Link to="/intake" className="hover:text-[var(--color-navy)]">Emergency Intake (112 / 108 Notice)</Link></li>
              <li><Link to="/family-status" className="hover:text-[var(--color-navy)]">Family Mission Status</Link></li>
              <li><Link to="/dispatcher" className="hover:text-[var(--color-navy)]">Tricity Command Centre</Link></li>
              <li><Link to="/style-guide" className="hover:text-[var(--color-navy)]">Design System &amp; Style Guide</Link></li>
              <li><Link to="/login" className="hover:text-[var(--color-navy)]">Role Sign In</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="font-mono text-[11px] font-semibold tracking-wider text-[var(--color-navy)] uppercase">
              Important Notice
            </h2>
            <p className="mt-2.5 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/40 bg-[var(--color-amber-soft)] p-2.5 text-xs leading-relaxed text-[var(--color-amber-ink)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Synthetic prototype only. Does not replace official emergency services (call{' '}
                <strong>112</strong> or <strong>108</strong> immediately in real emergencies).
              </span>
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 text-[11px] text-[var(--color-ink-muted)] sm:flex-row sm:items-center sm:justify-between">
          <span>No government endorsements or live clinical dispatch claims are implied.</span>
          <span className="font-mono whitespace-nowrap">
            mode:{clientEnv.appMode} · region:{clientEnv.defaultCityCode}
          </span>
        </div>
      </div>
    </footer>
  );
}
