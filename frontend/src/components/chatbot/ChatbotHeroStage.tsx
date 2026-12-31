import { useState } from 'react';
import {
  Activity,
  AudioLines,
  Building2,
  ChevronDown,
  Heart,
  Radar,
  Shield,
  Sparkles,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { ChatbotVisualThemeConfig } from '../../config/chatbot-identities.config';

interface ChatbotHeroStageProps {
  assistantName: string;
  avatarSrc: string | null;
  visual: ChatbotVisualThemeConfig;
  providerAvailable: boolean;
  voiceMode: boolean;
  speechSupported: boolean;
  volume: number;
  activeVoiceName: string | null;
  onToggleVoiceMode: (next: boolean) => void;
  onVolumeChange: (next: number) => void;
}

function renderMotifIcon(motif: ChatbotVisualThemeConfig['heroDecorativeMotif'], color: string) {
  const cls = 'h-5 w-5 opacity-75';
  const style = { color, filter: `drop-shadow(0 0 8px ${color}88)` };
  switch (motif) {
    case 'heart':
      return <Heart className={cls} style={style} strokeWidth={1.7} aria-hidden="true" />;
    case 'radar':
      return <Radar className={cls} style={style} strokeWidth={1.7} aria-hidden="true" />;
    case 'zap':
      return <Zap className={cls} style={style} strokeWidth={1.7} aria-hidden="true" />;
    case 'hospital':
      return <Building2 className={cls} style={style} strokeWidth={1.7} aria-hidden="true" />;
    case 'activity':
      return <Activity className={cls} style={style} strokeWidth={1.7} aria-hidden="true" />;
    case 'shield':
      return <Shield className={cls} style={style} strokeWidth={1.7} aria-hidden="true" />;
  }
}

/**
 * Full-bleed atmospheric welcome stage matching the reference image:
 * - Layered translucent cyan aurora/wave ribbons
 * - Centered glowing halo ring + orbit arcs + real 512×512 bust portrait (or honest HV initials)
 * - Floating Online status pill (left), speech-bubble greeting (top-right), interactive Voice pill (bottom-right)
 * - Bold uppercase identity name + accent personality tagline anchored over the wave fade
 */
export function ChatbotHeroStage({
  assistantName,
  avatarSrc,
  visual,
  providerAvailable,
  voiceMode,
  speechSupported,
  volume,
  activeVoiceName,
  onToggleVoiceMode,
  onVolumeChange,
}: ChatbotHeroStageProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const showPortrait = Boolean(avatarSrc) && !imgFailed;

  return (
    <div className="lg-chat-hero-stage relative shrink-0 overflow-hidden px-4 pt-1.5 pb-2">
      {/* Layered sweeping aurora wave ribbons (matches reference background energy) */}
      <svg
        viewBox="0 0 520 190"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`wave-a-${visual.assistantId}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={visual.wavePrimaryHex} stopOpacity="0.06" />
            <stop offset="32%" stopColor={visual.waveSecondaryHex} stopOpacity="0.28" />
            <stop offset="68%" stopColor={visual.wavePrimaryHex} stopOpacity="0.22" />
            <stop offset="100%" stopColor={visual.waveSecondaryHex} stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id={`wave-b-${visual.assistantId}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={visual.waveSecondaryHex} stopOpacity="0.04" />
            <stop offset="48%" stopColor={visual.wavePrimaryHex} stopOpacity="0.32" />
            <stop offset="86%" stopColor={visual.waveSecondaryHex} stopOpacity="0.18" />
            <stop offset="100%" stopColor={visual.wavePrimaryHex} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path
          d="M-20,126 C90,72 175,160 285,112 C375,72 440,136 540,86 L540,195 L-20,195 Z"
          fill={`url(#wave-a-${visual.assistantId})`}
        />
        <path
          d="M-20,148 C105,108 190,174 300,134 C395,100 455,152 540,118 L540,195 L-20,195 Z"
          fill={`url(#wave-b-${visual.assistantId})`}
        />
        <path
          d="M-10,122 C110,82 205,148 310,104 C405,64 468,118 530,88"
          fill="none"
          stroke={visual.waveSecondaryHex}
          strokeOpacity="0.30"
          strokeWidth="1.2"
        />
      </svg>

      {/* Center Stage Composition */}
      <div className="relative z-10 flex min-h-[146px] items-center justify-center sm:min-h-[162px]">
        {/* Left Floating Online Status Pill + Decorative Motif */}
        <div className="absolute top-3 left-0 flex flex-col items-start gap-3 sm:top-5">
          <div className="lg-chat-glass-card rounded-xl px-2.5 py-1.5 backdrop-blur-md">
            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  providerAvailable
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                    : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                }`}
              />
              <span
                className={`text-[11px] font-semibold leading-none ${
                  providerAvailable ? 'text-emerald-300' : 'text-rose-200'
                }`}
              >
                {providerAvailable ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="mt-1 hidden text-[10px] leading-none text-[#c3dce9] sm:block">
              {providerAvailable ? visual.statusCaption : 'Local fallback'}
            </p>
          </div>
          <div className="ml-8 hidden -rotate-12 sm:block">
            {renderMotifIcon(visual.heroDecorativeMotif, visual.borderGlowHex)}
          </div>
        </div>

        {/* Centered Glowing Halo + Orbit Ring + Real Portrait */}
        <div className="relative flex flex-col items-center">
          {/* Outer atmospheric halo & motion accent ticks */}
          <div
            className="pointer-events-none absolute -top-2 h-[144px] w-[144px] rounded-full sm:h-[156px] sm:w-[156px]"
            style={{
              background: `radial-gradient(circle, rgba(${visual.glowRgb}, 0.28) 0%, rgba(${visual.glowRgb}, 0.08) 54%, transparent 74%)`,
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute top-0 h-[126px] w-[126px] rounded-full border sm:h-[138px] sm:w-[138px]"
            style={{
              borderColor: `rgba(${visual.glowRgb}, 0.34)`,
              boxShadow: `0 0 24px -4px rgba(${visual.glowRgb}, 0.32)`,
            }}
            aria-hidden="true"
          />
          {/* Subtle top-left energy ticks like reference (hidden on narrow mobile to avoid Online badge overlap) */}
          <svg
            viewBox="0 0 36 30"
            className="pointer-events-none absolute -top-1 -left-8 hidden h-6 w-7 sm:-left-10 sm:block"
            aria-hidden="true"
          >
            <path
              d="M12,4 L18,16 M2,14 L14,21"
              stroke={visual.borderGlowHex}
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.88"
            />
          </svg>

          {/* Actual Assistant Bust Portrait or Honest HAVEN Emblem */}
          {showPortrait ? (
            <div
              className="lg-chat-hero-portrait-mask relative z-10 h-[126px] w-[126px] overflow-hidden rounded-full border bg-[#072035] shadow-[0_14px_34px_-10px_rgba(0,0,0,0.85)] sm:h-[138px] sm:w-[138px]"
              style={{
                borderColor: `rgba(${visual.glowRgb}, 0.62)`,
                boxShadow: `0 0 26px -4px rgba(${visual.glowRgb}, 0.45), 0 14px 30px -10px rgba(0,0,0,0.88)`,
              }}
            >
              <picture className="h-full w-full">
                {avatarSrc!.startsWith('/assets/chatbot-avatars/') && avatarSrc!.endsWith('.png') ? (
                  <source srcSet={avatarSrc!.replace(/\.png$/i, '.webp')} type="image/webp" />
                ) : null}
                <img
                  src={avatarSrc!}
                  alt={visual.altText}
                  loading="eager"
                  decoding="async"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full scale-[1.06] object-cover object-top"
                />
              </picture>
            </div>
          ) : (
            <div
              className="relative z-10 flex h-[122px] w-[122px] flex-col items-center justify-center rounded-full border-2 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.85)] sm:h-[134px] sm:w-[134px]"
              style={{
                background: `radial-gradient(circle at 32% 28%, ${visual.accentHex} 0%, ${visual.wavePrimaryHex} 100%)`,
                borderColor: `rgba(${visual.glowRgb}, 0.72)`,
                boxShadow: `0 0 28px -4px rgba(${visual.glowRgb}, 0.45)`,
              }}
              role="img"
              aria-label={visual.altText}
            >
              <span className="text-3xl font-extrabold tracking-wider text-white drop-shadow">
                {visual.fallbackInitials}
              </span>
              <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-widest text-white/85">
                {visual.dashboardLabel}
              </span>
            </div>
          )}

          {/* Centered Bold Name + Personality Tagline */}
          <h3 className="relative z-20 -mt-2 text-[22px] font-extrabold leading-tight tracking-[0.06em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] sm:text-[24px]">
            {assistantName}
          </h3>
          <p
            className="relative z-20 mt-0.5 text-center text-[12px] font-medium tracking-wide"
            style={{ color: visual.borderGlowHex }}
          >
            {visual.personalityTagline}
          </p>
        </div>

        {/* Right Floating Speech Bubble Callout */}
        <div className="lg-chat-float-subtle absolute top-1 right-0 z-20 sm:top-2">
          <div className="lg-chat-speech-bubble relative rounded-2xl px-3 py-2 text-left backdrop-blur-md">
            <p className="text-[11.5px] font-medium leading-tight text-[#eaf6fc]">
              {visual.greetingLine}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[11.5px] font-medium leading-tight text-[#eaf6fc]">
              <span>I&apos;m</span>
              <span className="font-bold" style={{ color: visual.borderGlowHex }}>
                {visual.displayName}
              </span>
              <Sparkles className="h-3 w-3 text-amber-300" aria-hidden="true" />
            </p>
            {/* Bubble tail pointing toward center portrait */}
            <span
              className="absolute -bottom-[6px] left-4 h-3 w-3 rotate-45 border-r border-b bg-[#061828]"
              style={{ borderColor: `rgba(${visual.glowRgb}, 0.40)` }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Right Floating Interactive Voice On / Off Pill */}
        <div className="absolute right-0 bottom-7 z-20">
          <div className="relative">
            <button
              type="button"
              disabled={!speechSupported}
              onClick={() => {
                if (!voiceMode) {
                  onToggleVoiceMode(true);
                } else {
                  setVoiceMenuOpen((v) => !v);
                }
              }}
              aria-expanded={voiceMode && voiceMenuOpen}
              aria-label={voiceMode ? `Voice controls (${visual.voiceLabel})` : 'Turn Voice Mode On'}
              title={
                speechSupported
                  ? voiceMode
                    ? `Voice On · ${activeVoiceName ?? visual.voiceLabel}`
                    : `Enable Voice Mode (${visual.voiceLabel})`
                  : 'Speech synthesis unavailable in this browser'
              }
              className="lg-chat-glass-card inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-[#e6f5fc] backdrop-blur-md transition disabled:cursor-not-allowed disabled:opacity-45"
            >
              {voiceMode ? (
                <AudioLines
                  className="h-3.5 w-3.5"
                  style={{ color: visual.borderGlowHex }}
                  aria-hidden="true"
                />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-[#9cb8cb]" aria-hidden="true" />
              )}
              <span>{voiceMode ? 'Voice On' : 'Voice Off'}</span>
              <ChevronDown className="h-3 w-3 text-[#9cb8cb]" aria-hidden="true" />
            </button>

            {voiceMode && voiceMenuOpen ? (
              <div className="lg-chat-glass-card absolute right-0 bottom-9 w-44 rounded-xl p-2.5 text-[11px] text-[#dff0f8] shadow-2xl backdrop-blur-xl">
                <p className="truncate font-semibold text-white">
                  {activeVoiceName ?? visual.voiceLabel}
                </p>
                <label className="mt-2 flex items-center gap-2 text-[10px] text-[#a9c7d8]">
                  <span>Vol</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    className="h-1 flex-1 cursor-pointer accent-cyan-400"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    onToggleVoiceMode(false);
                    setVoiceMenuOpen(false);
                  }}
                  className="mt-2 w-full cursor-pointer rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[10.5px] font-semibold text-white transition hover:bg-white/20"
                >
                  Turn Voice Off
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Honest portrait placeholder notice for HAVEN */}
      {!avatarSrc && visual.avatarMissingNotice ? (
        <p className="relative z-10 mx-auto mt-0.5 max-w-fit rounded-full border border-amber-400/30 bg-amber-500/12 px-2.5 py-0.5 text-center text-[9.5px] leading-tight text-amber-100">
          {visual.avatarMissingNotice}
        </p>
      ) : null}
    </div>
  );
}
