'use client';

import { ChevronRight, Plus, Undo2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { cn } from '../../lib/utils';

const T_PRESS = 0.14;
const T_TRAVEL = 0.26;
const T_ENTER = 0.2;
const T_EXIT = 0.15;

const EASE_PRESS = [0.2, 0, 0, 1] as const;
const EASE_TRAVEL = [0.45, 0, 0.1, 1] as const;
const EASE_ENTER = [0.25, 0.8, 0.25, 1] as const;
const EASE_EXIT = [0.4, 0, 1, 1] as const;

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  if (typeof matchMedia === 'undefined') return () => {};
  const query = matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useReducedMotionPref() {
  return useSyncExternalStore(
    subscribe,
    () => typeof matchMedia !== 'undefined' && matchMedia(QUERY).matches,
    () => false
  );
}

export type FacetOperator = 'is' | 'is not';
export type FacetTone = 'success' | 'warning' | 'danger';

export interface FacetValue {
  value: string;
  label: string;
  tone?: FacetTone;
}

export interface FacetField {
  key: string;
  label: string;
  values: FacetValue[];
}

export interface FacetFilter {
  field: string;
  operator: FacetOperator;
  value: string;
}

export interface FacetedFilterBarProps {
  fields: FacetField[];
  filters?: FacetFilter[];
  defaultFilters?: FacetFilter[];
  onFiltersChange?: (filters: FacetFilter[]) => void;
  count?: (filters: FacetFilter[]) => number;
  formatCount?: (count: number) => string;
  undoMs?: number;
  className?: string;
  'aria-label'?: string;
}

type Menu = { kind: 'add'; field?: string } | { kind: 'edit'; field: string };

const ROW = 34;
const MENU_W = 224;

const TONE_DOT: Record<FacetTone, string> = {
  success: 'bg-[#00c99a]',
  warning: 'bg-[#ffb547]',
  danger: 'bg-[#ff4d61]',
};

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function Dot({ tone }: { tone?: FacetTone }) {
  if (!tone) return null;
  return <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', TONE_DOT[tone])} />;
}

function RollingCount({ text, reduced }: { text: string; reduced: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-grid h-[18px] overflow-hidden font-mono text-[11px] leading-[18px] tabular-nums whitespace-nowrap text-[#96b3c4]"
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={text}
          className="[grid-area:1/1]"
          initial={{ y: reduced ? 0 : 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: reduced ? 0 : -12, opacity: 0 }}
          transition={{ duration: reduced ? T_PRESS : T_TRAVEL, ease: EASE_TRAVEL }}
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Dark clinical adaptation of the @alfred.dwb Faceted Filter Bar.
 * Connected strictly to caller-supplied fields, filters, and count functions.
 */
export function FacetedFilterBar({
  fields,
  filters: filtersProp,
  defaultFilters = [],
  onFiltersChange,
  count,
  formatCount = (n) => `${n} results`,
  undoMs = 4000,
  className,
  'aria-label': ariaLabel = 'Filters',
}: FacetedFilterBarProps) {
  const reduced = useReducedMotionPref();
  const uid = useId();
  const [inner, setInner] = useState(defaultFilters);
  const filters = filtersProp ?? inner;
  const [menu, setMenu] = useState<Menu | null>(null);
  const [active, setActive] = useState(-1);
  const [undo, setUndo] = useState<{ filter: FacetFilter; index: number } | null>(null);
  const [menuAt, setMenuAt] = useState({ left: 0, top: 42 });

  const root = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const anchors = useRef(new Map<string, HTMLElement | null>());
  const undoTimer = useRef<number | undefined>(undefined);
  const undoLive = useRef(false);
  const focusOnOpen = useRef(false);
  const focusAt = useRef(0);
  const keyed = useRef(false);

  useEffect(() => {
    undoLive.current = undo !== null;
  }, [undo]);

  const viaKeyboard = () => {
    const was = keyed.current;
    keyed.current = false;
    return was;
  };

  const fieldOf = (key: string) => fields.find((f) => f.key === key);

  const update = useCallback(
    (next: FacetFilter[]) => {
      if (filtersProp === undefined) setInner(next);
      onFiltersChange?.(next);
    },
    [filtersProp, onFiltersChange]
  );

  const clearUndo = useCallback(() => {
    window.clearTimeout(undoTimer.current);
    setUndo(null);
  }, []);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const spent = fields.every((f) => filters.some((x) => x.field === f.key));
  const anchorKey = menu ? (menu.kind === 'add' ? 'add' : `${menu.field}-value`) : null;

  useIsoLayoutEffect(() => {
    if (!anchorKey) return;
    const anchor = anchors.current.get(anchorKey);
    const box = root.current;
    if (!anchor || !box) return;
    const place = () => {
      const r = box.getBoundingClientRect();
      const chip = anchor.closest<HTMLElement>('[data-chip]') ?? anchor;
      const a = chip.getBoundingClientRect();
      const left = Math.max(0, Math.min(a.left - r.left, Math.max(0, box.offsetWidth - MENU_W)));
      const top = a.bottom - r.top + 6;
      setMenuAt((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, [anchorKey, filters.length]);

  const rows: { id: string; kind: 'field' | 'value'; field: FacetField; value?: FacetValue }[] = [];
  if (menu) {
    if (menu.field) {
      const field = fieldOf(menu.field);
      field?.values.forEach((value) => rows.push({ id: `value-${value.value}`, kind: 'value', field, value }));
    } else {
      fields
        .filter((f) => !filters.some((x) => x.field === f.key))
        .forEach((field) => rows.push({ id: `field-${field.key}`, kind: 'field', field }));
    }
  }
  const level = menu?.field ? `${menu.kind}-${menu.field}` : 'fields';
  const shown = rows.length ? menu : null;

  const openMenu = (next: Menu, person: boolean) => {
    focusOnOpen.current = person;
    setMenu(next);
    const current =
      next.kind === 'edit' && next.field
        ? (fieldOf(next.field)?.values.findIndex((v) =>
            filters.some((f) => f.field === next.field && f.value === v.value)
          ) ?? -1)
        : -1;
    const first = current >= 0 ? current : person ? 0 : -1;
    focusAt.current = Math.max(first, 0);
    setActive(first);
  };

  const closeMenu = useCallback(
    (returnFocus = false) => {
      const key = anchorKey;
      setMenu(null);
      setActive(-1);
      if (returnFocus && key) anchors.current.get(key)?.focus({ preventScroll: true });
    },
    [anchorKey]
  );

  useEffect(() => {
    if (!menu) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) closeMenu();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menu, closeMenu]);

  useEffect(() => {
    if (!menu || !focusOnOpen.current) return;
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role^=menuitem]');
    items?.[focusAt.current]?.focus({ preventScroll: true });
  }, [menu, level]);

  function choose(index: number, person: boolean) {
    const row = rows[index];
    if (!row || !menu) return;
    if (row.kind === 'field') {
      openMenu({ kind: 'add', field: row.field.key }, person);
      return;
    }
    const value = row.value!.value;
    const at = filters.findIndex((f) => f.field === row.field.key);
    const existing = at >= 0 ? filters[at] : undefined;
    if (existing) {
      if (existing.value !== value) {
        update(filters.map((f, i) => (i === at ? { ...f, value } : f)));
      }
    } else {
      update([...filters, { field: row.field.key, operator: 'is', value }]);
    }
    clearUndo();
    closeMenu(person);
  }

  function remove(index: number) {
    const filter = filters[index];
    if (!filter) return;
    update(filters.filter((_, i) => i !== index));
    if (menu) closeMenu();
    window.clearTimeout(undoTimer.current);
    setUndo({ filter, index });
    undoTimer.current = window.setTimeout(() => setUndo(null), undoMs);
  }

  function restore() {
    if (!undo || !undoLive.current) return;
    const next = [...filters];
    next.splice(Math.min(undo.index, next.length), 0, undo.filter);
    update(next.filter((f, i, all) => all.findIndex((x) => x.field === f.field) === i));
    clearUndo();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role^=menuitem]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      event.preventDefault();
      const n = (i + items.length) % items.length;
      setActive(n);
      items[n]?.focus({ preventScroll: true });
    };
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(items.length - 1);
    else if (event.key === 'ArrowRight' && rows[at]?.kind === 'field') {
      event.preventDefault();
      choose(at, true);
    } else if ((event.key === 'ArrowLeft' || event.key === 'Escape') && menu?.kind === 'add' && menu.field) {
      event.preventDefault();
      event.stopPropagation();
      openMenu({ kind: 'add' }, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  }

  const facetCount = (field: string, value: string) =>
    count?.([...filters.filter((f) => f.field !== field), { field, operator: 'is', value }]);

  const total = count?.(filters);
  const addOpen = shown?.kind === 'add';

  return (
    <div
      ref={root}
      role="group"
      aria-label={ariaLabel}
      onKeyDownCapture={(event) => {
        keyed.current = event.key === 'Enter' || event.key === ' ';
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && shown) {
          event.preventDefault();
          closeMenu(true);
        }
      }}
      className={cn('relative flex w-full flex-wrap items-center gap-2 text-xs', className)}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {filters.map((filter, index) => {
          const field = fieldOf(filter.field);
          const value = field?.values.find((v) => v.value === filter.value);
          const editing = shown?.kind === 'edit' && shown.field === filter.field;
          return (
            <motion.div
              key={filter.field}
              data-chip={filter.field}
              layout="position"
              initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: reduced ? 1 : 0.96, transition: { duration: T_EXIT, ease: EASE_EXIT } }}
              transition={{ duration: reduced ? T_EXIT : T_ENTER, ease: EASE_ENTER }}
              className="flex h-8 shrink-0 items-center rounded-lg border border-[#1d516b] bg-[#082236] pr-1 pl-1.5 shadow-sm"
            >
              <span className="px-1 whitespace-nowrap text-[#96b3c4]">
                {field?.label ?? filter.field}
              </span>
              <button
                type="button"
                aria-label={`${field?.label ?? filter.field} ${filter.operator}, switch operator`}
                onClick={() =>
                  update(
                    filters.map((f, i) =>
                      i === index ? { ...f, operator: f.operator === 'is' ? 'is not' : 'is' } : f
                    )
                  )
                }
                className={cn(
                  'cursor-pointer rounded px-1.5 py-0.5 text-[11px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#27e8f2]',
                  filter.operator === 'is not'
                    ? 'bg-[#27e8f2]/15 font-semibold text-[#9cf4fa]'
                    : 'text-[#96b3c4] hover:bg-[#0e324c] hover:text-[#eaf7fc]'
                )}
              >
                {filter.operator}
              </button>
              <button
                type="button"
                ref={(el) => {
                  anchors.current.set(`${filter.field}-value`, el);
                }}
                aria-haspopup="menu"
                aria-expanded={editing}
                aria-controls={editing ? `${uid}-menu` : undefined}
                aria-label={`${field?.label ?? filter.field}: ${value?.label ?? filter.value}, change value`}
                onClick={() =>
                  editing ? closeMenu() : openMenu({ kind: 'edit', field: filter.field }, viaKeyboard())
                }
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 font-semibold whitespace-nowrap text-[#eaf7fc] transition-colors hover:bg-[#0e324c] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#27e8f2]',
                  editing && 'bg-[#0e324c]'
                )}
              >
                <Dot tone={value?.tone} />
                <span>{value?.label ?? filter.value}</span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${field?.label ?? filter.field} filter`}
                onClick={() => remove(index)}
                className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#8eb0c3] transition-colors hover:bg-[#0e324c] hover:text-[#eaf7fc] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#27e8f2]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}

        {!spent ? (
          <motion.button
            key="add"
            layout="position"
            type="button"
            ref={(el) => {
              anchors.current.set('add', el);
            }}
            aria-haspopup="menu"
            aria-expanded={addOpen}
            aria-controls={addOpen ? `${uid}-menu` : undefined}
            aria-label={filters.length ? 'Add filter' : undefined}
            onClick={() => (addOpen ? closeMenu() : openMenu({ kind: 'add' }, viaKeyboard()))}
            className={cn(
              'inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#1d516b] bg-[#082236] font-semibold text-[#eaf7fc] transition-colors hover:border-[#27e8f2]/55 hover:bg-[#0d3048] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70',
              addOpen && 'border-[#27e8f2]/70 bg-[#0d3048]',
              filters.length ? 'w-8 px-0' : 'px-3'
            )}
          >
            <Plus className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
            {!filters.length ? <span>Filter</span> : null}
          </motion.button>
        ) : null}

        {undo ? (
          <motion.button
            key="undo"
            layout="position"
            type="button"
            initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
            aria-label={`Undo removing ${fieldOf(undo.filter.field)?.label ?? undo.filter.field} filter`}
            onClick={restore}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#27e8f2]/50 bg-[#0b334b] px-3 font-semibold text-[#9cf4fa] transition-colors hover:bg-[#0f405c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/70"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Undo</span>
          </motion.button>
        ) : null}

        {total !== undefined ? (
          <motion.div key="count" layout="position" className="ml-auto flex h-8 items-center">
            <span role="status" aria-live="polite" className="sr-only">
              {formatCount(total)}
            </span>
            <RollingCount text={formatCount(total)} reduced={reduced} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {shown ? (
          <motion.div
            key="menu"
            ref={menuRef}
            id={`${uid}-menu`}
            role="menu"
            aria-label={shown.field ? fieldOf(shown.field)?.label : 'Add filter'}
            initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: reduced ? T_EXIT : T_ENTER, ease: EASE_ENTER } }}
            exit={{ opacity: 0, scale: reduced ? 1 : 0.96, transition: { duration: T_EXIT, ease: EASE_EXIT } }}
            onKeyDown={onMenuKeyDown}
            onMouseDown={(event) => event.preventDefault()}
            className="absolute z-40 origin-top-left rounded-xl border border-[#1f5672] bg-[#061c2c] p-1 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.85)]"
            style={{ left: menuAt.left, top: menuAt.top, width: MENU_W }}
          >
            <div className="relative">
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 rounded-lg bg-[#0d3048]"
                style={{ height: ROW }}
                initial={false}
                animate={{ y: Math.max(active, 0) * ROW, opacity: active >= 0 ? 1 : 0 }}
                transition={{ duration: T_PRESS, ease: EASE_PRESS }}
              />
              {rows.map((row, i) => {
                const chosen =
                  row.kind === 'value' &&
                  filters.some((f) => f.field === row.field.key && f.value === row.value!.value);
                const n = row.kind === 'value' ? facetCount(row.field.key, row.value!.value) : undefined;
                return (
                  <button
                    key={row.id}
                    type="button"
                    tabIndex={-1}
                    role={row.kind === 'value' ? 'menuitemradio' : 'menuitem'}
                    aria-checked={row.kind === 'value' ? chosen : undefined}
                    aria-haspopup={row.kind === 'field' ? 'menu' : undefined}
                    onPointerMove={() => {
                      if (active !== i) setActive(i);
                    }}
                    onFocus={() => setActive(i)}
                    onClick={() => choose(i, viaKeyboard())}
                    className="relative flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-xs text-[#eaf7fc] outline-none select-none"
                    style={{ height: ROW }}
                  >
                    {row.kind === 'value' ? <Dot tone={row.value!.tone} /> : null}
                    <span className="min-w-0 flex-1 truncate">
                      {row.kind === 'value' ? row.value!.label : row.field.label}
                    </span>
                    {n !== undefined ? (
                      <span className="font-mono text-[11px] tabular-nums text-[#8eb0c3]">{n}</span>
                    ) : null}
                    {row.kind === 'value' ? (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[#7ef2d4]">
                        {chosen ? '✓' : null}
                      </span>
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[#8eb0c3]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default FacetedFilterBar;
