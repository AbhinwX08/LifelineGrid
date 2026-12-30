'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { cn } from '../../lib/utils';

const styles = `
.emb-search {
  --base: #072235;
  --ink: #eaf7fc;
  --muted: #8eb0c3;
  --accent: #27e8f2;
  --diameter: 38px;
  --radius: calc(var(--diameter) / 2);
  --duration: 340ms;
  --morph: cubic-bezier(.22, 1, .36, 1);
  --reveal: cubic-bezier(.23, 1, .32, 1);
  --well: linear-gradient(180deg, rgba(4, 18, 30, 0.96), rgba(10, 39, 59, 0.94));
  --inner-rim: inset 0 2px 4px rgba(1, 9, 16, 0.72), inset 0 1px 0 rgba(0, 0, 0, 0.35), inset 0 -1px 0 rgba(39, 232, 242, 0.24), 0 0 0 1px rgba(23, 68, 91, 0.95);
  position: relative;
  width: var(--diameter);
  height: var(--diameter);
  margin: 0;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  border-radius: var(--radius);
  transition: width var(--duration) var(--morph), box-shadow var(--duration) var(--morph);
  pointer-events: auto;
  font-family: var(--font-sans);
}
.emb-search[data-open=true] {
  width: min(var(--expanded-width, 300px), calc(100vw - 140px));
  box-shadow: 0 0 18px -8px rgba(39, 232, 242, 0.45);
}
.emb-search *, .emb-search *::before { box-sizing: border-box; }
.emb-search__surface {
  position: absolute;
  inset: 0;
  border-radius: var(--radius);
  background: var(--well);
  box-shadow: var(--inner-rim);
  transition: box-shadow var(--duration) var(--morph);
}
.emb-search[data-open=true] .emb-search__surface {
  box-shadow: inset 0 2px 4px rgba(1, 9, 16, 0.75), inset 0 -1px 0 rgba(39, 232, 242, 0.35), 0 0 0 1px rgba(39, 232, 242, 0.55);
}
.emb-search button {
  appearance: none;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  color: var(--ink);
  display: grid;
  place-items: center;
  border-radius: 50%;
}
.emb-search button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -3px;
}
.emb-search__trigger {
  position: absolute;
  inset: 0 auto auto 0;
  width: var(--diameter);
  height: var(--diameter);
  pointer-events: auto;
  color: #a9c2d0;
  transition: color 160ms var(--reveal);
}
.emb-search__trigger:hover,
.emb-search[data-open=true] .emb-search__trigger {
  color: var(--accent);
}
.emb-search svg { stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
.emb-search__trigger svg {
  width: 16px;
  height: 16px;
  stroke-width: 2.1;
  transition: transform 160ms var(--reveal);
}
.emb-search__trigger:active svg { transform: scale(.92); }
.emb-search__input, .emb-search__close {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  transition: transform var(--duration) var(--morph), opacity 120ms ease-out;
}
.emb-search__input {
  transform: translateX(10px);
  appearance: none;
  border: 0;
  outline: none;
  background: transparent;
  inset: 0 34px 0 var(--diameter);
  width: calc(100% - var(--diameter) - 34px);
  min-width: 0;
  margin: 0;
  padding: 0;
  font-size: 12px;
  line-height: 1.2;
  color: var(--ink);
  caret-color: var(--accent);
}
.emb-search__input::-webkit-search-cancel-button { appearance: none; }
.emb-search__input::placeholder { color: var(--muted); opacity: 1; }
.emb-search button.emb-search__close {
  transform: translateX(-6px);
  right: 3px;
  top: calc(50% - 16px);
  width: 32px;
  height: 32px;
  color: #9db9c9;
}
.emb-search button.emb-search__close:hover { color: var(--ink); }
.emb-search__close svg { width: 13px; height: 13px; stroke-width: 1.8; }
.emb-search[data-open=true] :is(.emb-search__input, .emb-search__close) {
  pointer-events: auto;
  opacity: 1;
  transform: translateX(0);
  transition: transform var(--duration) var(--morph), opacity 180ms 80ms ease-out;
}
.emb-search[data-instant=true],
.emb-search[data-instant=true] *,
.emb-search[data-instant=true] *::before { transition: none; }
@media (prefers-reduced-motion: reduce) {
  .emb-search, .emb-search *, .emb-search *::before { transition: none !important; }
}
`;

export interface EmbossedSearchProps {
  onSearch: (query: string) => void;
  onQueryChange?: (query: string) => void;
  onOpenChange?: (open: boolean) => void;
  value?: string;
  placeholder?: string;
  label?: string;
  className?: string;
}

export function EmbossedSearch({
  onSearch,
  onQueryChange,
  onOpenChange,
  value,
  placeholder = 'Search hospitals, units, missions…',
  label = 'Search authorized platform records',
  className,
}: EmbossedSearchProps) {
  const [open, setOpen] = useState(false);
  const [internalQuery, setInternalQuery] = useState('');
  const [instant, setInstant] = useState(false);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const query = value ?? internalQuery;

  useLayoutEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  function updateQuery(next: string) {
    if (value === undefined) setInternalQuery(next);
    onQueryChange?.(next);
  }

  function close(fromKeyboard: boolean) {
    setInstant(fromKeyboard);
    setOpen(false);
    updateQuery('');
    onOpenChange?.(false);
    if (fromKeyboard) triggerRef.current?.focus({ preventScroll: true });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.trim()) onSearch(query.trim());
    else inputRef.current?.focus();
  }

  function handleKey(event: KeyboardEvent<HTMLFormElement>) {
    if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  }

  return (
    <form
      className={cn('emb-search', className)}
      data-open={open}
      data-instant={instant}
      role="search"
      aria-label={label}
      onSubmit={submit}
      onKeyDown={handleKey}
    >
      <style>{styles}</style>
      <div className="emb-search__surface" aria-hidden="true" />
      <button
        ref={triggerRef}
        className="emb-search__trigger"
        type="button"
        aria-label={open ? 'Submit search' : 'Open search'}
        aria-expanded={open}
        aria-controls={inputId}
        onClick={(event) => {
          if (open) {
            event.currentTarget.form?.requestSubmit();
          } else {
            setInstant(event.detail === 0);
            setOpen(true);
            onOpenChange?.(true);
          }
        }}
      >
        <svg viewBox="0 0 32 32" aria-hidden="true" fill="none">
          <circle cx="13.6" cy="13.6" r="8.4" />
          <path d="m20 20 6.8 6.8" />
        </svg>
      </button>
      <input
        id={inputId}
        ref={inputRef}
        className="emb-search__input"
        type="search"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        disabled={!open}
        value={query}
        onChange={(event) => updateQuery(event.target.value)}
      />
      <button
        type="button"
        className="emb-search__close"
        aria-label="Close search"
        disabled={!open}
        onClick={(event) => close(event.detail === 0)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" fill="none">
          <path d="m5 5 10 10M15 5 5 15" />
        </svg>
      </button>
    </form>
  );
}
