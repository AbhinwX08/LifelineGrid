export interface BarDatum {
  label: string;
  value: number;
  max?: number;
  tone: 'teal' | 'amber' | 'coral' | 'navy' | 'info';
  detail?: string;
}

const BAR_FILL: Record<BarDatum['tone'], string> = {
  teal: 'bg-[var(--color-teal)]',
  amber: 'bg-[var(--color-amber)]',
  coral: 'bg-[var(--color-coral)]',
  navy: 'bg-[var(--color-navy)]',
  info: 'bg-[var(--color-info)]',
};

interface DataBarChartProps {
  title: string;
  subtitle?: string;
  unit?: string;
  items: BarDatum[];
  emptyMessage?: string;
}

/**
 * Lightweight, zero-dependency accessible horizontal bar visualization.
 * Always renders exact numeric labels alongside colour bars so status never relies on colour alone.
 */
export function DataBarChart({
  title,
  subtitle,
  unit = '',
  items,
  emptyMessage = 'No persisted records available for this chart.',
}: DataBarChartProps) {
  const maxVal = Math.max(
    1,
    ...items.map((item) => Math.max(item.value, item.max ?? 0))
  );

  return (
    <figure className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
      <figcaption className="border-b border-[var(--color-border)] pb-2.5">
        <h3 className="text-xs font-bold tracking-wide text-[var(--color-navy)] uppercase">
          {title}
        </h3>
        {subtitle ? (
          <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">{subtitle}</p>
        ) : null}
      </figcaption>

      {items.length === 0 ? (
        <p className="py-6 text-center text-xs text-[var(--color-ink-muted)]">{emptyMessage}</p>
      ) : (
        <ul className="mt-3 space-y-2.5" aria-label={title}>
          {items.map((item) => {
            const pct = Math.min(100, Math.max(0, (item.value / maxVal) * 100));
            return (
              <li key={item.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-[var(--color-ink)]">{item.label}</span>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--color-navy)] tabular-nums">
                    {item.value}
                    {unit ? ` ${unit}` : ''}
                    {item.detail ? (
                      <span className="ml-1 font-normal text-[var(--color-ink-muted)]">
                        ({item.detail})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-subtle)]">
                  <div
                    className={`h-full rounded-full transition-[width,background-color] duration-300 ${BAR_FILL[item.tone]}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </figure>
  );
}
