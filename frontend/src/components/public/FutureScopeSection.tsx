import { motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowRight,
  Building2,
  Cpu,
  Compass,
  Network,
  RadioTower,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface RoadmapGroup {
  code: string;
  title: string;
  badge: string;
  accentBorder: string;
  accentIcon: string;
  accentBadge: string;
  summary: string;
  icon: typeof Ambulance;
  items: ReadonlyArray<{ title: string; detail: string }>;
}

const FUTURE_SCOPE_GROUPS: ReadonlyArray<RoadmapGroup> = [
  {
    code: 'PHASE A',
    title: 'Emergency-Coordination Infrastructure',
    badge: 'Planned Infrastructure',
    accentBorder: 'border-[#27e8f2]/35 hover:border-[#27e8f2]/65',
    accentIcon: 'border-[#27e8f2]/35 bg-[#00d5e8]/12 text-[#7eefff]',
    accentBadge: 'border-[#27e8f2]/35 bg-[#00d5e8]/10 text-[#7eefff]',
    summary:
      'Expanding beyond a single synthetic pilot toward coordinated, multi-provider regional ambulance operations.',
    icon: Ambulance,
    items: [
      {
        title: 'Multi-operator ambulance network',
        detail:
          'Connect independent public, hospital-owned, and private ambulance operators on one verified coordination fabric.',
      },
      {
        title: 'Rural reachability intelligence',
        detail:
          'Model low-connectivity corridors, staging points, and fallback communication routes for underserved regions.',
      },
      {
        title: 'Regional Coverage Guard',
        detail:
          'Coordinate reserve ambulance balance across neighboring districts rather than isolated local zones.',
      },
      {
        title: 'Fleet readiness intelligence',
        detail:
          'Track equipment checks, crew shift status, and maintenance windows across participating fleets.',
      },
    ],
  },
  {
    code: 'PHASE B',
    title: 'Hospital Network and Referral Intelligence',
    badge: 'Funding-Dependent',
    accentBorder: 'border-[#00c99a]/35 hover:border-[#00c99a]/65',
    accentIcon: 'border-[#00c99a]/35 bg-[#00c99a]/12 text-[#7ef2d4]',
    accentBadge: 'border-[#00c99a]/35 bg-[#00c99a]/10 text-[#7ef2d4]',
    summary:
      'Building standardized, transparent inter-hospital referral exchange once institutional partnerships are established.',
    icon: Building2,
    items: [
      {
        title: 'Referral exchange network',
        detail:
          'Standardize closed-loop transfer requests, clarifications, and explicit acceptances between partner hospitals.',
      },
      {
        title: 'Universal referral integration',
        detail:
          'Support interoperable EHR and referral-packet adapters across diverse hospital software systems.',
      },
      {
        title: 'Verified hospital capability network',
        detail:
          'Keep ICU, trauma, specialty, and diagnostic readiness backed by auditable, time-bounded verification evidence.',
      },
      {
        title: 'Cost clarity network',
        detail:
          'Surface transparent, verified care-estimate ranges without ever allowing cost to override clinical eligibility.',
      },
    ],
  },
  {
    code: 'PHASE C',
    title: 'Intelligence and Automation Infrastructure',
    badge: 'Proposed Research',
    accentBorder: 'border-[#a78bfa]/35 hover:border-[#a78bfa]/65',
    accentIcon: 'border-[#a78bfa]/35 bg-[#7c5cfc]/15 text-[#ddd6fe]',
    accentBadge: 'border-[#a78bfa]/35 bg-[#7c5cfc]/15 text-[#ddd6fe]',
    summary:
      'Human-supervised analytical tools and planning simulations designed for future regional scale.',
    icon: Cpu,
    items: [
      {
        title: 'Regional demand intelligence',
        detail:
          'Analyze aggregated, anonymized demand patterns to guide long-term resource positioning and staffing plans.',
      },
      {
        title: 'Multi-agent coordination assistance',
        detail:
          'Provide explainable decision support and workflow reminders while keeping final authority strictly with humans.',
      },
      {
        title: 'Disaster and mass-incident simulation',
        detail:
          'Rehearse surge capacity, multi-agency routing, and triage staging for large-scale emergencies and hazards.',
      },
      {
        title: 'Cross-organisation performance intelligence',
        detail:
          'Deliver traceable turnaround, handover, and verification benchmarks across consenting partner organizations.',
      },
    ],
  },
];

/**
 * Public Landing Page Future Scope Roadmap section.
 * Positioned immediately above the About Us section.
 * Strictly communicates planned / proposed / funding-dependent capabilities —
 * never presents future infrastructure as currently live.
 */
export function FutureScopeSection() {
  const reducedMotion = useReducedMotion();

  return (
    <section
      id="future-scope"
      aria-labelledby="future-scope-heading"
      className="relative w-full overflow-x-clip border-t border-[#17445b]/60 bg-[#051120] py-14 sm:py-20"
    >
      {/* Subtle architectural glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_18%_25%,rgba(39,232,242,0.08)_0%,transparent_46%),radial-gradient(ellipse_at_82%_70%,rgba(167,139,250,0.09)_0%,transparent_48%)]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* Section Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#a78bfa]/40 bg-[#7c5cfc]/15 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#ddd6fe] uppercase">
                <Compass className="h-3.5 w-3.5 text-[#c4b5fd]" aria-hidden="true" />
                Future Scope
              </span>
              <span className="rounded-full border border-[#ffb547]/40 bg-[#ffb547]/12 px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#fde68a] uppercase">
                Planned · Funding-Dependent Roadmap
              </span>
            </div>

            <h2
              id="future-scope-heading"
              className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#eef7fc] sm:text-3xl lg:text-4xl"
            >
              From Prototype Foundation to Regional Healthcare Infrastructure
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#a9c2d0] sm:text-[15px]">
              The capabilities below represent planned next-stage research and infrastructure
              priorities beyond the current synthetic pilot. None of these future networks,
              partnerships, or integrations are claimed as live today.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-[#1d4c66]/80 bg-[#071c2d]/85 px-4 py-2.5 text-[11px] text-[#a9c2d0]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
            <span>Prototype today</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
            <span className="font-semibold text-[#eef7fc]">Regional scale next</span>
          </div>
        </div>

        {/* Three Distinct Roadmap Categories */}
        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          {FUTURE_SCOPE_GROUPS.map((group, idx) => {
            const Icon = group.icon;
            return (
              <motion.article
                key={group.code}
                initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: reducedMotion ? 0 : 0.4,
                  delay: reducedMotion ? 0 : idx * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`lg-pub-card flex h-full flex-col p-6 transition-colors ${group.accentBorder}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${group.accentIcon}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col items-end gap-1">
                    <span className="font-mono text-[9.5px] font-bold tracking-[0.12em] text-[#8eb0c3]">
                      {group.code}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase ${group.accentBadge}`}
                    >
                      {group.badge}
                    </span>
                  </div>
                </div>

                <h3 className="mt-4 font-display text-lg font-extrabold leading-snug text-[#eef7fc]">
                  {group.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9cb8ca]">{group.summary}</p>

                <ul className="mt-5 flex-1 space-y-3 border-t border-[#17445b]/75 pt-4">
                  {group.items.map((item) => (
                    <li key={item.title} className="flex items-start gap-2.5">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#27e8f2]/80"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-xs font-bold text-[#eaf7fc]">{item.title}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-[#96b3c4]">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </motion.article>
            );
          })}
        </div>

        {/* Deferred Roadmap Note (Truthfulness + Specialised Chatbot Initiative) */}
        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-[#1d4c66]/75 bg-[#071c2e]/75 px-5 py-4 text-xs text-[#a9c2d0] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="text-[#eef7fc]">Planned companion initiative:</strong> Role-aware
              dashboard assistance (separate guidance across the six workspaces, grounded strictly in
              approved documentation) is recorded on the future roadmap and intentionally deferred
              until core coordination milestones are completed.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-[#8eb0c3]">
            <Network className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
            <span>No live claims</span>
            <RadioTower className="ml-1 h-3.5 w-3.5 text-[#7ef2d4]" aria-hidden="true" />
            <span>No mock integrations</span>
          </div>
        </div>
      </div>
    </section>
  );
}
