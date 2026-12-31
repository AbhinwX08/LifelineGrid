import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  ArrowRight,
  Building2,
  ClipboardList,
  Database,
  FileText,
  HeartPulse,
  Link2,
  ShieldCheck,
  Siren,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import type { ChatbotVisualThemeConfig } from '../../config/chatbot-identities.config';

interface ChatbotSuggestedGridProps {
  questions: string[];
  visual: ChatbotVisualThemeConfig;
  onSelectQuestion: (question: string) => void;
  disabled?: boolean;
}

interface TopicBadgeSpec {
  icon: typeof Siren;
  fg: string;
  bg: string;
  border: string;
}

function getBadgeForQuestion(question: string): TopicBadgeSpec {
  const q = question.toLowerCase();
  if (/emergency|112|108|escalat|critical|alert|suspended/.test(q)) {
    return {
      icon: Siren,
      fg: '#fb7185',
      bg: 'rgba(244, 63, 94, 0.16)',
      border: 'rgba(251, 113, 133, 0.35)',
    };
  }
  if (/vital|health overview|reading|live or demo|outdated|anatomy/.test(q)) {
    return {
      icon: HeartPulse,
      fg: '#38bdf8',
      bg: 'rgba(56, 189, 248, 0.15)',
      border: 'rgba(56, 189, 248, 0.38)',
    };
  }
  if (/share|revoke|family|link|tracking/.test(q)) {
    return {
      icon: Link2,
      fg: '#22d3ee',
      bg: 'rgba(34, 211, 238, 0.14)',
      border: 'rgba(34, 211, 238, 0.36)',
    };
  }
  if (/submit|request while offline|packet|document|record|clarification/.test(q)) {
    return {
      icon: FileText,
      fg: '#34d399',
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.35)',
    };
  }
  if (/offline|sync|queue|replay/.test(q)) {
    return {
      icon: WifiOff,
      fg: '#34d399',
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.35)',
    };
  }
  if (/trustnet|security|secret|rbac|verify|verification|audit|freshness/.test(q)) {
    return {
      icon: ShieldCheck,
      fg: '#60a5fa',
      bg: 'rgba(96, 165, 250, 0.15)',
      border: 'rgba(96, 165, 250, 0.36)',
    };
  }
  if (/ambulance|shift|check-in|crew|fleet|dispatch|eta|route|haversine/.test(q)) {
    return {
      icon: Ambulance,
      fg: '#2dd4bf',
      bg: 'rgba(45, 212, 191, 0.14)',
      border: 'rgba(45, 212, 191, 0.35)',
    };
  }
  if (/hospital|bed|capacity|referral|handover/.test(q)) {
    return {
      icon: Building2,
      fg: '#67e8f9',
      bg: 'rgba(103, 232, 249, 0.14)',
      border: 'rgba(103, 232, 249, 0.35)',
    };
  }
  if (/dlq|outbox|database|ledger|migration|mission|history/.test(q)) {
    return {
      icon: Database,
      fg: '#a5b4fc',
      bg: 'rgba(129, 140, 248, 0.15)',
      border: 'rgba(165, 180, 252, 0.35)',
    };
  }
  if (/simulation|production|warning/.test(q)) {
    return {
      icon: AlertTriangle,
      fg: '#fbbf24',
      bg: 'rgba(251, 191, 36, 0.14)',
      border: 'rgba(251, 191, 36, 0.35)',
    };
  }
  if (/status|step|mean|canonical/.test(q)) {
    return {
      icon: ClipboardList,
      fg: '#38bdf8',
      bg: 'rgba(56, 189, 248, 0.14)',
      border: 'rgba(56, 189, 248, 0.35)',
    };
  }
  return {
    icon: Activity,
    fg: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.35)',
  };
}

/**
 * Reference-matched 2×2 pill-shaped Suggested Questions grid with circular tinted icon badges
 * and a genuinely functional "See all →" toggle showing all starter prompts for the active role.
 */
export function ChatbotSuggestedGrid({
  questions,
  visual,
  onSelectQuestion,
  disabled = false,
}: ChatbotSuggestedGridProps) {
  const [showAll, setShowAll] = useState(false);
  const visibleQuestions = showAll ? questions : questions.slice(0, 4);
  const hasMore = questions.length > 4;

  return (
    <section aria-label="Suggested questions" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.09em] text-[#7be0ff]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: visual.borderGlowHex }} aria-hidden="true" />
          Suggested for you
        </p>
        {hasMore ? (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-semibold text-[#8ed8f8] transition hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
            aria-expanded={showAll}
          >
            <span>{showAll ? 'Show less' : 'See all'}</span>
            <ArrowRight
              className={`h-3 w-3 transition-transform ${showAll ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {visibleQuestions.map((question) => {
          const badge = getBadgeForQuestion(question);
          const Icon = badge.icon;
          return (
            <button
              key={question}
              type="button"
              disabled={disabled}
              onClick={() => onSelectQuestion(question)}
              className="lg-chat-glass-card group flex min-h-[58px] cursor-pointer items-center gap-2.5 rounded-[22px] px-3 py-2 text-left transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-transform duration-150 group-hover:scale-105"
                style={{
                  backgroundColor: badge.bg,
                  borderColor: badge.border,
                  color: badge.fg,
                  boxShadow: `0 0 12px -4px ${badge.fg}80`,
                }}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <span className="text-[11.5px] font-medium leading-[1.3] text-[#e8f5fc] group-hover:text-white">
                {question}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
