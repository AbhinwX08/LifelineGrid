import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AudioLines,
  BadgeCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Globe,
  GripVertical,
  History,
  MessageSquareText,
  Mic,
  MicOff,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getChatbotVisualIdentity } from '../../config/chatbot-identities.config';
import {
  archiveConversationApi,
  fetchMyAssistantApi,
  listConversationsApi,
  loadConversationApi,
  streamAssistantApi,
  type AssistantLanguageCode,
  type ConversationSummary,
  type KbCitation,
  type MyAssistantPayload,
  type RagAnswerResponse,
} from '../../services/chatbots.service';
import { getBrowserSpeechRecognitionCtor } from '../../utils/voice-accessibility';
import {
  getLoadedBrowserVoices,
  getSpeechLangCode,
  isSpeechSynthesisSupported,
  pauseAssistantSpeech,
  resolveDistinctAssistantVoices,
  resumeAssistantSpeech,
  speakAssistantMessage,
  stopAssistantSpeech,
  type AudioPlaybackState,
} from '../../utils/chatbot-voice-engine';
import { AssistantAvatar } from './AssistantAvatar';
import { ChatbotHeroStage } from './ChatbotHeroStage';
import { ChatbotSuggestedGrid } from './ChatbotSuggestedGrid';
import { SafeMarkdownMessage } from './SafeMarkdownMessage';
import { resolveChatbotRoleKey } from './chatbot-position-utils';
import { useDraggableChatbot } from './useDraggableChatbot';
import './chatbot-widget.css';

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  response?: Partial<RagAnswerResponse>;
  streaming?: boolean;
  isError?: boolean;
  failedQuestion?: string;
  timestamp: string;
}

const CONFIDENCE_LABELS: Record<
  RagAnswerResponse['uncertainty'],
  { label: string; className: string }
> = {
  HIGH_MATCH: {
    label: 'Strong KB Match',
    className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
  },
  MODERATE_MATCH: {
    label: 'KB Match',
    className: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200',
  },
  LOW_CONFIDENCE: {
    label: 'Closest Match',
    className: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
  },
  NO_MATCH: {
    label: 'Not in KB',
    className: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
  },
  POLICY_REFUSAL: {
    label: 'Safety Boundary',
    className: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
  },
};

const CLEAN_ROLE_LABELS: Record<string, string> = {
  AST_PATIENT: 'Patient Assistant',
  AST_DISPATCHER: 'Dispatcher Assistant',
  AST_AMBULANCE: 'Crew Assistant',
  AST_HOSPITAL: 'Hospital Assistant',
  AST_CLINICIAN: 'Clinician Assistant',
  AST_ADMIN: 'Admin Assistant',
};

function generateClientRequestId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatClockTime(iso: string): string {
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

/**
 * Unified multimodal AI assistant widget mounted inside all six authenticated dashboards.
 * Redesigned to closely match the approved luminous obsidian-cyan reference interface while
 * preserving 100% of backend API contracts, isolated KBs, role permissions, SSE streaming,
 * persisted history, safe Markdown, distinct voice identities, and HAVEN placeholder honesty.
 */
export function DashboardAssistantWidget() {
  const [payload, setPayload] = useState<MyAssistantPayload | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<AssistantLanguageCode>('en');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [input, setInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [expandedCitationKey, setExpandedCitationKey] = useState<string | null>(null);
  const [welcomeTimestamp] = useState(() => new Date().toISOString());

  // Voice Mode & Audio State Machine
  const [voiceMode, setVoiceMode] = useState(false);
  const [audioState, setAudioState] = useState<AudioPlaybackState>('idle');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [activeVoiceName, setActiveVoiceName] = useState<string | null>(null);
  const [volume, setVolume] = useState(0.95);
  const [listening, setListening] = useState(false);
  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');

  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<InstanceType<
    NonNullable<ReturnType<typeof getBrowserSpeechRecognitionCtor>>
  > | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const streamRafRef = useRef<number | null>(null);
  const streamPendingTextRef = useRef('');
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const headingId = useId();
  const categorySelectId = useId();

  const roleKey = resolveChatbotRoleKey(payload?.assistant.assistantId);
  const {
    launcherPos,
    panelPos,
    isDragging,
    repositionMode,
    launcherDragProps,
    headerDragProps,
  } = useDraggableChatbot({
    roleKey,
    open,
    launcherRef,
    panelRef,
  });

  useEffect(() => {
    const controller = new AbortController();
    fetchMyAssistantApi(controller.signal)
      .then((data) => {
        setPayload(data);
        setLoadFailed(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.warn('Unable to load dashboard assistant metadata:', err);
        setLoadFailed(true);
      });
    return () => {
      controller.abort();
      abortRef.current?.abort();
      if (streamRafRef.current !== null) {
        window.cancelAnimationFrame(streamRafRef.current);
        streamRafRef.current = null;
      }
      recognitionRef.current?.abort();
      stopAssistantSpeech();
    };
  }, []);

  useEffect(() => {
    if (!payload || !isSpeechSynthesisSupported()) return;
    const syncVoiceName = () => {
      const resolved = resolveDistinctAssistantVoices(
        getLoadedBrowserVoices(),
        language
      )[payload.assistant.assistantId];
      setActiveVoiceName(resolved.voiceName);
    };
    syncVoiceName();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoiceName);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoiceName);
    };
  }, [payload, language]);

  useEffect(() => {
    if (!voiceMode) {
      stopAssistantSpeech();
      recognitionRef.current?.stop();
      setListening(false);
      setSpeakingMessageId(null);
      setAudioState('idle');
    }
  }, [voiceMode]);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (historyOpen) setHistoryOpen(false);
        else setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 60);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, historyOpen]);

  useEffect(() => {
    if (!open || historyOpen) return;
    const container = messageScrollRef.current;
    if (!container || !shouldStickToBottomRef.current) return;
    container.scrollTop = container.scrollHeight;
  }, [messages, open, historyOpen, submitting]);

  const handleMessageScroll = () => {
    const container = messageScrollRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    shouldStickToBottomRef.current = distanceFromBottom <= 120;
  };

  const categoryNames = useMemo(() => {
    if (!payload) return [];
    return Object.keys(payload.knowledgeBase.categories).sort((a, b) => a.localeCompare(b));
  }, [payload]);

  if (loadFailed || !payload) {
    return null;
  }

  const { assistant, knowledgeBase, provider } = payload;
  const visual = getChatbotVisualIdentity(assistant.assistantId);
  const avatarSrc = assistant.avatarConfig.assetPath ?? visual.avatarPath;
  const accent = visual.accentHex;
  const speechSupported = isSpeechSynthesisSupported();
  const micSupported = Boolean(getBrowserSpeechRecognitionCtor());
  const providerAvailable = provider ? provider.available : true;
  const cleanRoleLabel = CLEAN_ROLE_LABELS[assistant.assistantId] ?? assistant.roleTitle;
  const providerBadge = provider?.externalModelConfigured
    ? `Grounded KB · ${provider.providerId}`
    : 'Grounded KB · Local';

  const themeVars = {
    '--chat-glow-rgb': visual.glowRgb,
  } as CSSProperties;

  const playExactText = (msgId: string, textToSpeak: string) => {
    setVoiceNotice(null);
    setAudioState('generating_audio');
    setSpeakingMessageId(msgId);
    const result = speakAssistantMessage({
      assistantId: assistant.assistantId,
      text: textToSpeak,
      language,
      volume,
      onStart: () => {
        setAudioState('speaking');
        setSpeakingMessageId(msgId);
      },
      onEnd: () => {
        setAudioState('completed');
        setSpeakingMessageId(null);
      },
      onError: (reason) => {
        setVoiceNotice(reason);
        setAudioState('failed');
        setSpeakingMessageId(null);
      },
    });
    if (result.voiceName) setActiveVoiceName(result.voiceName);
    if (!result.started && result.unavailableReason) {
      setVoiceNotice(result.unavailableReason);
      setAudioState('failed');
      setSpeakingMessageId(null);
    }
  };

  const handleTogglePlayPause = (msgId: string, text: string) => {
    if (speakingMessageId === msgId && audioState === 'speaking') {
      pauseAssistantSpeech();
      setAudioState('paused');
    } else if (speakingMessageId === msgId && audioState === 'paused') {
      resumeAssistantSpeech();
      setAudioState('speaking');
    } else {
      playExactText(msgId, text);
    }
  };

  const handleStopAudio = () => {
    stopAssistantSpeech();
    setSpeakingMessageId(null);
    setAudioState('cancelled');
  };

  const handleToggleMic = () => {
    const Ctor = getBrowserSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNotice('Voice input (microphone) is not supported in this browser. Type your question below.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      setAudioState('idle');
      return;
    }

    stopAssistantSpeech();
    setVoiceNotice(null);
    const recognition = new Ctor();
    recognition.lang = getSpeechLangCode(language);
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i]?.[0]?.transcript ?? '';
      }
      setInput(transcript.trim());
    };
    recognition.onerror = (event) => {
      setListening(false);
      setAudioState('failed');
      if (event.error === 'not-allowed' || event.error === 'permission-denied') {
        setMicPermission('denied');
        setVoiceNotice('Microphone permission denied. Please allow mic access or continue typing.');
      } else {
        setVoiceNotice(`Speech recognition stopped (${event.error}). You can edit or type your question.`);
      }
    };
    recognition.onend = () => {
      setListening(false);
      setAudioState((prev) => (prev === 'listening' ? 'idle' : prev));
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setMicPermission('granted');
      setListening(true);
      setAudioState('listening');
    } catch {
      setListening(false);
      setVoiceNotice('Could not start microphone. Please try again or type your message.');
    }
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (streamRafRef.current !== null) {
      window.cancelAnimationFrame(streamRafRef.current);
      streamRafRef.current = null;
    }
    stopAssistantSpeech();
    setSubmitting(false);
    setAudioState('cancelled');
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false, text: m.text || 'Cancelled.' } : m))
    );
  };

  const handleReset = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (streamRafRef.current !== null) {
      window.cancelAnimationFrame(streamRafRef.current);
      streamRafRef.current = null;
    }
    streamPendingTextRef.current = '';
    stopAssistantSpeech();
    recognitionRef.current?.stop();
    setListening(false);
    setSpeakingMessageId(null);
    setAudioState('idle');
    setVoiceNotice(null);
    setSubmitting(false);
    setSelectedCategory('');
    setInput('');
    setConversationId(null);
    setHistoryOpen(false);
    setHistoryError(null);
    setExpandedCitationKey(null);
    shouldStickToBottomRef.current = true;
    setMessages([]);
  };

  const loadHistoryList = async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const list = await listConversationsApi(assistant.assistantId);
      setConversations(list);
    } catch (err) {
      setConversations([]);
      setHistoryError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to load saved conversations right now.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistoryDrawer = async () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (!next) return;
    await loadHistoryList();
  };

  const resumeConversation = async (targetId: string) => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSubmitting(false);
    setHistoryLoading(true);
    setHistoryError(null);
    stopAssistantSpeech();
    try {
      const data = await loadConversationApi(assistant.assistantId, targetId);
      setConversationId(data.conversation.conversationId);
      const hydrated: ChatMessage[] = data.messages.map((m) => ({
        id: m.messageId,
        role: m.role,
        text: m.content,
        response:
          m.role === 'assistant'
            ? {
                conversationId: m.conversationId,
                knowledgeBaseId: knowledgeBase.knowledgeBaseId,
                uncertainty: m.uncertainty ?? undefined,
                grounded: m.grounded ?? undefined,
                citations: m.citations ?? [],
                safetyNote: m.safetyNote,
                providerId: m.providerId ?? undefined,
              }
            : undefined,
        timestamp: m.createdAt,
      }));
      shouldStickToBottomRef.current = true;
      setMessages(hydrated);
      setHistoryOpen(false);
    } catch (err) {
      setHistoryError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not open this conversation. Please try again.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const deleteConversation = async (targetId: string) => {
    try {
      await archiveConversationApi(assistant.assistantId, targetId);
      setConversations((prev) => prev.filter((c) => c.conversationId !== targetId));
      if (conversationId === targetId) handleReset();
    } catch {
      // Keep UI state intact
    }
  };

  const submitQuestion = async (rawQuestion: string, retryErrorMsgId?: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || submitting) return;

    recognitionRef.current?.stop();
    setListening(false);
    stopAssistantSpeech();
    setSpeakingMessageId(null);
    setVoiceNotice(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const clientRequestId = generateClientRequestId();
    const userMsg: ChatMessage = {
      id: `user-${clientRequestId}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    const pendingBotId = `bot-${clientRequestId}`;
    const pendingBotMsg: ChatMessage = {
      id: pendingBotId,
      role: 'assistant',
      text: '',
      streaming: true,
      timestamp: new Date().toISOString(),
    };

    if (streamRafRef.current !== null) {
      window.cancelAnimationFrame(streamRafRef.current);
      streamRafRef.current = null;
    }
    streamPendingTextRef.current = '';
    shouldStickToBottomRef.current = true;

    setHistoryOpen(false);
    setMessages((prev) =>
      retryErrorMsgId
        ? prev.map((m) => (m.id === retryErrorMsgId ? pendingBotMsg : m))
        : [...prev, userMsg, pendingBotMsg]
    );
    setInput('');
    setSubmitting(true);
    setAudioState('processing');

    const flushPendingDelta = () => {
      streamRafRef.current = null;
      const snapshot = streamPendingTextRef.current;
      setMessages((prev) =>
        prev.map((m) => (m.id === pendingBotId ? { ...m, text: snapshot } : m))
      );
    };

    try {
      await streamAssistantApi(
        assistant.assistantId,
        {
          question: trimmed,
          conversationId: conversationId ?? undefined,
          clientRequestId,
          category: selectedCategory || undefined,
          language,
        },
        {
          signal: controller.signal,
          onMeta: (meta) => {
            if (meta.conversationId) setConversationId(meta.conversationId);
          },
          onDelta: (piece) => {
            streamPendingTextRef.current += piece;
            if (streamRafRef.current === null) {
              streamRafRef.current = window.requestAnimationFrame(flushPendingDelta);
            }
          },
          onDone: (finalRes) => {
            if (streamRafRef.current !== null) {
              window.cancelAnimationFrame(streamRafRef.current);
              streamRafRef.current = null;
            }
            streamPendingTextRef.current = '';
            if (finalRes.conversationId) setConversationId(finalRes.conversationId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === pendingBotId
                  ? {
                      ...m,
                      id: finalRes.requestId,
                      text: finalRes.answer,
                      response: finalRes,
                      streaming: false,
                      timestamp: finalRes.answeredAt,
                    }
                  : m
              )
            );
            setAudioState('idle');
            if (voiceMode) {
              playExactText(finalRes.requestId, finalRes.answer);
            }
          },
        }
      );
    } catch (err) {
      if (streamRafRef.current !== null) {
        window.cancelAnimationFrame(streamRafRef.current);
        streamRafRef.current = null;
      }
      streamPendingTextRef.current = '';
      if (controller.signal.aborted) return;
      const message =
        err instanceof Error && err.message
          ? err.message
          : `${assistant.name} is temporarily unavailable. Please try again.`;
      setInput(trimmed);
      setAudioState('failed');
      setMessages((prev) =>
        prev.map((m) =>
          m.id === pendingBotId
            ? {
                ...m,
                text: message,
                streaming: false,
                isError: true,
                failedQuestion: trimmed,
              }
            : m
        )
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitQuestion(input);
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitQuestion(input);
    }
  };

  const renderCitationRow = (msgId: string, citation: KbCitation) => {
    const key = `${msgId}-${citation.id}`;
    const expanded = expandedCitationKey === key;
    return (
      <div
        key={key}
        className="rounded-xl border border-cyan-300/15 bg-[#041524]/82 px-2.5 py-1.5 text-[11px]"
      >
        <button
          type="button"
          onClick={() => setExpandedCitationKey(expanded ? null : key)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[#c6dce8] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300"
          aria-expanded={expanded}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <BookOpen className="h-3 w-3 shrink-0 opacity-85" style={{ color: visual.borderGlowHex }} />
            <span className="font-mono text-[10px] font-semibold" style={{ color: visual.borderGlowHex }}>
              {citation.id}
            </span>
            <span className="truncate text-[#eaf7fc]">{citation.category}</span>
            <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#b5cedc]">
              {citation.difficulty}
            </span>
          </span>
          {expanded ? (
            <ChevronUp className="h-3 w-3 shrink-0 text-[#8fb0c2]" />
          ) : (
            <ChevronDown className="h-3 w-3 shrink-0 text-[#8fb0c2]" />
          )}
        </button>
        {expanded ? (
          <div className="mt-1.5 space-y-1 border-t border-white/10 pt-1.5 text-[10px] leading-relaxed text-[#b2ccd9]">
            <p>
              <strong className="text-[#eaf7fc]">Source:</strong> {citation.source}
            </p>
            <p>
              <strong className="text-[#eaf7fc]">Feature:</strong> {citation.relevantFeature}
            </p>
            <p>
              <strong className="text-[#eaf7fc]">Safety note:</strong> {citation.safetyNote}
            </p>
            <p className="font-mono text-[9.5px] text-[#7ea1b4]">
              Match score: {(citation.relevanceScore * 100).toFixed(0)}%
            </p>
          </div>
        ) : null}
      </div>
    );
  };

  const showWelcomeScreen = messages.length === 0 && !historyOpen;

  const widgetContent = (
    <div style={themeVars}>
      {open ? (
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={headingId}
          data-assistant-id={assistant.assistantId}
          data-voice-mode={voiceMode ? 'on' : 'off'}
          data-audio-state={audioState}
          data-conversation-id={conversationId ?? ''}
          data-dragging={isDragging ? 'true' : 'false'}
          style={
            panelPos
              ? { transform: `translate3d(${panelPos.x}px, ${panelPos.y}px, 0)` }
              : undefined
          }
          className={`lg-chat-panel lg-chat-animate-open fixed top-0 left-0 flex h-[min(calc(100dvh-166px),748px)] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[28px] text-[#eaf7fc] backdrop-blur-2xl sm:h-[min(calc(100dvh-100px),748px)] sm:w-[532px] sm:max-w-none ${
            isDragging ? 'z-[90] select-none shadow-[0_28px_70px_-16px_rgba(0,0,0,0.85)]' : 'z-40'
          }`}
        >
          {/* Draggable Header — drag empty header surface to move expanded window; controls unaffected */}
          <header
            {...headerDragProps}
            title="Drag header to reposition assistant"
            className={`relative z-10 flex shrink-0 touch-none items-center justify-between gap-2.5 border-b border-cyan-300/18 px-3.5 py-2.5 sm:px-5 sm:py-3 ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{ background: visual.headerGradient }}
          >
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <GripVertical
                className="h-4 w-4 shrink-0 text-cyan-200/60"
                aria-hidden="true"
              />
              <div className="relative shrink-0">
                <AssistantAvatar
                  src={avatarSrc}
                  initials={visual.fallbackInitials}
                  alt={visual.altText}
                  accentHex={visual.borderGlowHex}
                  sizeClass="h-10 w-10 sm:h-12 sm:w-12"
                  textSizeClass="text-xs sm:text-sm"
                  ring
                />
                <span
                  className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-[#061e32] sm:h-3.5 sm:w-3.5 ${
                    providerAvailable
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : 'bg-rose-400'
                  }`}
                  title={providerAvailable ? 'AI service ready' : 'AI service unavailable'}
                  aria-label={providerAvailable ? 'AI service ready' : 'AI service unavailable'}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2
                    id={headingId}
                    className="truncate text-[16px] font-bold leading-tight tracking-tight text-white sm:text-[18px]"
                  >
                    {visual.displayName}
                  </h2>
                  <BadgeCheck
                    className="h-[17px] w-[17px] shrink-0 fill-[#38bdf8] text-[#051a2e]"
                    aria-label="Verified Lifeline Grid assistant"
                  />
                  <span className="sr-only">({assistant.name})</span>
                </div>
                <p className="truncate text-[11px] font-medium text-[#b5d0e0] sm:text-[11.5px]">
                  {assistant.roleTitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => void openHistoryDrawer()}
                aria-label="Conversation history"
                aria-pressed={historyOpen}
                title="Past conversations"
                className={`lg-chat-icon-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 sm:h-[34px] sm:w-[34px] ${
                  historyOpen ? 'border-cyan-300/70 bg-cyan-400/20 text-white' : 'text-[#d9eef8]'
                }`}
              >
                <History className="h-[15px] w-[15px]" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                aria-label="New conversation"
                title="Start new conversation"
                className="lg-chat-icon-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#d9eef8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 sm:h-[34px] sm:w-[34px]"
              >
                <RotateCcw className="h-[15px] w-[15px]" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={`Minimise ${assistant.name} assistant`}
                title="Minimise"
                className="lg-chat-icon-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#d9eef8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 sm:h-[34px] sm:w-[34px]"
              >
                <Minus className="h-[15px] w-[15px]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAssistantSpeech();
                  recognitionRef.current?.stop();
                  setListening(false);
                  setOpen(false);
                }}
                aria-label={`Close ${assistant.name} assistant`}
                title="Close"
                className="lg-chat-icon-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#d9eef8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 sm:h-[34px] sm:w-[34px]"
              >
                <X className="h-[15px] w-[15px]" />
              </button>
            </div>
          </header>

          {/* Reference Control Strip — Pill Text/Voice Toggle + Language Capsule + Topic Filter Capsule */}
          <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-cyan-300/14 bg-[#041524]/70 px-4 py-2 text-xs sm:px-5">
            {/* Text / Voice Segmented Pill */}
            <div
              className="inline-flex items-center rounded-full border border-cyan-300/22 bg-[#061c2e]/90 p-0.5"
              role="group"
              aria-label="Interaction mode"
            >
              <button
                type="button"
                onClick={() => setVoiceMode(false)}
                aria-pressed={!voiceMode}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                  !voiceMode
                    ? 'text-[#031524] shadow-[0_0_16px_-4px_rgba(56,189,248,0.85)]'
                    : 'text-[#cde3ef] hover:text-white'
                }`}
                style={
                  !voiceMode
                    ? { background: 'linear-gradient(135deg, #27d3f3 0%, #38bdf8 100%)' }
                    : undefined
                }
              >
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setVoiceMode(true);
                  setVoiceNotice(null);
                }}
                aria-pressed={voiceMode}
                disabled={!speechSupported}
                title={
                  speechSupported
                    ? `Enable Voice Mode (${visual.voiceLabel})`
                    : 'Speech synthesis unavailable in this browser'
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 disabled:cursor-not-allowed disabled:opacity-45 ${
                  voiceMode
                    ? 'text-[#031524] shadow-[0_0_16px_-4px_rgba(56,189,248,0.85)]'
                    : 'text-[#cde3ef] hover:text-white'
                }`}
                style={
                  voiceMode
                    ? { background: 'linear-gradient(135deg, #27d3f3 0%, #38bdf8 100%)' }
                    : undefined
                }
              >
                <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
                Voice
              </button>
            </div>

            {/* Right Pills: Globe + EN | HI & Topic Dropdown */}
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-full border border-cyan-300/22 bg-[#061c2e]/90 px-2 py-0.5">
                <Globe className="h-3.5 w-3.5 shrink-0 text-[#9bc5dc]" aria-hidden="true" />
                {assistant.supportedLanguages.map((code) => {
                  const active = language === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={`cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300 ${
                        active
                          ? 'bg-cyan-400/22 text-white'
                          : 'text-[#9cb9c9] hover:text-white'
                      }`}
                      aria-pressed={active}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>

              <div className="relative inline-flex items-center">
                <Clock
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#9bc5dc]"
                  aria-hidden="true"
                />
                <label htmlFor={categorySelectId} className="sr-only">
                  Filter by topic
                </label>
                <select
                  id={categorySelectId}
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="h-7 max-w-[132px] cursor-pointer appearance-none rounded-full border border-cyan-300/22 bg-[#061c2e]/90 pr-7 pl-7 text-[11.5px] font-medium text-[#e0f2fb] outline-none transition hover:border-cyan-300/45 focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  <option value="">All topics</option>
                  {categoryNames.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[#9bc5dc]"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {/* Active Voice Mode Status Bar */}
          {voiceMode ? (
            <div
              className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-cyan-300/18 px-4 py-1.5 text-[10.5px]"
              style={{ backgroundColor: visual.surfaceTint }}
            >
              <div className="flex min-w-0 items-center gap-1.5 text-[#d7ecf7]">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    audioState === 'speaking' || audioState === 'listening'
                      ? 'animate-pulse bg-emerald-400'
                      : audioState === 'failed'
                        ? 'bg-rose-400'
                        : 'bg-sky-400'
                  }`}
                />
                <span className="truncate">
                  {audioState === 'speaking'
                    ? `${assistant.name} speaking (${activeVoiceName ?? visual.voiceLabel})`
                    : audioState === 'paused'
                      ? 'Playback paused'
                      : audioState === 'listening'
                        ? 'Listening — speak your question…'
                        : `Voice ready · ${activeVoiceName ?? visual.voiceLabel}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {audioState === 'speaking' || audioState === 'paused' ? (
                  <button
                    type="button"
                    onClick={handleStopAudio}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 font-semibold text-white hover:bg-white/20"
                  >
                    <VolumeX className="h-2.5 w-2.5" />
                    Stop
                  </button>
                ) : null}
                <label className="inline-flex items-center gap-1 text-[#b2cddc]">
                  <span className="sr-only">Playback volume</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="h-1 w-14 cursor-pointer accent-cyan-400"
                  />
                </label>
              </div>
            </div>
          ) : null}

          {voiceNotice ? (
            <div className="relative z-10 shrink-0 border-b border-amber-400/25 bg-amber-500/12 px-4 py-1.5 text-[10.5px] text-amber-100">
              {voiceNotice}
            </div>
          ) : null}

          {/* Main Scrollable Content Area */}
          {historyOpen ? (
            <div className="lg-chat-scroll relative z-10 flex-1 space-y-2 overflow-y-auto px-4 py-3.5 sm:px-5">
              <div className="flex items-center justify-between px-0.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#7be0ff]">
                  Your {assistant.name} Threads
                </p>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  className="cursor-pointer text-[11px] font-semibold text-[#b5cedc] hover:text-white"
                >
                  Back to chat
                </button>
              </div>
              {historyLoading ? (
                <p className="py-6 text-center text-xs text-[#9eb9c9]">Loading conversations…</p>
              ) : historyError ? (
                <div className="space-y-2 rounded-2xl border border-rose-400/35 bg-rose-500/12 p-4 text-center text-xs text-rose-100">
                  <p>{historyError}</p>
                  <button
                    type="button"
                    onClick={() => void loadHistoryList()}
                    className="cursor-pointer rounded-full border border-rose-300/40 bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-500/35"
                  >
                    Retry
                  </button>
                </div>
              ) : conversations.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#89a7b8]">
                  No saved threads yet for {assistant.name}.
                </p>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv.conversationId}
                    className={`lg-chat-glass-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs transition ${
                      conv.conversationId === conversationId ? 'border-cyan-300/60' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void resumeConversation(conv.conversationId)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <p className="truncate font-semibold text-[#eaf7fc]">{conv.title}</p>
                      <p className="text-[10.5px] text-[#8baab9]">{conv.messageCount} messages</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteConversation(conv.conversationId)}
                      aria-label="Delete conversation"
                      className="shrink-0 cursor-pointer rounded-full p-1.5 text-[#8baab9] hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : showWelcomeScreen ? (
            /* Reference-Matched Welcome Screen: Hero Stage + Welcome Bubble + 2×2 Pill Grid */
            <div className="lg-chat-scroll relative z-10 flex flex-1 flex-col overflow-y-auto">
              <ChatbotHeroStage
                assistantName={assistant.name}
                avatarSrc={avatarSrc}
                visual={visual}
                providerAvailable={providerAvailable}
                voiceMode={voiceMode}
                speechSupported={speechSupported}
                volume={volume}
                activeVoiceName={activeVoiceName}
                onToggleVoiceMode={(next) => {
                  setVoiceMode(next);
                  setVoiceNotice(null);
                }}
                onVolumeChange={setVolume}
              />

              <div className="flex flex-1 flex-col justify-between gap-3.5 px-4 pt-2 pb-3 sm:px-5">
                {/* Welcome Bubble Row matching reference chat preview */}
                <div className="flex items-start gap-2.5 border-t border-cyan-300/14 pt-3">
                  <AssistantAvatar
                    src={avatarSrc}
                    initials={visual.fallbackInitials}
                    alt={visual.altText}
                    accentHex={visual.borderGlowHex}
                    sizeClass="mt-0.5 h-10 w-10"
                    textSizeClass="text-xs"
                    ring
                    decorative
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-1.5 px-0.5 text-[11.5px]">
                      <span className="font-semibold text-white">{visual.displayName}</span>
                      <span className="text-[#8baec2]">· {formatClockTime(welcomeTimestamp)}</span>
                    </div>
                    <div className="lg-chat-glass-card rounded-2xl rounded-tl-md px-3.5 py-2.5 text-[13px] leading-[1.52] text-[#eaf7fc]">
                      {assistant.welcomeMessage[language] ?? assistant.welcomeMessage.en}
                    </div>
                  </div>
                </div>

                {/* 2×2 Suggested Question Pill Grid */}
                <ChatbotSuggestedGrid
                  questions={assistant.starterQuestions}
                  visual={visual}
                  onSelectQuestion={(q) => void submitQuestion(q)}
                  disabled={submitting}
                />
              </div>
            </div>
          ) : (
            /* Live Conversation View — preserves all streaming, citations, TTS & markdown features */
            <div
              ref={messageScrollRef}
              onScroll={handleMessageScroll}
              className="lg-chat-scroll relative z-10 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5"
              aria-live="polite"
              aria-relevant="additions text"
            >
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex flex-col items-end gap-1">
                      <div
                        className="max-w-[84%] rounded-2xl rounded-br-sm px-4 py-2.5 text-[13.5px] font-medium leading-[1.52] shadow-lg"
                        style={{
                          background: visual.userBubbleBg,
                          color: visual.userBubbleText,
                        }}
                      >
                        {msg.text}
                      </div>
                      <span className="px-1 text-[10px] text-[#8baec2]">
                        You · {formatClockTime(msg.timestamp)}
                      </span>
                    </div>
                  );
                }

                const conf = msg.response?.uncertainty
                  ? CONFIDENCE_LABELS[msg.response.uncertainty]
                  : null;
                const isThinking = Boolean(msg.streaming && !msg.text);
                const isThisSpeaking = speakingMessageId === msg.id && audioState === 'speaking';
                const isThisPaused = speakingMessageId === msg.id && audioState === 'paused';

                return (
                  <div key={msg.id} className="flex items-start gap-2.5">
                    <AssistantAvatar
                      src={avatarSrc}
                      initials={visual.fallbackInitials}
                      alt={visual.altText}
                      accentHex={visual.borderGlowHex}
                      sizeClass="mt-0.5 h-9 w-9"
                      textSizeClass="text-[11px]"
                      ring
                      decorative
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-1.5 px-0.5 text-[11px]">
                        <span className="font-semibold text-white">{visual.displayName}</span>
                        <span className="text-[#8baec2]">· {formatClockTime(msg.timestamp)}</span>
                      </div>

                      <div
                        className={`rounded-2xl rounded-tl-md border px-4 py-3 text-[13.5px] leading-[1.58] ${
                          msg.isError
                            ? 'border-rose-400/40 bg-rose-500/12 text-rose-100'
                            : 'lg-chat-glass-card text-[#eaf7fc]'
                        }`}
                      >
                        {isThinking ? (
                          <div className="flex items-center gap-2 py-0.5 text-[12px] text-[#b8d4e3]">
                            <span>{visual.thinkingLabel}</span>
                            <span className="inline-flex gap-0.5" aria-hidden="true">
                              <span
                                className="h-1.5 w-1.5 animate-bounce rounded-full"
                                style={{ backgroundColor: visual.borderGlowHex, animationDelay: '0ms' }}
                              />
                              <span
                                className="h-1.5 w-1.5 animate-bounce rounded-full"
                                style={{ backgroundColor: visual.borderGlowHex, animationDelay: '150ms' }}
                              />
                              <span
                                className="h-1.5 w-1.5 animate-bounce rounded-full"
                                style={{ backgroundColor: visual.borderGlowHex, animationDelay: '300ms' }}
                              />
                            </span>
                          </div>
                        ) : (
                          <>
                            {conf ? (
                              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-semibold ${conf.className}`}
                                  >
                                    {msg.response?.grounded ? (
                                      <ShieldCheck className="h-2.5 w-2.5" />
                                    ) : (
                                      <AlertCircle className="h-2.5 w-2.5" />
                                    )}
                                    {conf.label}
                                  </span>
                                  {msg.response?.usedFollowUpContext ? (
                                    <span className="rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] text-[#b8d4e3]">
                                      Context linked
                                    </span>
                                  ) : null}
                                </div>

                                {!msg.streaming && !msg.isError && speechSupported ? (
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePlayPause(msg.id, msg.text)}
                                    aria-label={
                                      isThisSpeaking
                                        ? 'Pause spoken response'
                                        : isThisPaused
                                          ? 'Resume spoken response'
                                          : `Listen to ${assistant.name} read this exact response`
                                    }
                                    title={
                                      isThisSpeaking
                                        ? 'Pause'
                                        : isThisPaused
                                          ? 'Resume'
                                          : 'Listen / Replay exact response'
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-cyan-300/25 bg-white/5 px-2 py-0.5 text-[9.5px] text-[#d5e7f2] transition hover:border-cyan-300/50 hover:bg-white/10 hover:text-white"
                                  >
                                    {isThisSpeaking ? (
                                      <>
                                        <Pause className="h-2.5 w-2.5" />
                                        Pause
                                      </>
                                    ) : isThisPaused ? (
                                      <>
                                        <Play className="h-2.5 w-2.5" />
                                        Resume
                                      </>
                                    ) : (
                                      <>
                                        <Volume2 className="h-2.5 w-2.5" />
                                        Listen
                                      </>
                                    )}
                                  </button>
                                ) : null}
                              </div>
                            ) : null}

                            <SafeMarkdownMessage content={msg.text} />

                            {msg.streaming ? (
                              <span
                                className="ml-0.5 inline-block h-3 w-1.5 animate-pulse align-middle"
                                style={{ backgroundColor: accent }}
                              />
                            ) : null}

                            {msg.isError && msg.failedQuestion ? (
                              <button
                                type="button"
                                onClick={() => void submitQuestion(msg.failedQuestion!, msg.id)}
                                className="mt-2 cursor-pointer rounded-full border border-rose-300/40 bg-rose-500/20 px-3 py-1 text-[10.5px] font-semibold text-rose-100 hover:bg-rose-500/30"
                              >
                                Retry question
                              </button>
                            ) : null}

                            {msg.response?.languageNotice ? (
                              <p className="mt-2 rounded-md border border-amber-400/25 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-100">
                                {msg.response.languageNotice}
                              </p>
                            ) : null}

                            {msg.response?.safetyNote ? (
                              <p className="mt-2 border-t border-white/10 pt-1.5 text-[10px] leading-snug text-[#9fbcd0]">
                                <strong className="text-[#cde4f2]">Note:</strong>{' '}
                                {msg.response.safetyNote}
                              </p>
                            ) : null}
                          </>
                        )}
                      </div>

                      {msg.response?.citations && msg.response.citations.length > 0 ? (
                        <div className="space-y-1">
                          <p className="px-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#7ea1b4]">
                            Sources ({msg.response.citations.length})
                          </p>
                          {msg.response.citations.slice(0, 3).map((cit) =>
                            renderCitationRow(msg.id, cit)
                          )}
                        </div>
                      ) : null}

                      {msg.response?.suggestedQuestions &&
                      msg.response.suggestedQuestions.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {msg.response.suggestedQuestions.slice(0, 2).map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => void submitQuestion(q)}
                              disabled={submitting}
                              className="cursor-pointer rounded-full border border-cyan-300/20 bg-white/5 px-2.5 py-1 text-left text-[10.5px] text-[#c7dfee] transition hover:border-cyan-300/45 hover:bg-cyan-400/10 hover:text-white disabled:opacity-50"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Reference Capsule Input Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="lg-chat-composer relative z-10 shrink-0 border-t border-cyan-300/16 bg-[#03111f]/88 px-4 pt-2.5 pb-1.5 sm:px-5"
          >
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleMic}
                disabled={!micSupported || submitting}
                aria-label={
                  listening
                    ? 'Stop voice input'
                    : micPermission === 'denied'
                      ? 'Microphone permission denied'
                      : 'Speak your question'
                }
                aria-pressed={listening}
                title={
                  !micSupported
                    ? 'Microphone input unavailable in this browser'
                    : listening
                      ? 'Stop listening'
                      : 'Dictate question (editable before send)'
                }
                className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                  listening
                    ? 'animate-pulse border-rose-400 bg-rose-500/25 text-rose-100'
                    : 'lg-chat-icon-btn text-[#dff2fc]'
                }`}
              >
                {listening ? <MicOff className="h-[18px] w-[18px]" /> : <Mic className="h-[18px] w-[18px]" />}
              </button>

              <div className="flex min-w-0 flex-1 items-center rounded-full border border-cyan-300/28 bg-[#071f33]/88 px-4 py-1.5 transition focus-within:border-cyan-300/65 focus-within:shadow-[0_0_18px_-6px_rgba(56,189,248,0.55)]">
                <label htmlFor={`${headingId}-input`} className="sr-only">
                  Ask {assistant.name} a question
                </label>
                <textarea
                  ref={textareaRef}
                  id={`${headingId}-input`}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={`Ask ${assistant.name}... (Enter to send)`}
                  maxLength={600}
                  disabled={submitting}
                  className="max-h-20 min-h-[26px] min-w-0 flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-snug text-white placeholder-[#85a5b9] outline-none disabled:opacity-60"
                />
                {input.length > 0 && !submitting ? (
                  <button
                    type="button"
                    onClick={() => setInput('')}
                    aria-label="Clear draft"
                    className="ml-1.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8cb0c4] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              {submitting ? (
                <button
                  type="button"
                  onClick={handleStopStream}
                  aria-label="Stop response stream"
                  title="Stop generating"
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-400/55 bg-rose-500/25 text-rose-100 transition hover:bg-rose-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={input.trim().length < 2}
                  aria-label={`Send question to ${assistant.name}`}
                  className="lg-chat-send-btn inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#031524] transition disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200"
                >
                  <Send className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </button>
              )}
            </div>
            <p className="mt-1 text-center text-[9.5px] leading-tight text-[#7ea1b6]">
              Not an emergency service · Call 112 or 108 for urgent help
            </p>
          </form>

          {/* Reference Bottom Status Bar */}
          <footer className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-t border-cyan-300/12 bg-[#030f1c]/95 px-4 py-2 text-[10.5px] text-[#9ebdce] sm:px-5">
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  providerAvailable
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                    : 'bg-rose-400'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">
                {providerAvailable ? 'Connected' : 'Reconnecting'} · Powered by LifelineGrid AI
              </span>
            </span>
            <span className="h-3.5 w-px shrink-0 bg-cyan-300/20" aria-hidden="true" />
            <span
              className="flex shrink-0 items-center gap-1 text-[#b2d3e6]"
              title="Not an emergency service · Call 112 or 108 for urgent help"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#5ce1ff]" aria-hidden="true" />
              <span>{providerBadge}</span>
            </span>
          </footer>
        </section>
      ) : null}

      {/* Freely Draggable Floating Launcher Pill (persisted independently per dashboard role) */}
      <button
        ref={launcherRef}
        type="button"
        {...launcherDragProps}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        title="Click to open · Drag or press Alt+M to move (Alt+R to reset)"
        data-assistant-trigger={assistant.assistantId}
        data-reposition-mode={repositionMode ? 'true' : 'false'}
        data-dragging={isDragging ? 'true' : 'false'}
        style={
          launcherPos
            ? { transform: `translate3d(${launcherPos.x}px, ${launcherPos.y}px, 0)` }
            : { transform: 'translate3d(-9999px, -9999px, 0)' }
        }
        className={`lg-chat-launcher group fixed top-0 left-0 inline-flex h-[58px] touch-none items-center gap-2.5 rounded-full py-1.5 pr-4 pl-2 text-left text-[#eaf7fc] backdrop-blur-xl select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 motion-reduce:transition-none ${
          isDragging
            ? 'z-[90] cursor-grabbing shadow-[0_20px_44px_-12px_rgba(0,0,0,0.85)]'
            : repositionMode
              ? 'z-[90] cursor-move ring-2 ring-cyan-300 ring-offset-2 ring-offset-[#051828]'
              : 'z-40 cursor-grab transition-[box-shadow] duration-150 hover:shadow-[0_14px_32px_-12px_rgba(0,0,0,0.72)]'
        }`}
      >
        <span className="relative shrink-0">
          <AssistantAvatar
            src={avatarSrc}
            initials={visual.fallbackInitials}
            alt={visual.altText}
            accentHex={visual.borderGlowHex}
            sizeClass="h-[42px] w-[42px]"
            textSizeClass="text-xs"
            ring
            decorative
          />
          <span
            className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-[#051828] ${
              providerAvailable ? 'bg-emerald-400' : 'bg-rose-400'
            }`}
            aria-hidden="true"
          />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="flex items-center gap-1 text-sm font-bold tracking-wide text-white">
            {assistant.name}
            <BadgeCheck className="h-3.5 w-3.5 fill-[#38bdf8] text-[#051a2e]" aria-hidden="true" />
          </span>
          <span className="text-[11px] font-medium text-[#b2cedd]">
            {repositionMode ? 'Arrows to move · Enter' : voiceMode ? 'Voice Mode On' : cleanRoleLabel}
          </span>
        </span>
        {open ? (
          <X className="ml-0.5 h-4 w-4 opacity-90" style={{ color: visual.borderGlowHex }} aria-hidden="true" />
        ) : null}
        <span className="sr-only">
          {repositionMode
            ? ' — Reposition mode active. Use arrow keys to move, Enter to save, Escape to cancel.'
            : open
              ? ' — Close assistant. Drag or press Alt+M to reposition.'
              : ' — Open assistant. Drag or press Alt+M to reposition.'}
        </span>
      </button>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(widgetContent, document.body)
    : widgetContent;
}
