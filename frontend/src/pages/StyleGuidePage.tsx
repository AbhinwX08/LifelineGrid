import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { KpiCard } from '../components/ui/KpiCard';
import { SectionHeader } from '../components/ui/SectionHeader';
import { StatusBadge } from '../components/ui/StatusBadge';

const BRAND_SWATCHES = [
  { name: 'Brand Midnight', token: '--brand-midnight', hex: '#101C2C', use: 'Primary dark surfaces & hero' },
  { name: 'Brand Navy', token: '--brand-navy', hex: '#172A40', use: 'Navigation & dark panels' },
  { name: 'Brand Deep Blue', token: '--brand-deep-blue', hex: '#203C56', use: 'Secondary dark surfaces' },
  { name: 'Brand Teal', token: '--brand-teal', hex: '#00A99D', use: 'Primary brand accent (pair w/ Midnight)' },
  { name: 'Brand Bright Teal', token: '--brand-bright-teal', hex: '#23C7B7', use: 'Interactive highlights & focus' },
  { name: 'Brand Pale Teal', token: '--brand-pale-teal', hex: '#DDF5F1', use: 'Soft verified accents' },
  { name: 'Brand Ivory', token: '--brand-ivory', hex: '#F7F8F5', use: 'Main light app background' },
  { name: 'Brand White', token: '--brand-white', hex: '#FFFFFF', use: 'Cards & elevated panels' },
] as const;

const SEMANTIC_BADGES = [
  { tone: 'verified', label: 'VERIFIED', fg: '#066C5F', bg: '#DDF5EF', note: 'Evidence verified (AA+ >= 5.2:1)' },
  { tone: 'available', label: 'AVAILABLE', fg: '#066C5F', bg: '#DDF5EF', note: 'Operationally available' },
  { tone: 'warning', label: 'WARNING', fg: '#8A5104', bg: '#FFF1D6', note: 'Approaching expiry (5.77:1)' },
  { tone: 'critical', label: 'CRITICAL', fg: '#B42332', bg: '#FCE8E9', note: 'Genuine critical state (5.53:1)' },
  { tone: 'info', label: 'INFO', fg: '#245D9B', bg: '#E8F1FC', note: 'Informational update (5.91:1)' },
  { tone: 'pending', label: 'PENDING', fg: '#7158A5', bg: '#F0EBFA', note: 'Awaiting human action (4.93:1)' },
  { tone: 'unavailable', label: 'UNAVAILABLE', fg: '#596674', bg: '#E9EDF0', note: 'Resource/provider offline (4.99:1)' },
  { tone: 'stale', label: 'STALE', fg: '#9A5700', bg: '#FFF0D5', note: 'Evidence past expiry (5.00:1)' },
] as const;

export function StyleGuidePage() {
  return (
    <div className="lg-fade-in space-y-10">
      <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-dark)] bg-[var(--brand-midnight)] p-6 text-white sm:p-8">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#23C7B7] no-underline hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Overview
        </Link>
        <h1 className="type-page-title mt-4 text-white">
          Lifeline Grid — Visual Identity &amp; Design System
        </h1>
        <p className="type-hero-sub mt-2 max-w-2xl text-[var(--color-ink-inverse-muted)]">
          Authoritative Prompt 13A visual reference: colour science, WCAG 2.2 AA contrast pairings,
          Manrope / DM Sans / IBM Plex Mono typography scale, buttons, semantic badges, and shapes.
        </p>
      </div>

      {/* Brand Colours */}
      <section aria-labelledby="sg-brand-colours">
        <SectionHeader
          id="sg-brand-colours"
          eyebrow="Master Colour Palette"
          title="Brand & surface tokens"
          subtitle="Centralized CSS variables in frontend/src/styles/tokens.css."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {BRAND_SWATCHES.map((sw) => (
            <div
              key={sw.token}
              className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--brand-white)]"
            >
              <div className="h-16 w-full border-b border-[var(--border-default)]" style={{ backgroundColor: sw.hex }} />
              <div className="p-3">
                <p className="text-sm font-bold text-[var(--text-primary)]">{sw.name}</p>
                <p className="type-id mt-0.5 text-[var(--text-secondary)]">
                  {sw.hex} · {sw.token}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">{sw.use}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Operational Status Language */}
      <section aria-labelledby="sg-statuses">
        <SectionHeader
          id="sg-statuses"
          eyebrow="Semantic Status System"
          title="Operational truth badges (never colour alone)"
          subtitle="Every badge combines semantic colour, readable text, and a distinct Lucide icon."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SEMANTIC_BADGES.map((b) => (
            <div
              key={b.tone}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--brand-white)] p-4"
            >
              <StatusBadge tone={b.tone} label={b.label} />
              <p className="type-id mt-2.5 text-[var(--text-secondary)]">
                {b.fg} / {b.bg}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{b.note}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Typography Specimens */}
      <section
        aria-labelledby="sg-typography"
        className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--brand-white)] p-6"
      >
        <SectionHeader
          id="sg-typography"
          eyebrow="Typography Pairing"
          title="Manrope · DM Sans · IBM Plex Mono"
          subtitle="Responsive clamp() scale with tabular numerals for operational metrics and identifiers."
        />
        <div className="mt-5 divide-y divide-[var(--border-default)]">
          <div className="py-4">
            <p className="type-id text-[var(--text-muted)]">Hero Headline — Manrope 800 (38px → 64px)</p>
            <p className="type-hero mt-1 text-[var(--brand-midnight)]">One connected response.</p>
          </div>
          <div className="py-4">
            <p className="type-id text-[var(--text-muted)]">Page Title — Manrope 700 (27px → 36px)</p>
            <p className="type-page-title mt-1 text-[var(--brand-midnight)]">Tricity Emergency Command Centre</p>
          </div>
          <div className="py-4">
            <p className="type-id text-[var(--text-muted)]">Section Heading — Manrope 700 (21px → 25px)</p>
            <p className="type-section mt-1 text-[var(--brand-midnight)]">Know which resources are genuinely ready.</p>
          </div>
          <div className="py-4">
            <p className="type-id text-[var(--text-muted)]">Body Text — DM Sans 400 (15px → 16px)</p>
            <p className="mt-1 max-w-2xl text-[var(--text-secondary)]">
              Lifeline Grid connects emergency intake, ambulance readiness, hospital coordination, and mission handover through one auditable operational platform.
            </p>
          </div>
          <div className="py-4">
            <p className="type-id text-[var(--text-muted)]">Operational Identifiers &amp; KPIs — IBM Plex Mono (tabular-nums)</p>
            <p className="type-kpi mt-1 text-[var(--brand-midnight)]">36 · CM-2026-DEMO-0001</p>
          </div>
        </div>
      </section>

      {/* Button Hierarchy & KPI Example */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--brand-white)] p-6">
          <h2 className="type-card-title text-[var(--brand-midnight)]">Button Hierarchy</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="lg-btn-primary">Accept Referral</button>
            <button type="button" className="lg-btn-secondary">Request Clarification</button>
            <button type="button" className="lg-btn-critical">Escalate Mission</button>
            <button type="button" className="lg-btn-primary" disabled>Disabled Action</button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <KpiCard label="Registered Ambulances" value={36} subtext="Synthetic Tricity demo fleet" tone="default" />
          <KpiCard label="Verified Ready" value={1} subtext="TRUSTNET VERIFIED_CURRENT" tone="success" />
        </div>
      </section>
    </div>
  );
}
