import { Lock } from 'lucide-react';
import { StatusBadge } from '../components/ui/StatusBadge';

interface PortalScaffoldPageProps {
  role: string;
  title: string;
  plannedPrompt: string;
  description: string;
  plannedCapabilities: string[];
  apiDependencies: string[];
}

export function PortalScaffoldPage({
  role,
  title,
  plannedPrompt,
  description,
  plannedCapabilities,
  apiDependencies,
}: PortalScaffoldPageProps) {
  return (
    <article className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="neutral" label={plannedPrompt} />
        <StatusBadge tone="warning" label={`Auth Guarded: ${role}`} />
      </div>

      <h1 className="mt-4 text-2xl font-bold text-[var(--color-navy)]">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
        {description}
      </p>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-4">
          <h2 className="text-sm font-bold text-[var(--color-navy)]">Planned Capabilities</h2>
          <ul className="mt-3 space-y-2 text-sm text-[var(--color-ink-muted)]">
            {plannedCapabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-teal)]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-4">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-navy)]">
            <Lock className="h-4 w-4 text-[var(--color-coral-ink)]" aria-hidden="true" />
            Required Backend Modules
          </h2>
          <ul className="mt-3 space-y-2 font-mono text-xs text-[var(--color-ink)]">
            {apiDependencies.map((endpoint) => (
              <li
                key={endpoint}
                className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5"
              >
                {endpoint}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </article>
  );
}
