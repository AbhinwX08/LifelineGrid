import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WORKSPACE_SHOWCASE_ITEMS } from '../../data/workspace-showcase';
import { SkateDeckRail, type SkateDeck } from './SkateDeckRail';

export function WorkspaceShowcase() {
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
              <p className="text-xs leading-relaxed text-[#b8c8d6]">{ws.modalSummary}</p>
              <Link
                to={ws.ctaTo}
                className="inline-flex items-center gap-2 rounded-full bg-[#077d73] px-5 py-2.5 text-xs font-bold text-white no-underline transition-colors hover:bg-[#00a99d] focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
              >
                <span>{ws.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          );
        }}
      />
    </section>
  );
}

export default WorkspaceShowcase;
