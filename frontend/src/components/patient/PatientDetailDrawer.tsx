import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface PatientDetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function PatientDetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  children,
  footer,
}: PatientDetailDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex justify-end overflow-hidden bg-[#071923]/45 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-md flex-col overflow-hidden bg-white shadow-[-18px_0_48px_rgba(7,25,35,0.22)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#077d73]/12 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-base font-extrabold text-[#102533]">
                {title}
              </h2>
              {badge}
            </div>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-[#4c6270]">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#c8dad9] bg-white text-[#102533] transition-colors hover:bg-[#e8f6f5]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          tabIndex={0}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 [-webkit-overflow-scrolling:touch] focus:outline-none"
        >
          {children}
        </div>

        {footer ? (
          <div className="shrink-0 border-t border-[#077d73]/12 bg-[#f6fbfa] px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>,
    document.body
  );
}

export function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#077d73]/12 bg-[#f7fbfb] p-3.5">
      <h3 className="font-mono text-[10px] font-bold tracking-wider text-[#4c6270] uppercase">
        {title}
      </h3>
      <div className="mt-2 space-y-1.5 text-xs text-[#172a40]">{children}</div>
    </section>
  );
}

export function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-0.5">
      <span className="shrink-0 text-[#526273]">{label}</span>
      <span className={`text-right font-semibold text-[#102533] ${mono ? 'font-mono text-[11px]' : ''}`}>
        {value}
      </span>
    </div>
  );
}
