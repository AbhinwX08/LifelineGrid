import { Box, Compass, Map as MapIcon, Route } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../ui/StatusBadge';

/**
 * Public-safe overview card pointing authorized dispatchers to the live
 * interactive Tricity Operations Map inside /dispatcher (zero private data exposed here).
 */
export function MapViewportPlaceholder() {
  const layers = [
    { icon: MapIcon, title: '2D Operations Map', detail: 'Active inside /dispatcher with offline fallback & list view' },
    { icon: Compass, title: 'Synthetic Provenance', detail: 'SIMULATED_LOCATION & SIMULATED ETA explicitly labelled' },
    { icon: Route, title: 'Routing Adapter', detail: 'Verified external routing unconfigured (Haversine fallback)' },
    { icon: Box, title: 'Optional 3D City Mode', detail: 'Deferred cleanly until verified 3D tiles are approved' },
  ] as const;

  return (
    <section
      aria-labelledby="map-architecture-heading"
      className="rounded-[var(--radius-lg)] border border-[var(--color-border-dark)] bg-[var(--color-navy)] p-6 text-[var(--color-ink-inverse)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="map-architecture-heading" className="text-lg font-bold">
            Tricity Operations Map &amp; Geospatial Layers
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--color-ink-inverse-muted)]">
            Authenticated dispatchers and administrators can inspect ambulances, hospitals, active
            missions, and Coverage Guard zones inside the Tricity Command Centre without exposing
            private operational data publicly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="healthy" label="2D Map Live (Auth)" />
          <Link
            to="/dispatcher"
            className="rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1.5 text-xs font-bold text-white no-underline hover:opacity-90"
          >
            Open Command Centre
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {layers.map(({ icon: Icon, title, detail }) => (
          <div
            key={title}
            className="rounded-[var(--radius-md)] border border-[var(--color-border-dark)] bg-[var(--color-slate)] p-4"
          >
            <Icon className="h-4 w-4 text-[var(--color-teal)]" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-bold text-white">{title}</h3>
            <p className="mt-1 font-mono text-xs text-[var(--color-ink-inverse-muted)]">{detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
