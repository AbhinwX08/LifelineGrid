"use client"

import * as React from "react"
import {
  Building2,
  ContactRound,
  FileText,
  Siren,
} from "lucide-react"

function Core() {
  return (
    <svg
      viewBox="0 0 132 132"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M46 12C57 -2 73 -6 92 21M46 12C31 9 18 20 14 32C9 48 20 63 38 80C51 92 56 96 60 106C38 106 18 102 7 87C-4 73 3 54 15 53" />
      <path d="M19 60C38 46 51 30 72 24C99 16 119 25 121 42C123 60 113 77 96 90C76 106 48 122 28 116C18 113 12 102 8 88" />
      <path d="M29 52C31 32 40 18 48 10M46 12C63 17 74 28 91 45C111 64 125 84 118 98C113 110 101 113 90 111" />
      <path d="M39 104C45 121 55 131 66 131C82 131 98 106 102 85M30 116C39 126 50 128 60 129M73 129C90 129 107 118 114 104M118 98C134 81 135 52 121 42M121 42C118 22 98 4 75 4M54 4C42 4 29 11 23 18M14 32C5 42 1 55 3 65" />
    </svg>
  )
}

// Positions on the 930-unit artboard, relative to the centre.
// Exactly four functional Patient Dashboard navigation destinations.
const nodes = [
  ["Health Records", FileText, 0, -312],
  ["Hospitals", Building2, 318, 0],
  ["Emergency Contacts", ContactRound, 0, 312],
  ["Emergency Assistance", Siren, -318, 0],
] as const

export type OrbitName = (typeof nodes)[number][0]

export type AiOrchestrationOrbitProps = {
  className?: string
  accent?: string
  animated?: boolean
  speed?: number
  showConnections?: boolean
  showLabels?: boolean
  alwaysShowLabels?: boolean
  activeItem?: OrbitName | null
  ariaLabel?: string
  /** Replace any default mark with a React element, using a full-size SVG for best results. */
  icons?: Partial<Record<OrbitName | "Core", React.ReactNode>>
  onSelect?: (name: OrbitName | null) => void
}

const css = `
.aio-orbit{container-type:inline-size;width:100%;position:relative;isolation:isolate;--aio-paper:#fff;--aio-ink:#102533;--aio-thread:#9dc4c0;--aio-knot:#0f2d36;--aio-shadow:16 37 51;--aio-tone:var(--aio-accent,#077d73)}
:where(.dark,[data-theme="dark"]) .aio-orbit{--aio-paper:#24242e;--aio-ink:#f7f7fd;--aio-thread:#52566c;--aio-knot:#e1e3ff;--aio-shadow:0 0 0}
.aio-orbit .aio-plane{position:relative;width:100%;aspect-ratio:1;color:var(--aio-ink)}
.aio-orbit .aio-plane svg{display:block;width:100%;height:100%;overflow:visible}
.aio-orbit .aio-paths{position:absolute;inset:0;pointer-events:none}
.aio-orbit .aio-spin{transform-origin:465px 465px;animation:aio-revolve var(--aio-period) linear infinite}
.aio-orbit .aio-back{animation-direction:reverse;animation-duration:calc(var(--aio-period) * .76)}
.aio-orbit .aio-dots{fill:var(--aio-tone);filter:drop-shadow(0 2px 6px var(--aio-tone))}
.aio-orbit .aio-node{position:absolute;box-sizing:border-box;display:grid;place-items:center;aspect-ratio:1;margin:0;padding:0;border:1px solid color-mix(in srgb,var(--aio-tone) 18%,transparent);border-radius:50%;cursor:pointer;transform:translate(-50%,-50%);color:var(--aio-ink);background:var(--aio-paper);box-shadow:0 1.1cqw 2.8cqw rgb(var(--aio-shadow)/.14),inset 0 -.2cqw .7cqw rgb(var(--aio-shadow)/.02);transition:box-shadow .22s,transform .22s,border-color .22s;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.aio-orbit .aio-node:focus-visible{outline:2px solid var(--aio-tone);outline-offset:4px}
.aio-orbit .aio-mark{width:50%;aspect-ratio:1;display:grid;place-items:center;pointer-events:none;color:var(--aio-tone)}
.aio-orbit .aio-core{border-color:transparent;color:var(--aio-knot);box-shadow:0 1.1cqw 3.4cqw rgb(var(--aio-shadow)/.18);background:radial-gradient(circle at 50% 54%,color-mix(in srgb,var(--aio-tone) 42%,var(--aio-paper)),color-mix(in srgb,var(--aio-tone) 12%,var(--aio-paper)) 46%,var(--aio-paper) 75%)}
.aio-orbit .aio-core .aio-mark{width:68%;color:var(--aio-knot);animation:aio-breathe 7s ease-in-out infinite}
.aio-orbit .aio-plane[data-still] :is(.aio-spin,.aio-core .aio-mark){animation-play-state:paused}
.aio-orbit .aio-node[data-lit]{transform:translate(-50%,-50%) scale(1.07);border-color:var(--aio-tone);box-shadow:0 0 0 .28cqw color-mix(in srgb,var(--aio-tone) 28%,transparent),0 1.1cqw 3cqw color-mix(in srgb,var(--aio-tone) 32%,transparent)}
.aio-orbit .aio-node[data-lit],.aio-orbit .aio-node:focus-visible{z-index:3}
.aio-orbit .aio-label{position:absolute;left:50%;top:calc(100% + 1.5cqw);transform:translateX(-50%);padding:.32em .68em;border-radius:12px;background:var(--aio-ink);color:#fff;font:600 clamp(9.5px,3cqw,11.5px)/1.18 system-ui,-apple-system,sans-serif;white-space:normal;text-align:center;width:max-content;max-width:25cqw;pointer-events:none;box-shadow:0 4px 12px rgb(var(--aio-shadow)/.18)}
.aio-orbit .aio-label[data-muted]{background:rgba(255,255,255,.94);color:var(--aio-ink);border:1px solid color-mix(in srgb,var(--aio-tone) 22%,transparent);box-shadow:0 2px 8px rgb(var(--aio-shadow)/.08)}
.aio-orbit .aio-label[data-side="left"]{left:50%;transform:translateX(-50%)}
.aio-orbit .aio-label[data-side="right"]{left:50%;transform:translateX(-50%)}
@keyframes aio-revolve{to{transform:rotate(360deg)}}
@keyframes aio-breathe{50%{transform:scale(.95) rotate(7deg)}}
@media(prefers-reduced-motion:reduce){.aio-orbit .aio-plane :is(.aio-spin,.aio-core .aio-mark){animation:none}.aio-orbit .aio-node{transition:none}}
`

export function AiOrchestrationOrbit({
  className = "",
  accent = "#077d73",
  animated = true,
  speed = 1,
  showConnections = true,
  showLabels = true,
  alwaysShowLabels = false,
  activeItem,
  ariaLabel = "Patient care orbit navigation",
  icons,
  onSelect,
}: AiOrchestrationOrbitProps) {
  const [internalSelected, setInternalSelected] = React.useState<OrbitName | null>(null)
  const [hover, highlight] = React.useState<OrbitName | null>(null)
  const [paused, pause] = React.useState(false)
  const [coreHover, setCoreHover] = React.useState(false)
  const selected = activeItem !== undefined ? activeItem : internalSelected
  const active = hover ?? selected
  const target = nodes.find(([name]) => name === active)
  const [reduced, setReduced] = React.useState(false)

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])

  const canAnimate = animated && speed > 0 && !reduced

  const toggle = (name: OrbitName | null) => {
    if (activeItem === undefined) {
      setInternalSelected(name)
    }
    onSelect?.(name)
  }

  const playback = paused ? "Resume motion" : "Pause motion"

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`aio-orbit ${className}`}
      style={
        {
          "--aio-accent": accent,
          "--aio-period": `${64 / (speed > 0 ? speed : 1)}s`,
        } as React.CSSProperties
      }
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          highlight(null)
          toggle(null)
          setCoreHover(false)
        }
      }}
    >
      <style>{css}</style>
      <div
        className="aio-plane"
        data-still={!canAnimate || paused ? "" : undefined}
        onClick={(e) => {
          if (e.target === e.currentTarget) toggle(null)
        }}
      >
        <svg
          viewBox="0 0 930 930"
          aria-hidden="true"
          className="aio-paths"
          fill="none"
          stroke="var(--aio-thread)"
          strokeWidth="1.5"
        >
          <ellipse cx="465" cy="466" rx="399" ry="401" opacity=".55" />
          <circle cx="465" cy="465" r="306" />
          <circle cx="465" cy="465" r="190" opacity=".7" />
          {showConnections && (
            <g
              transform="translate(465 465)"
              strokeDasharray="9 7"
              opacity=".88"
              strokeWidth="1.6"
            >
              <path d="M0 -312V312M-318 0H318" />
              {target && (
                <path
                  d={`M0 0L${target[2]} ${target[3]}`}
                  stroke="var(--aio-tone)"
                  strokeWidth="3.2"
                />
              )}
            </g>
          )}
          <g className="aio-dots" stroke="none">
            <g className="aio-spin">
              {[26, 113, 251, 313].map((deg) => (
                <circle
                  key={deg}
                  cx="465"
                  cy="65"
                  r="6"
                  transform={`rotate(${deg} 465 465)`}
                />
              ))}
            </g>
            <g className="aio-spin aio-back">
              <circle cx="471" cy="771" r="6" />
            </g>
          </g>
        </svg>

        <button
          type="button"
          className="aio-node aio-core"
          style={{
            width: "22%",
            left: "50%",
            top: "50%",
            cursor: canAnimate ? "pointer" : "default",
          }}
          disabled={!canAnimate}
          aria-label={canAnimate ? playback : "Care orbit hub"}
          onClick={() => pause(!paused)}
          onMouseMove={() => setCoreHover(true)}
          onMouseLeave={() => setCoreHover(false)}
          onFocus={() => setCoreHover(true)}
          onBlur={() => setCoreHover(false)}
        >
          <span className="aio-mark" aria-hidden="true">
            {icons?.Core ?? <Core />}
          </span>
          {canAnimate && showLabels && coreHover && (
            <span className="aio-label" aria-hidden="true">
              {playback}
            </span>
          )}
        </button>

        {nodes.map(([name, Icon, x, y]) => {
          const lit = active === name
          const showNodeLabel = showLabels && (lit || alwaysShowLabels)
          const isEmergency = name === "Emergency Assistance"
          return (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-pressed={selected === name}
              className="aio-node"
              data-lit={lit ? "" : undefined}
              style={{
                width: "14.5%",
                left: `${50 + x / 9.3}%`,
                top: `${50 + y / 9.3}%`,
              }}
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch") highlight(name)
              }}
              onPointerLeave={() => highlight(null)}
              onFocus={(e) => {
                if (e.target.matches(":focus-visible")) highlight(name)
              }}
              onBlur={() => highlight(null)}
              onClick={() => {
                highlight(null)
                toggle(name)
              }}
            >
              <span
                className="aio-mark"
                aria-hidden="true"
                style={isEmergency ? { color: "#c92a3e" } : undefined}
              >
                {icons?.[name] ?? <Icon strokeWidth={1.65} />}
              </span>
              {showNodeLabel && (
                <span
                  className="aio-label"
                  aria-hidden="true"
                  data-muted={!lit && alwaysShowLabels ? "" : undefined}
                  data-side={x > 270 ? "left" : x < -270 ? "right" : undefined}
                >
                  {name}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
