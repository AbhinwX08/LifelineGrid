export type SupportedLanguage = 'en' | 'hi' | 'pa';

export interface LanguageOption {
  code: SupportedLanguage;
  nativeLabel: string;
  englishLabel: string;
  bcp47: string;
  reviewStatus: 'DEFAULT' | 'DRAFT_UNVERIFIED_CLINICAL';
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', bcp47: 'en-IN', reviewStatus: 'DEFAULT' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi', bcp47: 'hi-IN', reviewStatus: 'DRAFT_UNVERIFIED_CLINICAL' },
  { code: 'pa', nativeLabel: 'ਪੰਜਾਬੀ', englishLabel: 'Punjabi', bcp47: 'pa-IN', reviewStatus: 'DRAFT_UNVERIFIED_CLINICAL' },
];

export const LANGUAGE_STORAGE_KEY = 'lg:preferred-language:v1';

/**
 * Structured translation catalog for core patient & emergency coordination labels.
 * Non-English entries are clearly marked DRAFT_UNVERIFIED_CLINICAL — never claim
 * professional clinical validation without formal human review.
 * Machine-readable IDs, tokens, phone numbers, and backend enums are NEVER translated.
 */
export const TRANSLATION_CATALOG: Record<SupportedLanguage, Record<string, string>> = {
  en: {
    'emergency.call112': 'Call 112 immediately for life-threatening emergencies.',
    'intake.title': 'Rapid Emergency Coordination Intake (Synthetic Demo)',
    'intake.notesLabel': 'Operational Notes (optional)',
    'intake.submit': 'Submit Emergency Request',
    'status.CREATED': 'Request received',
    'status.ASSESSING': 'Coordination in progress',
    'status.RECOMMENDATION_READY': 'Ambulance search in progress',
    'status.RESOURCE_ASSIGNED': 'Ambulance assigned',
    'status.EN_ROUTE_TO_PATIENT': 'Ambulance en route',
    'status.ARRIVED_AT_HOSPITAL': 'Ambulance arrived at hospital',
    'status.HANDOVER_IN_PROGRESS': 'Patient handover in progress',
    'status.MISSION_COMPLETED': 'Mission completed',
    'status.UNAVAILABLE': 'Information currently unavailable',
    'status.STALE_LOCATION': 'Ambulance location was last updated earlier. A current location is not available.',
    'connectivity.offline': 'Offline — draft saved locally only. NOT yet submitted to LifelineGrid.',
    'voice.start': 'Speak draft',
    'voice.stop': 'Stop recording',
    'voice.cancel': 'Cancel',
    'voice.confirm': 'Use confirmed text',
    'voice.draftNotice': 'Transcript is a draft — please review and edit before confirming.',
    'voice.unsupported': 'Browser speech recognition is unavailable. Please type manually.',
    'voice.permissionDenied': 'Microphone permission denied. Please continue typing manually.',
    'voice.privacyNote': 'Raw audio is never stored or uploaded by LifelineGrid.',
    'tts.play': 'Read status aloud',
    'tts.stop': 'Stop reading',
    'tts.unsupported': 'Speech playback is not available in this browser.',
    'translation.unverified': 'Display translation is unverified draft text; original records remain authoritative.',
  },
  hi: {
    'emergency.call112': 'गंभीर आपात स्थिति में तुरंत 112 पर कॉल करें।',
    'intake.title': 'त्वरित आपातकालीन समन्वय प्रपत्र (डेमो)',
    'intake.notesLabel': 'अतिरिक्त जानकारी (वैकल्पिक)',
    'intake.submit': 'आपातकालीन अनुरोध भेजें',
    'status.CREATED': 'अनुरोध प्राप्त हुआ',
    'status.ASSESSING': 'समन्वय प्रगति पर है',
    'status.RECOMMENDATION_READY': 'एम्बुलेंस खोज प्रगति पर है',
    'status.RESOURCE_ASSIGNED': 'एम्बुलेंस नियुक्त की गई',
    'status.EN_ROUTE_TO_PATIENT': 'एम्बुलेंस रास्ते में है',
    'status.ARRIVED_AT_HOSPITAL': 'एम्बुलेंस अस्पताल पहुँची',
    'status.HANDOVER_IN_PROGRESS': 'हैंडओवर प्रगति पर है',
    'status.MISSION_COMPLETED': 'मिशन पूर्ण हुआ',
    'status.UNAVAILABLE': 'जानकारी अभी उपलब्ध नहीं है',
    'status.STALE_LOCATION': 'एम्बुलेंस का स्थान पहले अपडेट किया गया था। वर्तमान स्थान उपलब्ध नहीं है।',
    'connectivity.offline': 'ऑफ़लाइन — ड्राफ़्ट केवल डिवाइस पर सहेजा गया है, भेजा नहीं गया।',
    'voice.start': 'बोलकर लिखें',
    'voice.stop': 'रिकॉर्डिंग रोकें',
    'voice.cancel': 'रद्द करें',
    'voice.confirm': 'सत्यापित पाठ उपयोग करें',
    'voice.draftNotice': 'यह एक ड्राफ़्ट ट्रांसक्रिप्ट है — कृपया पुष्टि करने से पहले जांचें और सुधारें।',
    'voice.unsupported': 'इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है। कृपया टाइप करें।',
    'voice.permissionDenied': 'माइक्रोफ़ोन अनुमति अस्वीकृत। कृपया टाइप करना जारी रखें।',
    'voice.privacyNote': 'LifelineGrid ऑडियो रिकॉर्डिंग को सहेजता या अपलोड नहीं करता।',
    'tts.play': 'स्थिति सुनें',
    'tts.stop': 'पढ़ना रोकें',
    'tts.unsupported': 'इस ब्राउज़र में वॉइस प्लेबैक उपलब्ध नहीं है।',
    'translation.unverified': 'प्रदर्शित अनुवाद असत्यापित ड्राफ़्ट है; मूल रिकॉर्ड ही मान्य है।',
  },
  pa: {
    'emergency.call112': 'ਗੰਭੀਰ ਐਮਰਜੈਂਸੀ ਵਿੱਚ ਤੁਰੰਤ 112 ਤੇ ਕਾਲ ਕਰੋ।',
    'intake.title': 'ਤੁਰੰਤ ਐਮਰਜੈਂਸੀ ਤਾਲਮੇਲ ਫ਼ਾਰਮ (ਡੈਮੋ)',
    'intake.notesLabel': 'ਵਾਧੂ ਜਾਣਕਾਰੀ (ਚੋਣਵੀਂ)',
    'intake.submit': 'ਐਮਰਜੈਂਸੀ ਬੇਨਤੀ ਭੇਜੋ',
    'status.CREATED': 'ਬੇਨਤੀ ਪ੍ਰਾਪਤ ਹੋਈ',
    'status.ASSESSING': 'ਤਾਲਮੇਲ ਜਾਰੀ ਹੈ',
    'status.RECOMMENDATION_READY': 'ਐਂਬੂਲੈਂਸ ਖੋਜ ਜਾਰੀ ਹੈ',
    'status.RESOURCE_ASSIGNED': 'ਐਂਬੂਲੈਂਸ ਨਿਯੁਕਤ ਕੀਤੀ ਗਈ',
    'status.EN_ROUTE_TO_PATIENT': 'ਐਂਬੂਲੈਂਸ ਰਸਤੇ ਵਿੱਚ ਹੈ',
    'status.ARRIVED_AT_HOSPITAL': 'ਐਂਬੂਲੈਂਸ ਹਸਪਤਾਲ ਪਹੁੰਚੀ',
    'status.HANDOVER_IN_PROGRESS': 'ਹੈਂਡਓਵਰ ਜਾਰੀ ਹੈ',
    'status.MISSION_COMPLETED': 'ਮਿਸ਼ਨ ਪੂਰਾ ਹੋਇਆ',
    'status.UNAVAILABLE': 'ਜਾਣਕਾਰੀ ਫ਼ਿਲਹਾਲ ਉਪਲਬਧ ਨਹੀਂ ਹੈ',
    'status.STALE_LOCATION': 'ਐਂਬੂਲੈਂਸ ਦੀ ਲੋਕੇਸ਼ਨ ਪਹਿਲਾਂ ਅਪਡੇਟ ਹੋਈ ਸੀ। ਤਾਜ਼ਾ ਲੋਕੇਸ਼ਨ ਉਪਲਬਧ ਨਹੀਂ ਹੈ।',
    'connectivity.offline': 'ਔਫ਼ਲਾਈਨ — ਡਰਾਫ਼ਟ ਸਿਰਫ਼ ਡਿਵਾਈਸ ਤੇ ਸੰਭਾਲਿਆ ਗਿਆ ਹੈ, ਭੇਜਿਆ ਨਹੀਂ ਗਿਆ।',
    'voice.start': 'ਬੋਲ ਕੇ ਲਿਖੋ',
    'voice.stop': 'ਰਿਕਾਰਡਿੰਗ ਰੋਕੋ',
    'voice.cancel': 'ਰੱਦ ਕਰੋ',
    'voice.confirm': 'ਪੁਸ਼ਟ ਕੀਤਾ ਟੈਕਸਟ ਵਰਤੋ',
    'voice.draftNotice': 'ਇਹ ਇੱਕ ਡਰਾਫ਼ਟ ਟ੍ਰਾਂਸਕ੍ਰਿਪਟ ਹੈ — ਕਿਰਪਾ ਕਰਕੇ ਪੁਸ਼ਟੀ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਜਾਂਚ ਕਰੋ।',
    'voice.unsupported': 'ਇਸ ਬ੍ਰਾਊਜ਼ਰ ਵਿੱਚ ਵੌਇਸ ਇਨਪੁੱਟ ਉਪਲਬਧ ਨਹੀਂ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਟਾਈਪ ਕਰੋ।',
    'voice.permissionDenied': 'ਮਾਈਕ੍ਰੋਫ਼ੋਨ ਦੀ ਇਜਾਜ਼ਤ ਨਹੀਂ ਮਿਲੀ। ਕਿਰਪਾ ਕਰਕੇ ਟਾਈਪ ਕਰੋ।',
    'voice.privacyNote': 'LifelineGrid ਆਡੀਓ ਰਿਕਾਰਡਿੰਗ ਸੰਭਾਲਦਾ ਜਾਂ ਅਪਲੋਡ ਨਹੀਂ ਕਰਦਾ।',
    'tts.play': 'ਸਥਿਤੀ ਸੁਣੋ',
    'tts.stop': 'ਪੜ੍ਹਨਾ ਰੋਕੋ',
    'tts.unsupported': 'ਇਸ ਬ੍ਰਾਊਜ਼ਰ ਵਿੱਚ ਵੌਇਸ ਪਲੇਅਬੈਕ ਉਪਲਬਧ ਨਹੀਂ ਹੈ।',
    'translation.unverified': 'ਦਿਖਾਇਆ ਗਿਆ ਅਨੁਵਾਦ ਅਣ-ਪੜਤਾਲਿਆ ਡਰਾਫ਼ਟ ਹੈ; ਮੂਲ ਰਿਕਾਰਡ ਹੀ ਅਧਿਕਾਰਤ ਹੈ।',
  },
};

export function normalizeLanguage(raw: string | null | undefined): SupportedLanguage {
  if (!raw) return 'en';
  const base = raw.toLowerCase().trim().split('-')[0];
  if (base === 'hi' || base === 'pa' || base === 'en') return base;
  return 'en';
}

export function translate(lang: string | null | undefined, key: string): string {
  const safeLang = normalizeLanguage(lang);
  return TRANSLATION_CATALOG[safeLang][key] ?? TRANSLATION_CATALOG.en[key] ?? key;
}

export function getBcp47ForLanguage(lang: SupportedLanguage): string {
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.bcp47 ?? 'en-IN';
}

export function loadPreferredLanguage(): SupportedLanguage {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

export function savePreferredLanguage(lang: SupportedLanguage): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors safely on restricted/private browsers
  }
}
