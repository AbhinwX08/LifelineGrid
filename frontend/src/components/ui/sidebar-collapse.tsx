import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useCallback, useState } from 'react';
import { cn } from '../../lib/utils';

/**
 * Shared persistent collapse preference for all Lifeline Grid role sidebars.
 * - Defaults to expanded on wide desktop (>= 1280px) and compact on tablet (1024-1279px)
 *   when no explicit user preference is stored.
 */
export function useSidebarCollapsed(storageKey: string): readonly [boolean, () => void] {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // Ignore storage access errors in restricted browsers.
    }
    return window.innerWidth >= 1024 && window.innerWidth < 1280;
  });

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey, next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, [storageKey]);

  return [collapsed, toggle] as const;
}

export interface SidebarCollapseButtonProps {
  collapsed: boolean;
  onToggle: () => void;
  ariaLabel?: string;
  className?: string;
}

export function SidebarCollapseButton({
  collapsed,
  onToggle,
  ariaLabel,
  className,
}: SidebarCollapseButtonProps) {
  const label = ariaLabel ?? (collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation');

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      className={cn(
        'hidden h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#092337]/90 text-[#96b3c4] transition-colors',
        'hover:border-[#27e8f2]/50 hover:bg-[#0d2f49] hover:text-[#eaf7fc]',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70 lg:inline-flex',
        className
      )}
    >
      {collapsed ? (
        <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}
