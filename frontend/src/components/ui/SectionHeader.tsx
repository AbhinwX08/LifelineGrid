import type { ReactNode } from 'react';

interface SectionHeaderProps {
  id?: string;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
}

export function SectionHeader({ id, title, subtitle, eyebrow, actions }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <p className="font-mono text-[11px] font-semibold tracking-wider text-[var(--color-teal-ink)] uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h2
          id={id}
          className="mt-0.5 text-xl font-bold tracking-tight text-[var(--color-navy)] sm:text-2xl"
        >
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
