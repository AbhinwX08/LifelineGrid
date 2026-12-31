import { useState } from 'react';
import {
  Activity,
  Ambulance,
  BarChart3,
  Bot,
  Building2,
  Compass,
  FileCheck2,
  Languages,
  MapPin,
  Navigation,
  Network,
  Radar,
  ShieldCheck,
  Sparkles,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import {
  ROADMAP_STATUS_META,
  type RoadmapHorizon,
  type RoadmapIconKey,
  type RoadmapStatus,
} from '../../data/future-scope.data';
import { ScrollProgressTimeline, type ScrollProgressItem } from '../ui/scroll-timeline';

const ICON_MAP: Record<RoadmapIconKey, LucideIcon> = {
  shield: ShieldCheck,
  activity: Activity,
  bot: Bot,
  navigation: Navigation,
  'wifi-off': WifiOff,
  languages: Languages,
  ambulance: Ambulance,
  building: Building2,
  network: Network,
  'map-pin': MapPin,
  'bar-chart': BarChart3,
  'file-check': FileCheck2,
  sparkles: Sparkles,
  radar: Radar,
};

interface CompactMilestoneItem {
  id: string;
  /** Strictly <= 5 words (2–4 word target). */
  label: string;
  status: RoadmapStatus;
  shortStatus: string;
  iconKey: RoadmapIconKey;
  /** Brief honest note shown ONLY when clicked/selected (keeps main timeline purely visual). */
  note: string;
}

interface CompactPhase {
  id: RoadmapHorizon;
  tag: string;
  title: string;
  accentHex: string;
  items: ReadonlyArray<CompactMilestoneItem>;
}

/**
 * Ultra-compact illustrative Future Scope milestones (STRICT <= 5 words per item).
 * Preserves honest status taxonomy without long paragraphs or fabricated claims.
 */
export const COMPACT_TIMELINE_PHASES: ReadonlyArray<CompactPhase> = [
  {
    id: 'PRESENT',
    tag: 'Present · Synthetic Pilot',
    title: 'Active Foundation',
    accentHex: '#27e8f2',
    items: [
      { id: 'care-mission-core', label: 'Traceable Care Mission Core', status: 'CURRENTLY_IMPLEMENTED', shortStatus: 'Live Demo', iconKey: 'activity', note: 'Synthetic six-workspace coordination core.' },
      { id: 'trustnet-coverage-present', label: '5-State Resource Verification', status: 'CURRENTLY_IMPLEMENTED', shortStatus: 'Live Demo', iconKey: 'shield', note: 'TRUSTNET freshness & reserve warnings.' },
      { id: 'six-ai-assistants', label: 'Six Role-Aware AI Assistants', status: 'CURRENTLY_IMPLEMENTED', shortStatus: 'Live', iconKey: 'bot', note: 'MIRA, VECTOR, RELAY, HAVEN, CLARITY & SENTINEL live in synthetic pilot (local RAG).' },
    ],
  },
  {
    id: 'NEAR_TERM',
    tag: 'Near-Term · Phase A',
    title: 'Operational Resilience',
    accentHex: '#38bdf8',
    items: [
      { id: 'live-routing-telemetry', label: 'Live Routing & GPS', status: 'EXTERNAL_INTEGRATION', shortStatus: 'External', iconKey: 'navigation', note: 'Requires licensed road/traffic feeds.' },
      { id: 'connectivity-resilience', label: 'Offline Connectivity Resilience', status: 'PROPOSED', shortStatus: 'Proposed', iconKey: 'wifi-off', note: 'Hardened queues & conflict recovery.' },
      { id: 'multilingual-accessibility', label: 'Multilingual Accessibility Review', status: 'IN_PROGRESS', shortStatus: 'In Progress', iconKey: 'languages', note: 'Human review of HI/PA strings pending.' },
    ],
  },
  {
    id: 'MEDIUM_TERM',
    tag: 'Medium-Term · Phase B',
    title: 'Partner Network',
    accentHex: '#34d399',
    items: [
      { id: 'multi-operator-fleet', label: 'Multi-Operator Ambulance Network', status: 'PARTNER_APPROVAL', shortStatus: 'Partner', iconKey: 'ambulance', note: 'Requires operator MOUs & approvals.' },
      { id: 'closed-loop-referrals', label: 'Hospital Referral Exchange', status: 'PARTNER_APPROVAL', shortStatus: 'Partner', iconKey: 'building', note: 'Requires participating hospitals.' },
      { id: 'authorised-healthcare-integrations', label: 'Secure External Integrations', status: 'EXTERNAL_INTEGRATION', shortStatus: 'External', iconKey: 'network', note: 'ABDM / EHR / HMIS not connected today.' },
      { id: 'rural-reachability-coverage', label: 'Rural Coverage Insights', status: 'PROPOSED', shortStatus: 'Proposed', iconKey: 'map-pin', note: 'Regional gap planning via PostGIS.' },
    ],
  },
  {
    id: 'LONG_TERM',
    tag: 'Long-Term · Phase C',
    title: 'Ecosystem Intelligence',
    accentHex: '#a78bfa',
    items: [
      { id: 'advanced-operational-analytics', label: 'Advanced Operational Analytics', status: 'PROPOSED', shortStatus: 'Proposed', iconKey: 'bar-chart', note: 'Aggregated de-identified benchmarks.' },
      { id: 'improved-auditability-reporting', label: 'Governance & Audit Exports', status: 'PROPOSED', shortStatus: 'Proposed', iconKey: 'file-check', note: 'Redacted reports & SLA reviews.' },
      { id: 'optional-cloud-ai-eval', label: 'Optional Cloud AI Synthesis', status: 'FUTURE_POSSIBILITY', shortStatus: 'Future', iconKey: 'sparkles', note: 'Unconfigured; requires owner approval.' },
      { id: 'surge-simulation-cost-clarity', label: 'Surge Rehearsal Simulations', status: 'FUTURE_POSSIBILITY', shortStatus: 'Future', iconKey: 'radar', note: 'Isolated tabletop drills only.' },
    ],
  },
];

/**
 * Public Landing Page Future Scope section — Minimal, Illustrative Scroll Timeline.
 * - Every scope item strictly <= 5 words (2–4 words target).
 * - Preserves the restored content-independent `<ScrollProgressTimeline>` transition.
 * - Optional concise click/focus note keeps the visual timeline uncluttered.
 */
export function FutureScopeSection() {
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  const timelineItems: ScrollProgressItem[] = COMPACT_TIMELINE_PHASES.map((phase, idx) => {
    const isEven = idx % 2 === 0;
    return {
      id: phase.id,
      accentColor: phase.accentHex,
      isStartingPoint: phase.id === 'PRESENT',
      content: (
        <div className={isEven ? 'md:flex md:flex-col md:items-end' : ''}>
          <span
            className="inline-flex items-center rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em]"
            style={{
              borderColor: `${phase.accentHex}55`,
              backgroundColor: `${phase.accentHex}16`,
              color: phase.accentHex,
            }}
          >
            {phase.tag}
          </span>
          <h3 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-[#eef7fc]">
            {phase.title}
          </h3>

          <ul
            className={`mt-4 flex w-full flex-col gap-2 sm:max-w-sm ${isEven ? 'md:items-end' : 'md:items-start'}`}
          >
            {phase.items.map((item) => {
              const Icon = ICON_MAP[item.iconKey] ?? Activity;
              const statusMeta = ROADMAP_STATUS_META[item.status];
              const isOpen = activeItemId === item.id;
              return (
                <li key={item.id} className="w-full">
                  <button
                    type="button"
                    onClick={() => setActiveItemId(isOpen ? null : item.id)}
                    aria-expanded={isOpen}
                    title={item.note}
                    data-scope-label={item.label}
                    className={`group/item flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-full border border-[#1a435b]/85 bg-[#071d30]/92 px-3.5 py-2 text-left transition duration-150 hover:border-[#27e8f2]/55 hover:bg-[#0a263e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                      isEven ? 'md:flex-row-reverse md:text-right' : ''
                    }`}
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#051422]"
                      style={{ color: phase.accentHex }}
                      aria-hidden="true"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 text-[13px] font-bold tracking-tight text-[#eef7fc]">
                      {item.label}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.04em] ${statusMeta.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                      {item.shortStatus}
                    </span>
                  </button>
                  {isOpen ? (
                    <p
                      className={`mt-1.5 px-3 text-[11px] leading-snug text-[#9ebdce] ${
                        isEven ? 'md:text-right' : 'text-left'
                      }`}
                    >
                      {item.note}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ),
    };
  });

  return (
    <section
      id="future-scope"
      aria-labelledby="future-scope-heading"
      className="lg-flow-seam lg-flow-band-deep relative w-full overflow-x-clip py-14 sm:py-18"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_22%_18%,rgba(39,232,242,0.09)_0%,transparent_44%),radial-gradient(ellipse_at_78%_55%,rgba(52,211,153,0.07)_0%,transparent_46%),radial-gradient(ellipse_at_30%_86%,rgba(167,139,250,0.09)_0%,transparent_44%)]"
      />

      <div className="relative mx-auto max-w-5xl px-4 sm:px-6">
        {/* Compact Visual Header */}
        <div className="mx-auto max-w-xl text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#a78bfa]/40 bg-[#7c5cfc]/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#ddd6fe]">
              <Compass className="h-3.5 w-3.5 text-[#c4b5fd]" aria-hidden="true" />
              Future Scope
            </span>
            <span className="rounded-full border border-[#ffb547]/40 bg-[#ffb547]/12 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#fde68a]">
              Planned · Non-Live
            </span>
          </div>

          <h2
            id="future-scope-heading"
            className="mt-4 font-display text-3xl font-extrabold tracking-tight text-[#eef7fc] sm:text-4xl"
          >
            Present to Future
          </h2>
        </div>

        {/* Restored Alternating Content-Independent Scroll-Animated Timeline */}
        <ScrollProgressTimeline
          items={timelineItems}
          align="center"
          ariaLabel="Lifeline Grid Present to Future Roadmap Timeline"
          className="mt-10"
        />

        <p className="mt-8 text-center font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#7ca0b5]">
          Tap any milestone for status note · Not a live emergency service (112 / 108)
        </p>
      </div>
    </section>
  );
}
