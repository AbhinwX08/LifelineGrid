import type { ReactNode } from 'react';
import {
  Compass,
  Crosshair,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { SHARED_MAP_STYLES, type SharedMapStyleKey } from './map3dCore';

interface Map3DStyleSwitcherProps {
  value: SharedMapStyleKey;
  onChange: (next: SharedMapStyleKey) => void;
  includeDaySlate?: boolean;
  className?: string;
}

export function Map3DStyleSwitcher({
  value,
  onChange,
  includeDaySlate = false,
  className = '',
}: Map3DStyleSwitcherProps) {
  const options = includeDaySlate
    ? SHARED_MAP_STYLES
    : SHARED_MAP_STYLES.filter((opt) => opt.key !== 'day_slate');

  return (
    <div
      className={`lg-gis-pill pointer-events-auto inline-flex items-center gap-0.5 rounded-lg p-0.5 text-[10px] ${className}`}
      role="group"
      aria-label="Map visual style"
    >
      <Layers className="mx-1 h-3 w-3 shrink-0 text-[#7cd4e0]" aria-hidden="true" />
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          aria-pressed={value === opt.key}
          onClick={() => onChange(opt.key)}
          className={`cursor-pointer rounded-md px-2 py-0.5 font-bold transition-colors ${
            value === opt.key
              ? 'bg-[#0e3f54] text-[#27e8f2]'
              : 'text-[#96b3c4] hover:text-[#eaf7fc]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

interface Map3DCameraRailProps {
  is3D: boolean;
  onToggle3D: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetNorth: () => void;
  onResetView: () => void;
  focusAction?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
  };
  className?: string;
}

export function Map3DCameraRail({
  is3D,
  onToggle3D,
  onZoomIn,
  onZoomOut,
  onResetNorth,
  onResetView,
  focusAction,
  className = '',
}: Map3DCameraRailProps) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`} role="group" aria-label="Map camera controls">
      <button
        type="button"
        onClick={onToggle3D}
        aria-pressed={is3D}
        aria-label={
          is3D
            ? '3D view active — switch to 2D flat view'
            : '2D view active — switch to 3D tilted view'
        }
        title={is3D ? 'Switch to 2D flat view' : 'Switch to 3D tilted view'}
        className={`flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg border font-mono text-[10px] font-bold backdrop-blur-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] ${
          is3D
            ? 'border-[#27e8f2]/65 bg-[#0c354b]/95 text-[#27e8f2]'
            : 'border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc] hover:border-[#27e8f2]/60'
        }`}
      >
        {is3D ? '3D' : '2D'}
      </button>
      <button
        type="button"
        onClick={onZoomIn}
        aria-label="Zoom in map"
        title="Zoom in"
        className="lg-gis-ctrl-btn"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onZoomOut}
        aria-label="Zoom out map"
        title="Zoom out"
        className="lg-gis-ctrl-btn"
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onResetNorth}
        aria-label="Reset compass north"
        title="Reset north"
        className="lg-gis-ctrl-btn"
      >
        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onResetView}
        aria-label="Reset camera view"
        title="Reset view"
        className="lg-gis-ctrl-btn"
      >
        <RotateCcw className="h-3 w-3" aria-hidden="true" />
      </button>
      {focusAction ? (
        <button
          type="button"
          onClick={focusAction.onClick}
          disabled={focusAction.disabled}
          aria-label={focusAction.label}
          title={focusAction.label}
          className="lg-gis-ctrl-btn text-[#27e8f2]"
        >
          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export function Map3DLoadingOverlay({ label = 'Initializing 3D MapLibre command canvas…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#041422]/85 text-xs text-[#9cf4fa]"
    >
      <span className="inline-flex items-center gap-2 rounded-full border border-[#17445b] bg-[#061c2c]/95 px-3 py-1.5 font-mono text-[10.5px]">
        <span className="lg-gis-pulse-dot h-2 w-2 rounded-full bg-[#27e8f2]" aria-hidden="true" />
        {label}
      </span>
    </div>
  );
}

interface Map3DErrorBannerProps {
  message: string;
  onSwitchToList?: () => void;
}

export function Map3DErrorBanner({ message, onSwitchToList }: Map3DErrorBannerProps) {
  return (
    <div
      role="alert"
      className="absolute inset-x-3 top-12 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ffb547]/50 bg-[#2a1f10]/95 px-3 py-2 text-xs text-[#fde68a] shadow-lg backdrop-blur-md"
    >
      <span>{message}</span>
      {onSwitchToList ? (
        <button
          type="button"
          onClick={onSwitchToList}
          className="cursor-pointer rounded-md border border-[#ffb547]/50 bg-[#ffb547]/15 px-2 py-0.5 text-[10px] font-bold text-[#ffe5b4] hover:bg-[#ffb547]/25"
        >
          Open List View
        </button>
      ) : null}
    </div>
  );
}

interface Map3DPopupCardProps {
  kindIcon?: ReactNode;
  kindLabel: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footerAction?: ReactNode;
  className?: string;
}

export function Map3DPopupCard({
  kindIcon,
  kindLabel,
  title,
  subtitle,
  onClose,
  children,
  footerAction,
  className = '',
}: Map3DPopupCardProps) {
  return (
    <div
      role="dialog"
      aria-label={`${kindLabel} details: ${title}`}
      className={`lg-gis-popover rounded-xl p-3 text-xs ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-[#27e8f2]">
            {kindIcon}
            <span>{kindLabel}</span>
          </p>
          <p className="truncate font-bold text-[#eaf7fc]">{title}</p>
          {subtitle ? <p className="font-mono text-[10px] text-[#8eb0c3]">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close entity details"
          className="cursor-pointer rounded p-0.5 text-[#96b3c4] hover:bg-white/10 hover:text-[#eaf7fc] focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2">{children}</div>
      {footerAction ? <div className="mt-2.5">{footerAction}</div> : null}
    </div>
  );
}

export interface MapLegendItem {
  label: string;
  color?: string;
  shape?: 'dot' | 'square' | 'diamond' | 'dashed-line';
  icon?: ReactNode;
}

interface Map3DFooterBarProps {
  legend: ReadonlyArray<MapLegendItem>;
  unlocatedCount?: number;
  provenanceText: string;
  className?: string;
}

export function Map3DFooterBar({
  legend,
  unlocatedCount = 0,
  provenanceText,
  className = '',
}: Map3DFooterBarProps) {
  return (
    <div
      className={`lg-gis-pill flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-[10px] text-[#c6dce8] ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        {legend.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1">
            {item.icon ? (
              item.icon
            ) : item.shape === 'dashed-line' ? (
              <span
                className="inline-block h-0 w-3 border-t-2 border-dashed"
                style={{ borderColor: item.color ?? '#27e8f2' }}
                aria-hidden="true"
              />
            ) : item.shape === 'square' ? (
              <span
                className="h-2 w-2 rounded-[2px]"
                style={{ backgroundColor: item.color ?? '#27e8f2' }}
                aria-hidden="true"
              />
            ) : item.shape === 'diamond' ? (
              <span
                className="h-2 w-2 rotate-45"
                style={{ backgroundColor: item.color ?? '#f59e0b' }}
                aria-hidden="true"
              />
            ) : (
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: item.color ?? '#27e8f2' }}
                aria-hidden="true"
              />
            )}
            <span>{item.label}</span>
          </span>
        ))}
        {unlocatedCount > 0 ? (
          <span className="font-mono text-[9px] text-[#96b3c4]">{unlocatedCount} unlocated</span>
        ) : null}
      </div>
      <span className="font-mono text-[9px] text-[#ffd38f]">{provenanceText}</span>
    </div>
  );
}
