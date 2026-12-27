'use client';

import { motion, useReducedMotion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface DashboardNavPillItemProps {
  id: string;
  label: string;
  icon: LucideIcon;
  isActive: boolean;
  onSelect: () => void;
  layoutId: string;
  badge?: number | null;
  activePillClassName?: string;
  activeIconClassName?: string;
  inactiveIconClassName?: string;
  activeLabelClassName?: string;
  inactiveButtonClassName?: string;
  compact?: boolean;
  /** Keep full label expanded inside mobile drawer menus while desktop rails animate compactly. */
  forceExpanded?: boolean;
  /** Force icon-only collapsed rail mode regardless of active state. */
  forceCollapsed?: boolean;
}

/**
 * Expanding-label pill navigation item adapted from @arunachalam's 21st.dev Bottom Nav Bar.
 * - Active item smoothly expands with spring physics (`stiffness: 350, damping: 32`) to reveal its label.
 * - Inactive items stay compact (icon-only rounded pill with tooltip & accessible label).
 * - Shared `layoutId` pill smoothly glides between selections; `whileTap` provides subtle press feedback.
 */
export function DashboardNavPillItem({
  label,
  icon: Icon,
  isActive,
  onSelect,
  layoutId,
  badge = null,
  activePillClassName,
  activeIconClassName = 'text-[#5de4d3]',
  inactiveIconClassName = 'text-[#91a6b9]',
  activeLabelClassName = 'text-[#a4f5e9]',
  inactiveButtonClassName = 'text-[#afc2d3] hover:bg-[#14253a]/85 hover:text-[#d5e4f1]',
  compact = false,
  forceExpanded = false,
  forceCollapsed = false,
}: DashboardNavPillItemProps) {
  const reducedMotion = useReducedMotion();
  const expanded = forceCollapsed ? false : isActive || forceExpanded;

  return (
    <motion.button
      type="button"
      onClick={onSelect}
      aria-label={label}
      aria-current={isActive ? 'page' : undefined}
      title={label}
      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
      className={cn(
        'group relative flex max-w-full cursor-pointer items-center rounded-full border border-transparent transition-colors duration-200',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#35d6c3]/70',
        compact
          ? forceCollapsed
            ? 'h-[40px] w-[42px] justify-center px-0'
            : 'h-[38px] min-w-[38px] px-2.5'
          : forceCollapsed
            ? 'h-[46px] w-[46px] justify-center px-0'
            : 'h-[46px] min-w-[46px] px-3',
        forceExpanded && 'w-full justify-between',
        !forceExpanded && !forceCollapsed && 'w-fit',
        isActive ? 'text-white' : inactiveButtonClassName
      )}
    >
      {/* Shared spring-sliding active pill background */}
      {isActive && (
        <motion.span
          layoutId={layoutId}
          aria-hidden="true"
          transition={
            reducedMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 350, damping: 32 }
          }
          className={cn(
            'pointer-events-none absolute inset-0 rounded-full',
            activePillClassName ??
              'border border-[#277e7a] bg-[linear-gradient(135deg,#123e47_0%,#145b61_100%)] shadow-[0_6px_18px_-8px_rgba(53,214,195,0.45)]'
          )}
        />
      )}

      <span className="relative z-10 flex min-w-0 items-center">
        <span className="relative inline-flex shrink-0 items-center justify-center">
          <Icon
            size={compact ? 20 : 24}
            strokeWidth={2.1}
            aria-hidden="true"
            className={cn(
              'shrink-0 transition-colors duration-200',
              isActive ? activeIconClassName : inactiveIconClassName
            )}
          />
          {!expanded && badge !== null && badge > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#e02d43] px-1 text-[9px] font-bold leading-none text-white tabular-nums ring-2 ring-[#071e2d]"
            >
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </span>

        <motion.span
          initial={false}
          animate={{
            width: expanded ? 'auto' : 0,
            opacity: expanded ? 1 : 0,
            marginLeft: expanded ? (compact ? 6 : 7) : 0,
          }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  width: { type: 'spring', stiffness: 350, damping: 32 },
                  opacity: { duration: 0.19 },
                  marginLeft: { duration: 0.19 },
                }
          }
          className="inline-flex min-w-0 items-center overflow-hidden"
        >
          <span
            className={cn(
              'truncate whitespace-nowrap pr-1 font-semibold leading-none select-none',
              compact ? 'text-[12.5px]' : 'text-[13px]',
              isActive ? activeLabelClassName : 'text-current'
            )}
          >
            {label}
          </span>
        </motion.span>
      </span>

      {expanded && badge !== null && badge > 0 && (
        <span className="relative z-10 ml-2 flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#e02d43] px-1.5 text-[10px] font-bold leading-none text-white tabular-nums">
          {badge}
        </span>
      )}
    </motion.button>
  );
}
