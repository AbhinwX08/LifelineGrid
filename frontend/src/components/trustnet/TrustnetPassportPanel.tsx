import { useEffect, useState } from 'react';
import {
  fetchTrustnetResourcesApi,
  type TrustnetResourceItem,
} from '../../services/trustnet.service';
import { LoadingState } from '../ui/LoadingState';
import { TrustnetStatusBadge } from './TrustnetStatusBadge';

export function TrustnetPassportPanel() {
  const [resources, setResources] = useState<TrustnetResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchTrustnetResourcesApi(controller.signal)
      .then((rows) => setResources(rows))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load TRUSTNET passports.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="min-w-0 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-navy)]">
            TRUSTNET Evidence Passports (Provenance &amp; Truth States)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Operational truth records backed by source provenance and expiry policy — not an AI score.
          </p>
        </div>
      </div>

      <div className="mt-4">
        {loading ? <LoadingState label="Loading TRUSTNET Evidence Passports..." /> : null}
        {error ? (
          <p role="alert" className="text-sm text-[var(--color-coral-ink)]">
            {error}
          </p>
        ) : null}

        {!loading && !error ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-[var(--color-ink-muted)]">
                  <th className="py-2 pr-3 font-mono font-bold uppercase">Resource</th>
                  <th className="py-2 pr-3 font-mono font-bold uppercase">Truth State</th>
                  <th className="py-2 pr-3 font-mono font-bold uppercase">Category</th>
                  <th className="py-2 pr-3 font-mono font-bold uppercase">Organization</th>
                  <th className="py-2 font-mono font-bold uppercase">Reason / Provenance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {resources.map((item) => (
                  <tr key={item.passport_id} className="hover:bg-[var(--color-offwhite)]">
                    <td className="py-2.5 pr-3 font-mono font-bold text-[var(--color-navy)] whitespace-nowrap">
                      {item.resource_code}
                    </td>
                    <td className="py-2.5 pr-3">
                      <TrustnetStatusBadge status={item.verification_status} />
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--color-ink-muted)]">
                      {item.verification_category}
                    </td>
                    <td className="py-2.5 pr-3 text-[var(--color-ink)]">
                      {item.organization_name}
                    </td>
                    <td className="py-2.5 text-[var(--color-ink-muted)]">
                      {item.suspension_reason || item.status_reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
