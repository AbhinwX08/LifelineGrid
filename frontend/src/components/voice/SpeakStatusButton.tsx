import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { translate, type SupportedLanguage } from '../../i18n/messages';
import {
  isSpeechSynthesisSupported,
  speakSafeStatus,
  stopSpeech,
} from '../../utils/voice-accessibility';

interface SpeakStatusButtonProps {
  text: string;
  language: SupportedLanguage;
  className?: string;
}

export function SpeakStatusButton({ text, language, className = '' }: SpeakStatusButtonProps) {
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supported = isSpeechSynthesisSupported();

  // Always stop speech when navigating away / unmounting
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  if (!supported) {
    return (
      <span className="text-[11px] opacity-75">{translate(language, 'tts.unsupported')}</span>
    );
  }

  const toggle = () => {
    setError(null);
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }
    const res = speakSafeStatus(text, language, () => setSpeaking(false));
    if (res.started) {
      setSpeaking(true);
    } else {
      setError(res.reason ?? translate(language, 'tts.unsupported'));
    }
  };

  return (
    <span className={`inline-flex flex-col items-start gap-1 ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={speaking}
        aria-label={speaking ? translate(language, 'tts.stop') : translate(language, 'tts.play')}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-current/25 px-2.5 py-1 text-[11px] font-semibold hover:bg-current/10"
      >
        {speaking ? (
          <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{speaking ? translate(language, 'tts.stop') : translate(language, 'tts.play')}</span>
      </button>
      {error && <span className="text-[10px] text-amber-700">{error}</span>}
    </span>
  );
}
