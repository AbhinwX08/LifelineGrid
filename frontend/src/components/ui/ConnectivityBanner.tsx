import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { deriveConnectivityState } from '../../utils/connectivity';

/**
 * Lightweight, non-intrusive global connectivity banner backed by Prompt 8's
 * deriveConnectivityState(). Only appears when connectivity is genuinely
 * degraded/offline — never claims offline changes were synced to the server.
 */
export function ConnectivityBanner() {
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const state = deriveConnectivityState({
    browserOnline,
    consecutiveFailures: 0,
    pendingCount: 0,
    failedCount: 0,
  });

  if (state === 'ONLINE') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 flex items-center justify-center gap-2 border-b border-amber-500/45 bg-amber-950/95 px-4 py-1.5 text-center text-xs font-semibold text-amber-100"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        Status: {state} — showing last confirmed information only. Changes cannot be confirmed
        until reconnected. Call 112 directly for immediate emergencies.
      </span>
    </div>
  );
}
