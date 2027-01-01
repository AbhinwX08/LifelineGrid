import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { WORKSPACE_SHOWCASE_ITEMS } from '../../data/workspace-showcase';
import { openWorkspaceInNewTab } from '../../utils/open-workspace-tab';
import { Mark, MarkerText } from '../ui/kokonut-marker-text';
import { SkateDeckRail, type SkateDeck } from './SkateDeckRail';

const MODAL_KEY_PHRASE: Record<string, { phrase: string; type: 'highlight' | 'underline' }> = {
  patient: { phrase: 'direct 112 / 108 access permanently visible', type: 'underline' },
  dispatcher: { phrase: 'eligibility-first ambulance recommendations', type: 'highlight' },
  ambulance: { phrase: 'One-Tap Shift Check-In backed by TRUSTNET', type: 'highlight' },
  hospital: { phrase: 'explicit Accept, Clarify, or Decline decisions', type: 'highlight' },
  clinician: { phrase: 'formal packet reviews', type: 'highlight' },
  admin: { phrase: 'append-only audit logs with redacted CSV export', type: 'underline' },
};

function renderMarkedSummary(id: string, summary: string, accentHex: string) {
  const cfg = MODAL_KEY_PHRASE[id];
  if (!cfg) return <p className="text-xs leading-relaxed text-[#bdccda]">{summary}</p>;
  const idx = summary.indexOf(cfg.phrase);
  if (idx === -1) return <p className="text-xs leading-relaxed text-[#bdccda]">{summary}</p>;
  const before = summary.slice(0, idx);
  const after = summary.slice(idx + cfg.phrase.length);
  return (
    <MarkerText as="p" key={id} show gap={160} className="text-xs leading-relaxed text-[#bdccda]">
      {before}
      <Mark
        type={cfg.type}
        color={accentHex}
        strokeWidth={cfg.type === 'underline' ? 1.8 : undefined}
        className={cfg.type === 'highlight' ? 'text-[#f3f7fc]' : undefined}
      >
        {cfg.phrase}
      </Mark>
      {after}
    </MarkerText>
  );
}

export function WorkspaceShowcase() {
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const deckItems: SkateDeck[] = WORKSPACE_SHOWCASE_ITEMS.map((ws) => ({
    id: ws.id,
    name: ws.name,
    series: ws.subtitle,
    tag: ws.tag,
    description: ws.description,
    details: ws.capabilities,
    image: ws.image,
    accentHex: ws.accentHex,
  }));

  return (
    <section
      id="workspace-showcase"
      aria-label="Lifeline Grid six coordinated workspaces showcase"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
    >
      <SkateDeckRail
        items={deckItems}
        eyebrow="THE LIFELINE GRID ECOSYSTEM"
        heading="One connected response. Six coordinated workspaces."
        subheading="Lifeline Grid connects patients, dispatchers, ambulance crews, hospitals, clinicians and administrators through one coordinated emergency-response platform."
        caption="Explore the workspaces that bring emergency coordination together."
        detailAction={(deck) => {
          const ws = WORKSPACE_SHOWCASE_ITEMS.find((item) => item.id === deck.id);
          if (!ws) return null;
          return (
            <div className="space-y-3">
              {renderMarkedSummary(ws.id, ws.modalSummary, ws.accentHex)}
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={ws.ctaTo}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${ws.ctaLabel} in a new tab`}
                  onClick={(e) => {
                    e.preventDefault();
                    const opened = openWorkspaceInNewTab(ws.ctaTo);
                    setBlockedId(opened ? null : ws.id);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[#077d73] px-5 py-2.5 text-xs font-bold text-white no-underline transition-colors hover:bg-[#00a99d] focus-visible:outline-2 focus-visible:outline-[#35d6c3]"
                >
                  <span>{ws.ctaLabel}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <span className="font-mono text-[10px] text-[#9eb8c7]">Opens in new tab</span>
              </div>
              {blockedId === ws.id ? (
                <p
                  role="alert"
                  className="rounded-lg border border-[#ffb547]/50 bg-[#2a1d06]/90 px-3 py-2 text-[11px] text-[#ffe1a6]"
                >
                  Pop-up blocked by browser.{' '}
                  <a
                    href={ws.ctaTo}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setBlockedId(null)}
                    className="font-bold underline underline-offset-2 hover:text-white"
                  >
                    Open {ws.name} in a new tab
                  </a>
                  .
                </p>
              ) : null}
            </div>
          );
        }}
      />
    </section>
  );
}

export default WorkspaceShowcase;
