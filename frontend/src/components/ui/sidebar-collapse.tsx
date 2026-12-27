import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useCallback, useState } from 'react';
import { cn } from '../../lib/utils';

/**
 * Shared collapse state for all Lifeline Grid role sidebars.
 * Always defaults to collapsed (`true`) whenever a dashboard opens so users
 * get maximum workspace space immediately and expand navigation only on demand.
 */
export function useSidebarCollapsed(_storageKey?: string): readonly [boolean, () => void] {
  const [collapsed, setCollapsed] = useState<boolean>(true);

  const toggle = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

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
  const label = ariaLabel ?? (collapsed ? 'Open navigation' : 'Close navigation');

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className={cn(
        'hidden h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#27e8f2]/45 bg-[#0c3148] text-[#bfeef7] shadow-sm transition-colors',
        'hover:border-[#27e8f2] hover:bg-[#124563] hover:text-white',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/80 lg:inline-flex',
        className
      )}
    >
      {collapsed ? (
        <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
      ) : (
        <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  );
}
