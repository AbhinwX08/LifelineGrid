'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  CreditCard,
  Home,
  LineChart,
  MessageCircle,
  Trophy,
  User,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export interface BottomNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
}

const DEFAULT_NAV_ITEMS: readonly BottomNavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'portfolio', label: 'Portfolio', icon: LineChart },
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'rewards', label: 'Rewards', icon: Trophy },
  { id: 'profile', label: 'Profile', icon: User },
];

export interface BottomNavBarProps {
  className?: string;
  items?: readonly BottomNavItem[];
  activeId?: string;
  onSelect?: (id: string, item: BottomNavItem) => void;
  defaultIndex?: number;
  stickyBottom?: boolean;
  ariaLabel?: string;
  compact?: boolean;
}

/**
 * Interactive expanding-label navigation pill adapted from @arunachalam (21st.dev).
 * Inactive items stay compact (icon-only with hover tooltip); the active item smoothly
 * expands to reveal its full natural-width label alongside its icon.
 * Supports both uncontrolled usage and controlled `activeId`/`onSelect` scroll-spy sync.
 */
export function BottomNavBar({
  className,
  items = DEFAULT_NAV_ITEMS,
  activeId,
  onSelect,
  defaultIndex = 0,
  stickyBottom = false,
  ariaLabel = 'Bottom Navigation',
  compact = false,
}: BottomNavBarProps) {
  const reducedMotion = useReducedMotion();
  const [internalIndex, setInternalIndex] = useState(defaultIndex);
  const activeIndex =
    activeId !== undefined
      ? items.findIndex((item) => item.id === activeId)
      : internalIndex;

  return (
    <motion.nav
      initial={reducedMotion ? false : { scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 26 }}
      role="navigation"
      aria-label={ariaLabel}
      className={cn(
        'flex max-w-[95vw] items-center rounded-full border border-[#263b52] bg-[#0d1a2b]/92 backdrop-blur-md',
        compact
          ? 'h-[44px] gap-1.5 p-1 shadow-[0_8px_28px_-14px_rgba(86,140,255,0.28)] sm:gap-2'
          : 'h-[54px] min-w-[296px] gap-1.5 p-1.5 shadow-[0_14px_38px_-10px_rgba(2,6,14,0.8)] sm:gap-2',
        stickyBottom && 'fixed inset-x-0 bottom-4 z-40 mx-auto w-fit',
        className
      )}
    >
      {items.map((item, idx) => {
        const Icon = item.icon;
        const isActive = activeIndex === idx;

        return (
          <motion.button
            key={item.id}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            className={cn(
              'group relative flex cursor-pointer items-center rounded-full transition-[background-color,border-color,color,box-shadow] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#35d6c3]/70',
              compact ? 'h-9 min-w-[36px] px-2.5' : 'h-10 min-w-[40px] px-2.5',
              isActive
                ? 'border border-[#277e7a] bg-[linear-gradient(135deg,#123e47_0%,#145b61_100%)] text-[#a4f5e9] shadow-[0_0_16px_-6px_rgba(53,214,195,0.45)]'
                : 'border border-transparent bg-transparent text-[#afc2d3] hover:bg-[#14253a]/90 hover:text-[#d5e4f1]'
            )}
            onClick={() => {
              if (activeId === undefined) {
                setInternalIndex(idx);
              }
              onSelect?.(item.id, item);
            }}
            aria-label={item.label}
            aria-current={isActive ? 'true' : undefined}
            title={item.label}
            type="button"
          >
            <Icon
              size={compact ? 17 : 19}
              strokeWidth={2}
              aria-hidden
              className={cn(
                'shrink-0 transition-colors duration-200',
                isActive
                  ? 'text-[#5de4d3]'
                  : 'text-[#91a6b9] group-hover:text-[#d5e4f1]'
              )}
            />

            <motion.span
              initial={false}
              animate={{
                width: isActive ? 'auto' : 0,
                opacity: isActive ? 1 : 0,
                marginLeft: isActive ? (compact ? 7 : 6) : 0,
              }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : {
                      width: { type: 'spring', stiffness: 360, damping: 32 },
                      opacity: { duration: 0.16 },
                      marginLeft: { duration: 0.16 },
                    }
              }
              className="inline-flex items-center overflow-hidden"
            >
              <span
                className={cn(
                  'whitespace-nowrap pr-0.5 text-xs font-semibold leading-none select-none',
                  isActive ? 'text-[#a4f5e9]' : 'text-transparent'
                )}
              >
                {item.label}
              </span>
            </motion.span>
          </motion.button>
        );
      })}
    </motion.nav>
  );
}

export default BottomNavBar;
