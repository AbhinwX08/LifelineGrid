export interface SafeReturnTarget {
  to: string;
  label: string;
  isContextual: boolean;
}

export const DEFAULT_TRUST_RETURN_TO = '/';
export const DEFAULT_TRUST_RETURN_LABEL = 'Back to Lifeline Grid';

const PATH_LABELS: Readonly<Record<string, string>> = {
  '/': DEFAULT_TRUST_RETURN_LABEL,
  '/public-stats': 'Back to Public Stats',
  '/family-status': 'Back to Family Status',
  '/intake': 'Back to Emergency Intake',
  '/style-guide': 'Back to Design System',
  '/login': 'Back to Sign In',
};

const ALLOWED_HASH_RE = /^#[a-z0-9-]+$/i;

/**
 * Validates an internal return target passed via React Router location `state.from`.
 * Rejects external URLs, protocol-relative paths, control/backslash tricks, `/trust`
 * self-loops, and unknown paths so back-navigation can never cause an open redirect
 * or leave the user stranded.
 */
export function resolveSafeReturnTarget(rawState: unknown): SafeReturnTarget {
  const fallback: SafeReturnTarget = {
    to: DEFAULT_TRUST_RETURN_TO,
    label: DEFAULT_TRUST_RETURN_LABEL,
    isContextual: false,
  };

  if (!rawState || typeof rawState !== 'object') {
    return fallback;
  }

  const candidate = (rawState as { from?: unknown }).from;
  if (typeof candidate !== 'string') {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\r\n\0]/.test(trimmed) ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  ) {
    return fallback;
  }

  const hashIdx = trimmed.indexOf('#');
  const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const rawHash = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';

  const queryIdx = withoutHash.indexOf('?');
  const pathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;

  // Never loop back to /trust itself.
  if (pathname === '/trust' || pathname.startsWith('/trust/')) {
    return fallback;
  }

  const label = PATH_LABELS[pathname];
  if (!label) {
    return fallback;
  }

  const safeHash = rawHash && ALLOWED_HASH_RE.test(rawHash) ? rawHash : '';
  return {
    to: `${pathname}${safeHash}`,
    label,
    isContextual: true,
  };
}
