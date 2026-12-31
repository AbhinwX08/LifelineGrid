import { Link, useLocation } from 'react-router-dom';

/* ============================================================================
 * Lifeline Grid — FlipLink (Adapted from @vaib215)
 * Preserves per-letter staggered vertical flip interaction on hover AND
 * keyboard focus, supports real React Router links & hash anchors, handles
 * spaces safely, respects prefers-reduced-motion, and never shifts layout.
 * ============================================================================ */

export interface FlipLinkProps {
  children: string;
  to: string;
  className?: string;
}

export function FlipLink({ children, to, className }: FlipLinkProps) {
  const location = useLocation();
  const letters = Array.from(children);
  const isHashOrExternal = to.startsWith('#') || to.startsWith('/#') || to.startsWith('http');
  const linkState =
    to === '/trust' && location.pathname !== '/trust'
      ? { from: `${location.pathname}${location.hash}` }
      : undefined;

  const inner = (
    <span className="relative inline-block overflow-hidden whitespace-nowrap leading-[1.35]">
      <span className="flex" aria-hidden="true">
        {letters.map((char, i) => (
          <span
            key={`a-${i}`}
            className="inline-block transition-transform duration-300 ease-in-out group-hover:-translate-y-[115%] group-focus-visible:-translate-y-[115%] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 motion-reduce:group-focus-visible:translate-y-0"
            style={{ transitionDelay: `${Math.min(i, 16) * 18}ms` }}
          >
            {char === ' ' ? '\u00A0' : char}
          </span>
        ))}
      </span>
      <span className="absolute inset-0 flex text-[#23c7b7]" aria-hidden="true">
        {letters.map((char, i) => (
          <span
            key={`b-${i}`}
            className="inline-block translate-y-[115%] transition-transform duration-300 ease-in-out group-hover:translate-y-0 group-focus-visible:translate-y-0 motion-reduce:hidden"
            style={{ transitionDelay: `${Math.min(i, 16) * 18}ms` }}
          >
            {char === ' ' ? '\u00A0' : char}
          </span>
        ))}
      </span>
      <span className="sr-only">{children}</span>
    </span>
  );

  const sharedClasses = `group inline-flex items-center rounded-sm text-xs font-semibold text-[#c6dce8] no-underline transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#23c7b7] ${className ?? ''}`;

  if (isHashOrExternal) {
    return (
      <a href={to} className={sharedClasses}>
        {inner}
      </a>
    );
  }

  return (
    <Link to={to} state={linkState} className={sharedClasses}>
      {inner}
    </Link>
  );
}

export default FlipLink;
