import { ArrowLeft, CheckCircle2, FileText, Lock, Route, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LIFELINE_FAQ_ENTRIES } from '../data/faq.data';
import {
  FUTURE_ROADMAP,
  STAKEHOLDER_GUIDES,
  TRUST_PORTAL_META,
  VERIFICATION_CONCEPTS,
  WORKFLOW_STAGES,
} from '../data/trust-portal.content';
import { resolveSafeReturnTarget } from '../utils/safe-return-navigation';

export function TrustPortalPage() {
  const location = useLocation();
  const returnTarget = useMemo(() => resolveSafeReturnTarget(location.state), [location.state]);
  const categories = ['ALL', ...Array.from(new Set(LIFELINE_FAQ_ENTRIES.map((e) => e.category)))];
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Ensure arriving at /trust from a scrolled page starts immediately at the top (unless anchored).
  useEffect(() => {
    if (!location.hash && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [location.pathname, location.hash]);

  const filteredFaqs =
    selectedCategory === 'ALL'
      ? LIFELINE_FAQ_ENTRIES
      : LIFELINE_FAQ_ENTRIES.filter((e) => e.category === selectedCategory);

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-8 text-slate-900">
      {/* Header & Emergency Safety Notice */}
      <header className="space-y-4 border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={returnTarget.to}
            data-testid="trust-back-link"
            aria-label={returnTarget.label}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 no-underline shadow-2xs transition-colors hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{returnTarget.label}</span>
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 font-mono text-[11px] font-bold text-teal-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Trust &amp; Transparency Portal
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {TRUST_PORTAL_META.scopeLabel} · Reviewed {TRUST_PORTAL_META.lastReviewed}
          </span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">
          About LifelineGrid, How It Works &amp; Platform Transparency
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-700">
          LifelineGrid is an emergency-response coordination prototype built around one auditable
          Care Mission record. Trust is based on verifiable provenance, explicit limitations, and
          honest separation of verified facts, estimates, and synthetic demonstration data.
        </p>
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-medium text-rose-900"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{TRUST_PORTAL_META.emergencyNotice}</span>
        </div>
        <section
          aria-label="Public demonstration and open-source identity"
          className="grid gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950 sm:grid-cols-2"
        >
          <div>
            <h2 className="font-bold text-amber-950">Public Synthetic Demonstration Only</h2>
            <p className="mt-1">
              LifelineGrid is an educational/hackathon prototype showcasing emergency coordination
              workflows. It is <strong>not</strong> affiliated with any government agency, hospital,
              or ambulance operator, and does <strong>not</strong> provide real emergency dispatch.
            </p>
          </div>
          <div>
            <h2 className="font-bold text-amber-950">Demo Accounts &amp; Open-Source Code</h2>
            <p className="mt-1">
              All demo accounts are fictional <span className="font-mono">.test</span> identities
              authenticated against an isolated synthetic database. Do not submit real patient
              data. Source code:{' '}
              <a
                href="https://github.com/AbhinwX08/LifelineGrid"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-950"
              >
                github.com/AbhinwX08/LifelineGrid
              </a>
              .
            </p>
          </div>
        </section>
        <nav aria-label="Trust portal sections" className="flex flex-wrap gap-2 pt-1 text-xs">
          {[
            ['#how-it-works', 'How It Works'],
            ['#stakeholders', 'Stakeholders'],
            ['#verification', 'Verification Framework'],
            ['#faq', 'Verified FAQ'],
            ['#roadmap', 'Future Roadmap'],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 no-underline hover:border-teal-600 hover:text-teal-800"
            >
              {label}
            </a>
          ))}
          <Link
            to="/public-stats"
            className="rounded-full border border-teal-600 bg-teal-50 px-3 py-1 font-semibold text-teal-900 no-underline hover:bg-teal-100"
          >
            Public Statistics
          </Link>
        </nav>
      </header>

      {/* How It Works */}
      <section id="how-it-works" className="space-y-4">
        <div className="flex items-center gap-2">
          <Route className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 className="text-xl font-bold text-slate-950">How Emergency Coordination Works</h2>
        </div>
        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {WORKFLOW_STAGES.map((stage) => (
            <li
              key={stage.step}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-teal-700">
                  Step {stage.step}
                </span>
                {stage.humanActionRequired && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                    Human action
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-sm font-bold text-slate-900">{stage.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{stage.description}</p>
              {stage.distinctionNote && (
                <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] font-semibold text-slate-700">
                  {stage.distinctionNote}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>

      {/* Stakeholders */}
      <section id="stakeholders" className="space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 className="text-xl font-bold text-slate-950">For Every Stakeholder</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {STAKEHOLDER_GUIDES.map((g) => (
            <article key={g.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-base font-bold text-slate-950">{g.role}</h3>
              <p className="mt-1 text-xs text-slate-600">{g.summary}</p>
              <ul className="mt-3 space-y-1 text-xs text-slate-800">
                {g.capabilities.map((cap) => (
                  <li key={cap} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                <strong>Limitation:</strong> {g.limitation}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Verification Framework */}
      <section id="verification" className="space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 className="text-xl font-bold text-slate-950">Trust &amp; Data Verification Framework</h2>
        </div>
        <p className="text-xs text-slate-700">
          A verified hospital or provider profile does <strong>not</strong> guarantee live bed
          availability or ambulance readiness. Operational facts and profile verification are
          tracked separately.
        </p>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="px-4 py-2 font-mono">Status</th>
                <th className="px-4 py-2">Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {VERIFICATION_CONCEPTS.map((v) => (
                <tr key={v.status}>
                  <td className="px-4 py-2 font-mono font-bold text-slate-900">{v.status}</td>
                  <td className="px-4 py-2 text-slate-700">{v.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Categorized Verified FAQ */}
      <section id="faq" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="text-xl font-bold text-slate-950">Verified FAQ ({filteredFaqs.length})</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  selectedCategory === cat
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-teal-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2.5">
          {filteredFaqs.map((entry) => (
            <details key={entry.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-900">
                <span>{entry.question}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                  {entry.category}
                </span>
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">{entry.answer}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Future Roadmap */}
      <section id="roadmap" className="space-y-4">
        <h2 className="text-xl font-bold text-slate-950">Future Development (Not Currently Operational)</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {FUTURE_ROADMAP.map((item) => (
            <article key={item.id} className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                  {item.status}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">{item.summary}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
