import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json' with { type: 'json' };
import he from './locales/he.json' with { type: 'json' };

export const SUPPORTED_LANGUAGES = ['en', 'he'];
export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'watchdog.language';

export function normalizeLanguage(language) {
  return SUPPORTED_LANGUAGES.includes(language)
    ? language
    : DEFAULT_LANGUAGE;
}

function getStoredLanguage() {
  try {
    return normalizeLanguage(
      localStorage.getItem(LANGUAGE_STORAGE_KEY)
    );
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

function applyLanguage(language) {
  const normalized = normalizeLanguage(language);

  if (typeof document !== 'undefined') {
    document.documentElement.lang = normalized;
    document.documentElement.dir =
      normalized === 'he' ? 'rtl' : 'ltr';
  }

  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
  } catch {
    // Storage may be unavailable.
  }
}

const initialLanguage = getStoredLanguage();

i18n.on('languageChanged', applyLanguage);

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    he: { translation: he },
  },
  lng: initialLanguage,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: SUPPORTED_LANGUAGES,
  interpolation: {
    escapeValue: false,
  },
});

applyLanguage(initialLanguage);

export default i18n;