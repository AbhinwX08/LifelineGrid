import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, X, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';
import { openWorkspaceInNewTab } from '../../utils/open-workspace-tab';

export interface FolderPreviewItem {
  id: string;
  title: string;
  subtitle?: string;
  image?: string;
  accentGradient?: string;
}

const DEFAULT_FALLBACK_IMAGE = '/assets/dispatcher/dark-city-map.jpg';

interface PreviewCardProps {
  item: FolderPreviewItem;
  delay: number;
  isVisible: boolean;
  index: number;
  totalCount: number;
  reducedMotion: boolean;
  onClick: () => void;
  isSelected: boolean;
}

const PreviewCard = forwardRef<HTMLButtonElement, PreviewCardProps>(
  ({ item, delay, isVisible, index, totalCount, reducedMotion, onClick, isSelected }, ref) => {
    const middleIndex = (totalCount - 1) / 2;
    const factor = totalCount > 1 ? (index - middleIndex) / middleIndex : 0;

    const rotation = factor * 18;
    const translationX = factor * 82;
    const translationY = Math.abs(factor) * 10;

    return (
      <button
        ref={ref}
        type="button"
        tabIndex={isVisible ? 0 : -1}
        aria-label={`Preview ${item.title}`}
        className={cn(
          'group/card absolute h-[116px] w-[92px] cursor-pointer rounded-xl border border-white/25 bg-[#061c2c] p-0 text-left shadow-[0_18px_36px_-10px_rgba(2,6,14,0.92)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#35d6c3]',
          isSelected && 'opacity-0'
        )}
        style={{
          transform: isVisible
            ? `translateY(calc(-94px + ${translationY}px)) translateX(${translationX}px) rotate(${rotation}deg) scale(1)`
            : 'translateY(0px) translateX(0px) rotate(0deg) scale(0.45)',
          opacity: isSelected ? 0 : isVisible ? 1 : 0,
          transition: reducedMotion
            ? 'none'
            : `transform 580ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, opacity 380ms ease ${delay}ms`,
          zIndex: 10 + index,
          left: '-46px',
          top: '-58px',
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        <div
          className={cn(
            'relative h-full w-full overflow-hidden rounded-lg',
            !reducedMotion &&
              'transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:-translate-y-4 group-hover/card:scale-110'
          )}
          style={item.accentGradient ? { background: item.accentGradient } : undefined}
        >
          {item.image ? (
            <img
              src={item.image}
              alt={item.title}
              loading="lazy"
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE;
              }}
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-[#030e19]/95 via-[#030e19]/35 to-transparent" />
          <p className="absolute right-1.5 bottom-1.5 left-1.5 truncate font-mono text-[8px] font-bold uppercase tracking-tight text-[#eef7fc]">
            {item.title}
          </p>
        </div>
      </button>
    );
  }
);
PreviewCard.displayName = 'PreviewCard';

interface FolderLightboxProps {
  folderTitle: string;
  folderBrand: string;
  ctaTo: string;
  openInNewTab?: boolean;
  items: readonly FolderPreviewItem[];
  currentIndex: number;
  isOpen: boolean;
  sourceRect: DOMRect | null;
  reducedMotion: boolean;
  onClose: () => void;
  onCloseComplete?: () => void;
  onNavigate: (index: number) => void;
}

const FolderLightbox: React.FC<FolderLightboxProps> = ({
  folderTitle,
  folderBrand,
  ctaTo,
  openInNewTab = false,
  items,
  currentIndex,
  isOpen,
  sourceRect,
  reducedMotion,
  onClose,
  onCloseComplete,
  onNavigate,
}) => {
  const [phase, setPhase] = useState<'initial' | 'animating' | 'complete'>('initial');
  const [isClosing, setIsClosing] = useState(false);
  const [shouldRender, setShouldRender] = useState(false);

  const total = items.length;
  const hasNext = currentIndex < total - 1;
  const hasPrev = currentIndex > 0;
  const activeItem = items[currentIndex];

  const handleClose = useCallback(() => {
    setIsClosing(true);
    onClose();
    window.setTimeout(
      () => {
        setIsClosing(false);
        setShouldRender(false);
        setPhase('initial');
        onCloseComplete?.();
      },
      reducedMotion ? 0 : 280
    );
  }, [onClose, onCloseComplete, reducedMotion]);

  useEffect(() => {
    if (!shouldRender) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === 'ArrowRight' && hasNext) onNavigate(currentIndex + 1);
      if (e.key === 'ArrowLeft' && hasPrev) onNavigate(currentIndex - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [shouldRender, handleClose, hasNext, hasPrev, currentIndex, onNavigate]);

  useLayoutEffect(() => {
    if (isOpen && sourceRect) {
      setShouldRender(true);
      setIsClosing(false);
      if (reducedMotion) {
        setPhase('complete');
        return;
      }
      setPhase('initial');
      const raf1 = requestAnimationFrame(() => {
        requestAnimationFrame(() => setPhase('animating'));
      });
      const timer = window.setTimeout(() => setPhase('complete'), 420);
      return () => {
        cancelAnimationFrame(raf1);
        window.clearTimeout(timer);
      };
    }
  }, [isOpen, sourceRect, reducedMotion]);

  if (!shouldRender || !activeItem) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${folderTitle} — ${activeItem.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      onClick={handleClose}
      style={{
        opacity: isClosing ? 0 : 1,
        transition: reducedMotion ? 'none' : 'opacity 260ms ease',
      }}
    >
      <div className="absolute inset-0 bg-[#020a14]/88 backdrop-blur-xl" />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleClose();
        }}
        aria-label="Close preview"
        className="absolute top-5 right-5 z-50 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#27e8f2]/35 bg-[#051828]/90 text-[#eef7fc] shadow-xl transition-colors hover:border-[#27e8f2] hover:bg-[#0d2d44]"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      {hasPrev && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(currentIndex - 1);
          }}
          aria-label="Previous preview"
          className="absolute left-3 z-50 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#27e8f2]/30 bg-[#051828]/90 text-[#eef7fc] shadow-xl transition-colors hover:border-[#27e8f2] hover:bg-[#0d2d44] sm:left-6"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
      )}

      {hasNext && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(currentIndex + 1);
          }}
          aria-label="Next preview"
          className="absolute right-3 z-50 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#27e8f2]/30 bg-[#051828]/90 text-[#eef7fc] shadow-xl transition-colors hover:border-[#27e8f2] hover:bg-[#0d2d44] sm:right-6"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      )}

      <div
        className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-[#27e8f2]/35 bg-[#051828] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        style={{
          transform:
            phase === 'initial' && !isClosing
              ? 'scale(0.92) translateY(14px)'
              : isClosing
                ? 'scale(0.95)'
                : 'scale(1) translateY(0)',
          transition: reducedMotion
            ? 'none'
            : 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1), opacity 300ms ease',
        }}
      >
        <div
          className="relative flex max-h-[68vh] min-h-[280px] w-full items-center justify-center overflow-hidden bg-[#040c18]"
          style={activeItem.accentGradient ? { background: activeItem.accentGradient } : undefined}
        >
          {activeItem.image ? (
            <img
              src={activeItem.image}
              alt={activeItem.title}
              className="max-h-[68vh] w-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE;
              }}
            />
          ) : null}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#051828]/55 via-transparent to-[#051828]/20" />
          <span className="absolute top-3 left-3 rounded-full border border-[#35d6c3]/40 bg-[#080f1c]/85 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-[#91f0e3]">
            {folderBrand}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#17445b] px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-lg font-extrabold text-[#eef7fc]">
              {activeItem.title}
            </h3>
            {activeItem.subtitle ? (
              <p className="mt-0.5 text-xs text-[#a9c2d0]">{activeItem.subtitle}</p>
            ) : null}
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-[#17445b] bg-[#041220] px-2.5 py-1">
                {items.map((it, idx) => (
                  <button
                    key={it.id}
                    type="button"
                    aria-label={`View ${it.title}`}
                    onClick={() => onNavigate(idx)}
                    className={cn(
                      'h-1.5 w-1.5 cursor-pointer rounded-full transition-all',
                      idx === currentIndex ? 'scale-125 bg-[#27e8f2]' : 'bg-[#41657a] hover:bg-[#7ef2ff]'
                    )}
                  />
                ))}
              </div>
              <span className="font-mono text-[10px] text-[#96b3c4]">
                {currentIndex + 1} / {total}
              </span>
            </div>
          </div>

          {openInNewTab ? (
            <a
              href={ctaTo}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleClose}
              aria-label={`Open ${folderTitle} in a new tab`}
              className="lg-pub-cta-violet inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold no-underline"
            >
              <span>Open {folderTitle}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <Link
              to={ctaTo}
              onClick={handleClose}
              className="lg-pub-cta-violet inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold no-underline"
            >
              <span>Open {folderTitle}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

export interface AnimatedFolderTheme {
  gradient: string;
  highlightColor: string;
  tabColor?: string;
  accent: string;
  cardBorder: string;
  hoverBorder: string;
  hoverGlow: string;
  cardSurface?: string;
  cardHoverSurface?: string;
  /** Rich resting background gradient matching the atmospheric top-left bloom from the reference. */
  cardGradient?: string;
  /** Subtle faint diagonal ribbon/wave wash inside the card. */
  waveGlow?: string;
  /** Border/glow tint around the glossy folder flap. */
  folderGlow?: string;
  /** Emblem color displayed on the front flap of the 3D folder. */
  iconColor?: string;
  buttonBg?: string;
  buttonFg?: string;
  buttonBorder?: string;
  buttonHoverBg?: string;
  buttonHoverFg?: string;
  buttonHoverBorder?: string;
}

export interface AnimatedFolderProps {
  title: string;
  brand: string;
  badgeClass?: string;
  ctaTo: string;
  openInNewTab?: boolean;
  assistantLabel?: string;
  items: readonly FolderPreviewItem[];
  gradient?: string;
  theme?: AnimatedFolderTheme;
  /** Icon rendered embossed on the 3D folder front flap and subtly as a background watermark. */
  icon?: LucideIcon;
  /** Optional secondary watermark icon (e.g. faint ECG line or cross). */
  watermarkIcon?: LucideIcon;
  /** Optional custom ECG pulse watermark behind the Patient folder. */
  showEcgWatermark?: boolean;
  className?: string;
}

/**
 * Interactive 3D Folder card adapted from @avanishverma4 (21st.dev) for Lifeline Grid.
 * Opens on hover (desktop), tap (touch), or Enter/Space (keyboard) to fan out preview
 * cards linked to an accessible Lightbox and real workspace route.
 * Decorative background layers are clipped inside their own container so fanned-out
 * preview cards remain 100% visible and unclipped when the folder opens.
 */
export function AnimatedFolder({
  title,
  brand,
  badgeClass,
  ctaTo,
  openInNewTab = false,
  assistantLabel,
  items,
  gradient = 'linear-gradient(135deg, #276a91 0%, #164b70 100%)',
  theme,
  icon: FolderIcon,
  watermarkIcon: WatermarkIcon,
  showEcgWatermark = false,
  className,
}: AnimatedFolderProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [btnHovered, setBtnHovered] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [sourceRect, setSourceRect] = useState<DOMRect | null>(null);
  const [hiddenCardId, setHiddenCardId] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const folderGradient = theme?.gradient ?? gradient;
  const highlightColor = theme?.highlightColor ?? 'rgba(145, 240, 227, 0.72)';
  const tabColor = theme?.tabColor ?? folderGradient;
  const accentColor = theme?.accent ?? '#52d8d1';
  const cardBorder = theme?.cardBorder ?? '#29435b';
  const hoverBorder = theme?.hoverBorder ?? '#48b9c4';
  const hoverGlow = theme?.hoverGlow ?? 'rgba(53, 214, 195, 0.28)';
  const cardSurface = theme?.cardSurface ?? '#101f31';
  const cardHoverSurface = theme?.cardHoverSurface ?? '#14253a';
  const cardGradient =
    theme?.cardGradient ??
    `linear-gradient(155deg, ${cardHoverSurface} 0%, ${cardSurface} 100%)`;
  const waveGlow = theme?.waveGlow ?? hoverGlow;
  const folderGlow = theme?.folderGlow ?? hoverGlow;
  const iconColor = theme?.iconColor ?? '#eef7fc';
  const btnBg = theme?.buttonBg ?? '#112d40';
  const btnFg = theme?.buttonFg ?? '#e8f7ff';
  const btnBorder = theme?.buttonBorder ?? '#286b76';
  const btnHoverBg = theme?.buttonHoverBg ?? '#174c58';
  const btnHoverFg = theme?.buttonHoverFg ?? '#ffffff';
  const btnHoverBorder = theme?.buttonHoverBorder ?? '#43c9bb';

  const activeVisual = isOpen || isHovered;
  const previewItems = items.slice(0, 4);

  const handleCardClick = (item: FolderPreviewItem, index: number) => {
    const el = cardRefs.current[index];
    if (el) setSourceRect(el.getBoundingClientRect());
    setSelectedIndex(index);
    setHiddenCardId(item.id);
  };

  return (
    <>
      <article
        onMouseEnter={() => {
          setIsHovered(true);
          setIsOpen(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          setIsOpen(false);
        }}
        className={cn(
          'group relative flex min-h-[252px] flex-col items-center justify-between rounded-2xl border px-5 pt-6 pb-5 text-center',
          activeVisual ? 'z-30' : 'z-0',
          className
        )}
        style={{
          perspective: '1200px',
          background: cardGradient,
          borderColor: activeVisual ? hoverBorder : cardBorder,
          boxShadow: activeVisual
            ? `0 22px 44px -20px rgba(2,6,14,0.92), 0 0 32px -10px ${hoverGlow}, inset 0 1px 0 ${highlightColor}66`
            : `0 16px 34px -22px rgba(2,6,14,0.9), inset 0 1px 0 ${highlightColor}38`,
          transform: !reducedMotion && activeVisual ? 'translateY(-3px)' : 'translateY(0)',
          transition: reducedMotion
            ? 'none'
            : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), border-color 280ms ease, box-shadow 300ms ease',
        }}
      >
        {/* Clipped decorative layers (kept separate so fanned-out preview cards are never clipped) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          {/* Top-edge luminous rim matching reference */}
          <div
            className="absolute inset-x-0 top-0 h-[1.5px]"
            style={{
              background: `linear-gradient(90deg, ${highlightColor}cc 0%, ${highlightColor}55 45%, transparent 90%)`,
            }}
          />

          {/* Subtle flowing translucent wave behind the folder */}
          <div
            className="absolute -left-12 top-14 h-24 w-[135%] -rotate-6 rounded-full blur-2xl"
            style={{
              background: `linear-gradient(90deg, ${waveGlow} 0%, transparent 72%)`,
              opacity: activeVisual ? 0.6 : 0.38,
              transition: reducedMotion ? 'none' : 'opacity 300ms ease',
            }}
          />

          {/* Right-side faint themed watermark icon */}
          {(WatermarkIcon || FolderIcon) && (
            <div
              className="absolute -right-4 top-6 select-none"
              style={{
                color: highlightColor,
                opacity: activeVisual ? 0.2 : 0.13,
                transform: !reducedMotion && activeVisual ? 'scale(1.04) translateX(-2px)' : 'scale(1)',
                transition: reducedMotion ? 'none' : 'opacity 320ms ease, transform 360ms ease',
              }}
            >
              {WatermarkIcon ? (
                <WatermarkIcon className="h-[112px] w-[112px]" strokeWidth={1.25} />
              ) : FolderIcon ? (
                <FolderIcon className="h-[112px] w-[112px]" strokeWidth={1.25} />
              ) : null}
            </div>
          )}

          {/* Optional faint ECG line behind Patient card */}
          {showEcgWatermark && (
            <>
              <svg
                viewBox="0 0 180 72"
                className="absolute right-0 top-10 h-[72px] w-[150px]"
                style={{
                  color: highlightColor,
                  opacity: activeVisual ? 0.34 : 0.24,
                  transition: reducedMotion ? 'none' : 'opacity 300ms ease',
                }}
              >
                <path
                  d="M0 38 H46 L56 26 L68 58 L80 12 L94 46 L104 34 H180"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div
                className="absolute -left-3 top-6 h-16 w-16 opacity-[0.1]"
                style={{ color: highlightColor }}
              >
                <svg viewBox="0 0 64 64" className="h-full w-full" fill="currentColor">
                  <rect x="24" y="6" width="16" height="52" rx="3" />
                  <rect x="6" y="24" width="52" height="16" rx="3" />
                </svg>
              </div>
            </>
          )}

          {/* Hover boost glow */}
          <div
            className="absolute inset-0 transition-opacity duration-300"
            style={{
              background: `radial-gradient(circle at 46% 30%, ${hoverGlow} 0%, transparent 62%)`,
              opacity: activeVisual ? 0.85 : 0.2,
            }}
          />
        </div>

        {/* 3D Folder Assembly — interactive toggle button kept strictly sibling to PreviewCards & Link */}
        <div
          className="relative z-10 flex h-[142px] w-[190px] items-center justify-center pt-5"
          style={{
            transform: !reducedMotion && activeVisual ? 'translateY(-2px)' : 'translateY(0)',
            transition: reducedMotion ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Emerging Preview Cards (siblings — never nested inside the folder toggle button) */}
          <div
            className="absolute"
            style={{ top: '54%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 20 }}
          >
            {previewItems.map((item, idx) => (
              <PreviewCard
                key={item.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                item={item}
                delay={idx * 45}
                isVisible={isOpen}
                index={idx}
                totalCount={previewItems.length}
                reducedMotion={reducedMotion}
                onClick={() => handleCardClick(item, idx)}
                isSelected={hiddenCardId === item.id}
              />
            ))}
          </div>

          <button
            type="button"
            aria-expanded={isOpen}
            aria-label={`${title} (${brand}) — ${isOpen ? 'collapse' : 'expand'} workspace folder preview`}
            onClick={() => setIsOpen((prev) => !prev)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsOpen(false);
              }
            }}
            className="relative flex h-full w-full cursor-pointer items-center justify-center border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#35d6c3]"
            style={{ zIndex: 30 }}
          >
            {/* Ambient ground shadow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3 h-4 w-32 rounded-full blur-md"
              style={{
                background: 'rgba(2, 6, 14, 0.72)',
                opacity: activeVisual ? 0.92 : 0.68,
                transform: activeVisual ? 'scale(1.06)' : 'scale(1)',
                transition: reducedMotion ? 'none' : 'opacity 300ms ease, transform 300ms ease',
              }}
            />

            {/* Back flap */}
            <div
              aria-hidden="true"
              className="absolute h-[84px] w-[124px] rounded-xl border border-white/20 shadow-md"
              style={{
                background: folderGradient,
                filter: 'brightness(0.8)',
                transformOrigin: 'bottom center',
                transform: isOpen ? 'rotateX(-20deg) scaleY(1.04)' : 'rotateX(0deg) scaleY(1)',
                transition: reducedMotion ? 'none' : 'transform 560ms cubic-bezier(0.16, 1, 0.3, 1)',
                zIndex: 10,
              }}
            />
            {/* Top translucent tab */}
            <div
              aria-hidden="true"
              className="absolute h-3.5 w-12 rounded-t-md border-x border-t border-white/25"
              style={{
                background: tabColor,
                top: 'calc(50% - 42px - 10px)',
                left: 'calc(50% - 62px + 12px)',
                transformOrigin: 'bottom center',
                transform: isOpen ? 'rotateX(-28deg) translateY(-2px)' : 'rotateX(0deg)',
                transition: reducedMotion ? 'none' : 'transform 560ms cubic-bezier(0.16, 1, 0.3, 1)',
                zIndex: 10,
              }}
            />

            {/* Front flap — luminous glass gradient + upper-edge highlight + centered emblem */}
            <div
              aria-hidden="true"
              className="absolute flex h-[84px] w-[124px] items-center justify-center overflow-hidden rounded-xl border"
              style={{
                background: folderGradient,
                borderColor: activeVisual ? highlightColor : `${highlightColor}88`,
                boxShadow: `0 14px 28px -8px rgba(2,6,14,0.88), 0 0 22px -6px ${folderGlow}, inset 0 1px 0 rgba(255,255,255,0.42), inset 0 -1px 0 rgba(0,0,0,0.22)`,
                top: 'calc(50% - 42px + 14px)',
                transformOrigin: 'bottom center',
                transform: isOpen ? 'rotateX(34deg) translateY(10px)' : 'rotateX(0deg)',
                transition: reducedMotion
                  ? 'none'
                  : 'transform 560ms cubic-bezier(0.16, 1, 0.3, 1), border-color 280ms ease, box-shadow 280ms ease',
                zIndex: 30,
              }}
            >
              {/* Top glossy glass sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[55%]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 65%, transparent 100%)',
                }}
              />
              {/* Bright upper-edge highlight line */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2 top-0 h-[1.5px] rounded-full"
                style={{
                  background: `linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.85) 50%, transparent 100%)`,
                }}
              />
              {/* Centered glowing icon emblem */}
              {FolderIcon ? (
                <FolderIcon
                  aria-hidden="true"
                  className="relative z-10 h-10 w-10"
                  strokeWidth={1.85}
                  style={{
                    color: iconColor,
                    filter: `drop-shadow(0 0 10px ${highlightColor}cc)`,
                  }}
                />
              ) : null}
            </div>
          </button>
        </div>

        {/* Folder Metadata & Direct Workspace Link (no subtitle/description below title) */}
        <div className="relative z-10 mt-1 w-full">
          <p
            className={cn('font-mono text-[10px] font-bold uppercase tracking-[0.16em]', badgeClass)}
            style={badgeClass ? undefined : { color: accentColor }}
          >
            {brand}
          </p>
          <h3 className="mt-1 font-display text-[17px] font-bold tracking-[-0.015em] text-[#f3f7fc]">
            {title}
          </h3>

          <div className="mt-3.5 flex flex-col items-center justify-center gap-1.5">
            {openInNewTab ? (
              <a
                href={ctaTo}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open Dashboard — ${assistantLabel ? `${assistantLabel} ` : ''}${title} in a new tab`}
                onClick={(e) => {
                  e.preventDefault();
                  const opened = openWorkspaceInNewTab(ctaTo);
                  setPopupBlocked(!opened);
                }}
                onMouseEnter={() => setBtnHovered(true)}
                onMouseLeave={() => setBtnHovered(false)}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-full border px-4 text-[11.5px] font-semibold no-underline backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#35d6c3] active:scale-[0.98]"
                style={{
                  backgroundColor: btnHovered ? btnHoverBg : btnBg,
                  color: btnHovered ? btnHoverFg : btnFg,
                  borderColor: btnHovered ? btnHoverBorder : btnBorder,
                  boxShadow: btnHovered
                    ? `0 0 20px -4px ${btnHoverBorder}aa, inset 0 1px 0 rgba(255,255,255,0.2)`
                    : '0 6px 16px -6px rgba(2,6,14,0.65), inset 0 1px 0 rgba(255,255,255,0.12)',
                  transition: reducedMotion
                    ? 'none'
                    : 'background-color 220ms ease, color 220ms ease, border-color 220ms ease, box-shadow 220ms ease, transform 160ms ease',
                }}
              >
                <span>Open Dashboard</span>
                <ExternalLink
                  className="h-3 w-3 shrink-0 transition-transform duration-200"
                  style={{
                    transform: !reducedMotion && btnHovered ? 'translate(1px, -1px)' : 'translate(0, 0)',
                  }}
                  aria-hidden="true"
                />
              </a>
            ) : (
              <Link
                to={ctaTo}
                onMouseEnter={() => setBtnHovered(true)}
                onMouseLeave={() => setBtnHovered(false)}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-full border px-4 text-[11.5px] font-semibold no-underline backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#35d6c3] active:scale-[0.98]"
                style={{
                  backgroundColor: btnHovered ? btnHoverBg : btnBg,
                  color: btnHovered ? btnHoverFg : btnFg,
                  borderColor: btnHovered ? btnHoverBorder : btnBorder,
                  boxShadow: btnHovered
                    ? `0 0 20px -4px ${btnHoverBorder}aa, inset 0 1px 0 rgba(255,255,255,0.2)`
                    : '0 6px 16px -6px rgba(2,6,14,0.65), inset 0 1px 0 rgba(255,255,255,0.12)',
                  transition: reducedMotion
                    ? 'none'
                    : 'background-color 220ms ease, color 220ms ease, border-color 220ms ease, box-shadow 220ms ease, transform 160ms ease',
                }}
              >
                <span>Open Dashboard</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 transition-transform duration-200"
                  style={{
                    transform: !reducedMotion && btnHovered ? 'translateX(2px)' : 'translateX(0)',
                  }}
                  aria-hidden="true"
                />
              </Link>
            )}
            {openInNewTab ? (
              <span className="font-mono text-[9.5px] tracking-wide text-[#9db8c9]">
                {assistantLabel ? `${assistantLabel} · ` : ''}Opens in new tab
              </span>
            ) : null}
            {popupBlocked ? (
              <p
                role="alert"
                className="mt-1 rounded-lg border border-[#ffb547]/50 bg-[#2a1d06]/90 px-2.5 py-1.5 text-[10.5px] text-[#ffe1a6]"
              >
                Pop-up blocked by browser.{' '}
                <a
                  href={ctaTo}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPopupBlocked(false)}
                  className="font-bold underline underline-offset-2 hover:text-white"
                >
                  Click here to open in a new tab
                </a>
                .
              </p>
            ) : null}
          </div>
        </div>
      </article>

      <FolderLightbox
        folderTitle={title}
        folderBrand={brand}
        ctaTo={ctaTo}
        openInNewTab={openInNewTab}
        items={items}
        currentIndex={selectedIndex ?? 0}
        isOpen={selectedIndex !== null}
        sourceRect={sourceRect}
        reducedMotion={reducedMotion}
        onClose={() => {
          setSelectedIndex(null);
          setSourceRect(null);
        }}
        onCloseComplete={() => setHiddenCardId(null)}
        onNavigate={(nextIdx) => {
          setSelectedIndex(nextIdx);
          setHiddenCardId(items[nextIdx]?.id ?? null);
        }}
      />
    </>
  );
}
