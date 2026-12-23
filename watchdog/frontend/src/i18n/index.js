import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json' with { type: 'json' };
import he from './locales/he.json' with { type: 'json' };

import {
  SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY,
  normalizeLanguage, getStoredLanguage, rememberLanguage,
} from './languagePreference.js';

export { SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, normalizeLanguage };

function applyLanguage(language) {
  const normalized = rememberLanguage(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = normalized;
    document.documentElement.dir = normalized === 'he' ? 'rtl' : 'ltr';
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
