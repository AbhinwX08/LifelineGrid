import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LifelineLogo } from '../../brand/LifelineLogo';
import {
  SEEK_STEP_SECONDS,
  SIMULATION_VIDEO_SRC,
  clampSeekTime,
  formatPlaybackTime,
} from './videoPlayerUtils';

export interface PlatformSimulationModalProps {
  open: boolean;
  onClose: () => void;
}

interface VideoElementWithWebkit extends HTMLDivElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface DocumentWithWebkit extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

/**
 * Public Landing Page simulation modal that embeds and plays the exact
 * user-supplied Lifeline Grid MP4 (`enhanced_video_(1)-compressed.mp4`).
 * Mounted lazily only when opened so initial Landing Page load downloads 0 video bytes.
 */
function RealSimulationVideoPlayer({
  onClose,
  titleId,
}: {
  onClose: () => void;
  titleId: string;
}) {
  const playerContainerRef = useRef<VideoElementWithWebkit>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastNonZeroVolumeRef = useRef<number>(0.85);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [hasEnded, setHasEnded] = useState(false);

  // Move initial focus inside dialog and release video resources on unmount
  useEffect(() => {
    closeBtnRef.current?.focus();
    const video = videoRef.current;
    if (video) {
      video.volume = 0.85;
      video.muted = false;
    }
    return () => {
      if (video) {
        try {
          video.pause();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  // Track real fullscreen state
  useEffect(() => {
    const doc = document as DocumentWithWebkit;
    const onFsChange = () => {
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setMediaError(null);
    if (video.paused || video.ended) {
      if (video.ended) {
        video.currentTime = 0;
        setHasEnded(false);
      }
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          setMediaError(
            err instanceof Error
              ? 'Browser prevented playback. Click Play again to start the video.'
              : 'Unable to start video playback.'
          );
          setIsPlaying(false);
        });
      }
    } else {
      video.pause();
    }
  }, []);

  const replayFromStart = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setMediaError(null);
    setHasEnded(false);
    video.currentTime = 0;
    setCurrentTime(0);
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        setIsPlaying(false);
      });
    }
  }, []);

  const seekBy = useCallback((deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const total = Number.isFinite(video.duration) ? video.duration : duration;
    const next = clampSeekTime(video.currentTime + deltaSeconds, total);
    video.currentTime = next;
    setCurrentTime(next);
    if (next < total) setHasEnded(false);
  }, [duration]);

  const handleScrub = useCallback((nextTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    const total = Number.isFinite(video.duration) ? video.duration : duration;
    const clamped = clampSeekTime(nextTime, total);
    video.currentTime = clamped;
    setCurrentTime(clamped);
    if (clamped < total) setHasEnded(false);
  }, [duration]);

  const handleVolumeChange = useCallback((nextVol: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(1, nextVol));
    video.volume = clamped;
    video.muted = clamped === 0;
    if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
    setVolume(clamped);
    setIsMuted(clamped === 0);
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      const restore = lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 0.85;
      video.muted = false;
      video.volume = restore;
      setIsMuted(false);
      setVolume(restore);
    } else {
      lastNonZeroVolumeRef.current = video.volume;
      video.muted = true;
      setIsMuted(true);
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const doc = document as DocumentWithWebkit;
    const el = playerContainerRef.current;
    if (!el) return;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
      else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {});
    } else if (el.webkitRequestFullscreen) {
      void el.webkitRequestFullscreen();
    }
  }, []);

  // Keyboard shortcuts while the modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isRange = target?.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range';

      if (e.key === 'Escape') {
        e.preventDefault();
        const doc = document as DocumentWithWebkit;
        if (doc.fullscreenElement || doc.webkitFullscreenElement) {
          void doc.exitFullscreen?.();
        } else {
          onClose();
        }
        return;
      }
      if (isRange) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        if (target?.tagName === 'BUTTON' && e.key === ' ') return;
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-SEEK_STEP_SECONDS);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(SEEK_STEP_SECONDS);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, seekBy, toggleFullscreen, toggleMute, togglePlay]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#27e8f2]/35 bg-[#04101c] shadow-[0_32px_90px_-16px_rgba(0,0,0,0.9),0_0_50px_-24px_rgba(39,232,242,0.45)]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#071a2b]/95 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <LifelineLogo size={28} />
          <div className="min-w-0">
            <h2
              id={titleId}
              className="truncate font-display text-sm font-extrabold tracking-wide text-[#eef7fc] sm:text-base"
            >
              Lifeline Grid · Platform Simulation
            </h2>
            <p className="truncate text-[11px] text-[#96b3c4]">
              Official demonstration video · No sign-in required
            </p>
          </div>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close simulation video"
          className="cursor-pointer rounded-xl border border-[#1d4c66] bg-[#0a2438] p-2 text-[#c6dce8] transition-colors hover:border-[#27e8f2]/70 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Video Player Surface (also fullscreen target so custom controls stay available) */}
      <div
        ref={playerContainerRef}
        className={`relative flex flex-col bg-[#020811] ${isFullscreen ? 'h-screen w-screen justify-between' : ''}`}
      >
        <div className={`relative flex w-full items-center justify-center bg-black ${isFullscreen ? 'min-h-0 flex-1' : 'aspect-video max-h-[68vh]'}`}>
          <video
            ref={videoRef}
            src={SIMULATION_VIDEO_SRC}
            playsInline
            preload="metadata"
            aria-label="Lifeline Grid platform simulation video"
            onClick={togglePlay}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setDuration(Number.isFinite(v.duration) ? v.duration : 0);
              setIsBuffering(false);
              setMediaError(null);
            }}
            onDurationChange={(e) => {
              const v = e.currentTarget;
              setDuration(Number.isFinite(v.duration) ? v.duration : 0);
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              setCurrentTime(v.currentTime);
              if (v.buffered.length > 0) {
                setBufferedEnd(v.buffered.end(v.buffered.length - 1));
              }
            }}
            onProgress={(e) => {
              const v = e.currentTarget;
              if (v.buffered.length > 0) {
                setBufferedEnd(v.buffered.end(v.buffered.length - 1));
              }
            }}
            onPlay={() => {
              setIsPlaying(true);
              setHasEnded(false);
            }}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false);
              setHasEnded(true);
            }}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => setIsBuffering(false)}
            onPlaying={() => setIsBuffering(false)}
            onVolumeChange={(e) => {
              const v = e.currentTarget;
              setVolume(v.volume);
              setIsMuted(v.muted);
            }}
            onError={() => {
              setIsBuffering(false);
              setIsPlaying(false);
              setMediaError('Unable to load the simulation video. Please check network connection and retry.');
            }}
            className="h-full w-full cursor-pointer object-contain"
          />

          {/* Buffering Spinner */}
          {isBuffering && !mediaError ? (
            <div
              aria-live="polite"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30"
            >
              <Loader2 className="h-9 w-9 animate-spin text-[#27e8f2]" aria-label="Loading video" />
            </div>
          ) : null}

          {/* Big Center Play/Replay Overlay when paused & ready */}
          {!isPlaying && !isBuffering && !mediaError ? (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={hasEnded ? 'Replay video' : 'Play video'}
              className="absolute flex h-16 w-16 cursor-pointer items-center justify-center rounded-full border border-[#27e8f2]/65 bg-[#061c2e]/85 text-[#eef7fc] shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-sm transition-transform hover:scale-105 hover:bg-[#0b3a55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
            >
              {hasEnded ? (
                <RotateCcw className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Play className="ml-0.5 h-7 w-7 fill-current" aria-hidden="true" />
              )}
            </button>
          ) : null}

          {/* Error Banner */}
          {mediaError ? (
            <div
              role="alert"
              className="absolute inset-x-4 top-1/2 mx-auto flex max-w-md -translate-y-1/2 flex-col items-center gap-2 rounded-2xl border border-[#ff4d61]/50 bg-[#2a1219]/95 px-5 py-4 text-center text-xs text-[#fecdd3]"
            >
              <AlertCircle className="h-6 w-6 text-[#fb7185]" aria-hidden="true" />
              <p>{mediaError}</p>
              <button
                type="button"
                onClick={togglePlay}
                className="mt-1 cursor-pointer rounded-full border border-[#ff7888]/60 bg-[#ff4d61]/20 px-4 py-1.5 text-xs font-bold text-white hover:bg-[#ff4d61]/35"
              >
                Retry Playback
              </button>
            </div>
          ) : null}
        </div>

        {/* Complete Real HTML5 Video Controls Bar */}
        <div className="shrink-0 space-y-2.5 border-t border-[#17445b]/80 bg-[#071a2b]/98 px-4 py-3 sm:px-5">
          {/* Interactive Progress Bar + Buffered Track */}
          <div className="flex items-center gap-3">
            <span
              data-testid="video-elapsed-time"
              className="w-10 shrink-0 font-mono text-[11px] font-semibold text-[#eef7fc] tabular-nums"
            >
              {formatPlaybackTime(currentTime)}
            </span>

            <div className="relative flex flex-1 items-center py-1">
              <div className="pointer-events-none h-1.5 w-full overflow-hidden rounded-full bg-[#15394f]">
                <div
                  className="h-full bg-[#2b6b88] transition-[width] duration-150"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="relative -mt-1.5 h-full bg-[#27e8f2]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.1}
                value={duration > 0 ? Math.min(currentTime, duration) : 0}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Video progress bar"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              />
            </div>

            <span
              data-testid="video-total-duration"
              className="w-10 shrink-0 text-right font-mono text-[11px] font-semibold text-[#96b3c4] tabular-nums"
            >
              {formatPlaybackTime(duration)}
            </span>
          </div>

          {/* Primary Buttons Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left Transport Controls */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#27e8f2]/55 bg-[#0b7285] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#0d889e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={replayFromStart}
                aria-label="Replay from beginning"
                title="Replay from beginning"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1d4c66] bg-[#0a2438] px-2.5 py-1.5 text-[11px] font-semibold text-[#d6eaf5] transition-colors hover:border-[#27e8f2]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Replay</span>
              </button>

              <button
                type="button"
                onClick={() => seekBy(-SEEK_STEP_SECONDS)}
                aria-label="Back 10 seconds"
                title="Back 10 seconds"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1d4c66] bg-[#0a2438] px-2.5 py-1.5 text-[11px] font-semibold text-[#d6eaf5] transition-colors hover:border-[#27e8f2]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>-10s</span>
              </button>

              <button
                type="button"
                onClick={() => seekBy(SEEK_STEP_SECONDS)}
                aria-label="Forward 10 seconds"
                title="Forward 10 seconds"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1d4c66] bg-[#0a2438] px-2.5 py-1.5 text-[11px] font-semibold text-[#d6eaf5] transition-colors hover:border-[#27e8f2]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              >
                <span>+10s</span>
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Right Audio & Fullscreen Controls */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-[#1d4c66] bg-[#0a2438] px-2.5 py-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                  className="cursor-pointer text-[#d6eaf5] transition-colors hover:text-[#27e8f2] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#27e8f2]"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-[#fca5a5]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="h-1 w-16 cursor-pointer accent-[#27e8f2] sm:w-20"
                />
              </div>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1d4c66] bg-[#0a2438] px-2.5 py-1.5 text-[11px] font-semibold text-[#d6eaf5] transition-colors hover:border-[#27e8f2]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PlatformSimulationModal({ open, onClose }: PlatformSimulationModalProps) {
  const uid = useId();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${uid}-title`}
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020811]/90 p-3 backdrop-blur-md sm:p-6"
        >
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex w-full justify-center"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <RealSimulationVideoPlayer onClose={onClose} titleId={`${uid}-title`} />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
