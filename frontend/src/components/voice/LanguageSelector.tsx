import { Globe } from 'lucide-react';
import {
  SUPPORTED_LANGUAGES,
  normalizeLanguage,
  savePreferredLanguage,
  type SupportedLanguage,
} from '../../i18n/messages';

interface LanguageSelectorProps {
  value: SupportedLanguage;
  onChange: (lang: SupportedLanguage) => void;
  className?: string;
}

export function LanguageSelector({ value, onChange, className = '' }: LanguageSelectorProps) {
  const handleChange = (next: string) => {
    const lang = normalizeLanguage(next);
    savePreferredLanguage(lang);
    onChange(lang);
  };

  return (
    <label className={`inline-flex items-center gap-1.5 text-xs ${className}`}>
      <Globe className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
      <span className="sr-only">Preferred language</span>
      <select
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        aria-label="Preferred language"
        className="cursor-pointer rounded-md border border-current/25 bg-transparent px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-current/40"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code} className="text-slate-900">
            {lang.nativeLabel} ({lang.englishLabel})
          </option>
        ))}
      </select>
    </label>
  );
}
