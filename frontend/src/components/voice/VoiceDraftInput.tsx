import { Check, Mic, MicOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getBcp47ForLanguage, translate, type SupportedLanguage } from '../../i18n/messages';
import {
  confirmTranscript,
  createDraftTranscript,
  getBrowserSpeechRecognitionCtor,
  type TranscriptRecord,
} from '../../utils/voice-accessibility';

interface VoiceDraftInputProps {
  language: SupportedLanguage;
  onConfirmText: (confirmedText: string, record: TranscriptRecord) => void;
}

export function VoiceDraftInput({ language, onConfirmText }: VoiceDraftInputProps) {
  const [listening, setListening] = useState(false);
  const [draft, setDraft] = useState<TranscriptRecord | null>(null);
  const [editedText, setEditedText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<InstanceType<NonNullable<ReturnType<typeof getBrowserSpeechRecognitionCtor>>> | null>(null);

  const ctor = getBrowserSpeechRecognitionCtor();

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors safely
      }
    };
  }, []);

  if (!ctor) {
    return (
      <p className="text-[11px] text-[var(--color-ink-muted)]">
        {translate(language, 'voice.unsupported')}
      </p>
    );
  }

  const start = () => {
    setError(null);
    setDraft(null);
    try {
      const rec = new ctor();
      rec.lang = getBcp47ForLanguage(language);
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onresult = (ev) => {
        const first = ev.results?.[0]?.[0];
        const text = typeof first?.transcript === 'string' ? first.transcript : '';
        const conf = typeof first?.confidence === 'number' ? first.confidence : null;
        const record = createDraftTranscript({
          rawTranscript: text,
          language,
          providerConfidence: conf,
        });
        setDraft(record);
        setEditedText(record.editedTranscript);
        if (!record.originalTranscript) {
          setError('No speech detected. Please retry or type manually.');
        }
      };

      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setError(translate(language, 'voice.permissionDenied'));
        } else {
          setError('Speech recognition interrupted. Manual typing remains available.');
        }
      };

      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setError('Unable to start browser speech recognition. Please type manually.');
    }
  };

  const stop = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  };

  const cancel = () => {
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    setListening(false);
    setDraft(null);
    setEditedText('');
    setError(null);
  };

  const handleConfirm = () => {
    if (!draft || !editedText.trim()) return;
    const confirmed = confirmTranscript(draft, editedText);
    onConfirmText(confirmed.editedTranscript, confirmed);
    setDraft(null);
    setEditedText('');
  };

  return (
    <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!listening ? (
            <button
              type="button"
              onClick={start}
              aria-label={translate(language, 'voice.start')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-navy)]/30 bg-white px-2.5 py-1 text-[11px] font-bold text-[var(--color-navy)] hover:bg-[var(--color-navy)] hover:text-white"
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{translate(language, 'voice.start')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stop}
              aria-label={translate(language, 'voice.stop')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-coral)] px-2.5 py-1 text-[11px] font-bold text-white"
            >
              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{translate(language, 'voice.stop')}</span>
            </button>
          )}
          {listening && (
            <span className="font-mono text-[10px] font-bold text-[var(--color-coral-ink)]">
              Listening ({getBcp47ForLanguage(language)})…
            </span>
          )}
        </div>
        <span className="text-[10px] text-[var(--color-ink-muted)]">
          {translate(language, 'voice.privacyNote')}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-[11px] font-medium text-[var(--color-coral-ink)]">
          {error}
        </p>
      )}

      {draft && (
        <div className="space-y-2 border-t border-[var(--color-border)] pt-2">
          <p className="text-[10px] font-semibold text-amber-800">
            {translate(language, 'voice.draftNotice')}
          </p>
          <textarea
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
            rows={2}
            aria-label="Review and edit recognized speech draft"
            className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-2 text-xs text-[var(--color-ink)]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-md)] bg-[var(--color-teal)] px-2.5 py-1 text-[11px] font-bold text-white"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{translate(language, 'voice.confirm')}</span>
            </button>
            <button
              type="button"
              onClick={cancel}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{translate(language, 'voice.cancel')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
