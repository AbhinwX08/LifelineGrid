import { HelpCircle, MessageSquare, RotateCcw, Send, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIFELINE_FAQ_ENTRIES, type FaqEntry } from '../../data/faq.data';
import { matchFaqQuestion } from '../../utils/faq-matcher';

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  timestamp: string;
  candidates?: FaqEntry[];
  followUp?: FaqEntry;
}

function formatFaqTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

const STARTER_IDS = [
  'what-is-lifelinegrid',
  'emergency-request-start',
  'care-mission-id',
  'replaces-emergency-services',
  'current-limitations',
];

export function ProjectFaqChatbot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const closeDialog = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => {
      launcherRef.current?.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDialog();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeDialog]);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  const starterQuestions = LIFELINE_FAQ_ENTRIES.filter((e) => STARTER_IDS.includes(e.id));

  const clearConversation = () => {
    setMessages([]);
    setInput('');
    inputRef.current?.focus({ preventScroll: true });
  };

  const submitQuestion = (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    const res = matchFaqQuestion(trimmed);
    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `u-${crypto.randomUUID()}`,
      role: 'user',
      text: trimmed,
      timestamp: now,
    };

    let botMsg: ChatMessage;
    if (res.kind === 'MATCH') {
      botMsg = {
        id: `b-${crypto.randomUUID()}`,
        role: 'bot',
        text: res.entry.answer,
        timestamp: now,
        followUp: res.followUp,
      };
    } else if (res.kind === 'AMBIGUOUS') {
      botMsg = {
        id: `b-${crypto.randomUUID()}`,
        role: 'bot',
        text: res.message,
        timestamp: now,
        candidates: res.candidates,
      };
    } else {
      botMsg = {
        id: `b-${crypto.randomUUID()}`,
        role: 'bot',
        text: res.message,
        timestamp: now,
      };
    }

    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuestion(input);
  };

  return (
    <div className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 lg:bottom-4">
      {!open ? (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Project FAQ — open Lifeline Grid help"
          aria-expanded={false}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#27e8f2]/45 bg-[#061a2b]/95 px-4 py-2.5 text-xs font-bold text-[#eaf7fc] shadow-lg backdrop-blur transition hover:border-[#27e8f2] hover:bg-[#0a263b]"
        >
          <HelpCircle className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <span>Project FAQ</span>
        </button>
      ) : (
        <section
          role="dialog"
          aria-label="LifelineGrid Project FAQ Chatbot"
          className="flex h-[460px] max-h-[calc(100dvh-7.5rem)] w-[min(360px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[#17445b] bg-[#051422] text-[#eaf7fc] shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-[#17445b] bg-[#061a2b] px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
              <div>
                <h2 className="text-xs font-bold">LifelineGrid FAQ</h2>
                <p className="text-[10px] text-[#88aec2]">
                  Static docs helper · Not medical advice
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearConversation}
                  aria-label="Clear FAQ conversation"
                  title="New conversation"
                  className="cursor-pointer rounded-lg p-1 text-[#a9c2d0] hover:bg-[#17445b]/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={closeDialog}
                aria-label="Close FAQ chatbot"
                className="cursor-pointer rounded-lg p-1 text-[#a9c2d0] hover:bg-[#17445b]/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3 text-[#cde3ee]">
                  Ask a basic question about LifelineGrid’s documented features. For emergencies,
                  call <strong>112</strong> directly.
                </p>
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase text-[#88aec2]">
                    Suggested questions
                  </p>
                  {starterQuestions.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => submitQuestion(entry.question)}
                      className="block w-full cursor-pointer rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-2 text-left text-[11px] font-medium text-[#eaf7fc] hover:border-[#27e8f2]"
                    >
                      {entry.question}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="space-y-1">
                  <div
                    className={`max-w-[90%] rounded-xl px-3 py-2 leading-relaxed ${
                      msg.role === 'user'
                        ? 'ml-auto bg-[#077d73] text-white'
                        : 'border border-[#17445b] bg-[#061c2c] text-[#eaf7fc]'
                    }`}
                  >
                    {msg.text}
                  </div>
                  <p
                    className={`px-1 text-[9.5px] text-[#7ea2b8] ${
                      msg.role === 'user' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {formatFaqTime(msg.timestamp)}
                  </p>
                  {msg.candidates && (
                    <div className="space-y-1">
                      {msg.candidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => submitQuestion(cand.question)}
                          className="block w-full cursor-pointer rounded-lg border border-[#27e8f2]/40 bg-[#072235] px-2.5 py-1.5 text-left text-[11px] text-[#7ef2f7] hover:bg-[#0d334c]"
                        >
                          {cand.question}
                        </button>
                      ))}
                    </div>
                  )}
                  {msg.followUp && (
                    <button
                      type="button"
                      onClick={() => submitQuestion(msg.followUp!.question)}
                      className="cursor-pointer rounded-full border border-[#17445b] px-2.5 py-1 text-[10px] text-[#7ef2f7] hover:border-[#27e8f2]"
                    >
                      Related: {msg.followUp.question}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#17445b] bg-[#061a2b] p-2.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={300}
              placeholder="Ask about LifelineGrid..."
              aria-label="Ask a project FAQ question"
              className="min-w-0 flex-1 rounded-lg border border-[#17445b] bg-[#051422] px-3 py-2 text-xs text-[#eaf7fc] placeholder-[#6c8ea3] focus:border-[#27e8f2] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send FAQ question"
              className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-[#077d73] p-2 text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
