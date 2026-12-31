import { useId, useState } from 'react';
import {
  Activity,
  Ambulance,
  BarChart3,
  Bot,
  Building2,
  ChevronDown,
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
  type FutureScopeItem,
  type RoadmapIconKey,
} from '../../data/future-scope.data';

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

interface FutureScopeCardProps {
  item: FutureScopeItem;
  accentHex: string;
}

/**
 * Reusable, accessible expandable roadmap card matching Lifeline Grid's dark surface language.
 * Keeps concise scanning upfront while exposing full problem/how/benefit/dependencies/approvals/limits on demand.
 */
export function FutureScopeCard({ item, accentHex }: FutureScopeCardProps) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const statusMeta = ROADMAP_STATUS_META[item.status];
  const Icon = ICON_MAP[item.iconKey] ?? Activity;

  return (
    <article
      className="flex flex-col rounded-2xl border border-[#1a435b]/85 bg-[#071d30]/90 p-5 transition-colors duration-200 hover:border-[#27e8f2]/45 motion-reduce:transition-none"
      data-roadmap-id={item.id}
      data-roadmap-status={item.status}
    >
      {/* Top Row: Icon + Domain + Status Badge */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#051422]"
            style={{ color: accentHex }}
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8eb0c3]">
              {item.domain}
            </p>
            <p className="text-[11px] font-medium text-[#7fa0b3]">
              Priority: <span className="text-[#cde3ef]">{item.priority}</span>
            </p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] ${statusMeta.badgeClass}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
          {statusMeta.shortLabel}
        </span>
      </div>

      {/* Title & Clear Summary */}
      <h4 className="mt-3.5 font-display text-[17px] font-extrabold leading-snug tracking-tight text-[#eef7fc]">
        {item.title}
      </h4>
      <p className="mt-2 flex-1 text-[13.5px] leading-relaxed text-[#bdd3e0]">{item.summary}</p>

      {/* Expandable Technical & Governance Detail Drawer */}
      <div className="mt-4 border-t border-[#17445b]/70 pt-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls={detailsId}
          className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-1.5 py-2 text-left text-xs font-semibold text-[#8fd8f0] transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
        >
          <span>{expanded ? 'Hide details & constraints' : 'View details, dependencies & limits'}</span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
              expanded ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {expanded ? (
          <dl
            id={detailsId}
            className="mt-3 space-y-2.5 rounded-xl border border-[#17445b]/70 bg-[#051422]/90 p-3.5 text-xs leading-relaxed text-[#b5cddb]"
          >
            <div>
              <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#7be0ff]">
                Problem It Addresses
              </dt>
              <dd className="mt-0.5">{item.problem}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#7be0ff]">
                How It Works / Could Work
              </dt>
              <dd className="mt-0.5">{item.howItWorks}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#6ee7b7]">
                Expected Operational Benefit
              </dt>
              <dd className="mt-0.5">{item.benefit}</dd>
            </div>
            <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#cbd5e1]">
                  Dependencies
                </dt>
                <dd className="mt-0.5 text-[#a9c2d0]">{item.dependencies}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#fcd34d]">
                  Required Approvals
                </dt>
                <dd className="mt-0.5 text-[#a9c2d0]">{item.requiredApprovals}</dd>
              </div>
            </div>
            <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2">
              <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#fde68a]">
                Current Status &amp; Limitations
              </dt>
              <dd className="mt-0.5 text-[#f6e7c1]">
                <strong className="font-semibold">{statusMeta.label}:</strong> {item.limitations}
              </dd>
            </div>
          </dl>
        ) : null}
      </div>
    </article>
  );
}
