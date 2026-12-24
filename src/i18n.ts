import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import tr from './locales/tr.json'

/** Yeni dil eklemek için: locales/ altına dosyasını koy, buraya bir satır ekle. */
export const LANGUAGES = {
  tr: { label: 'Türkçe', translation: tr },
  en: { label: 'English', translation: en },
}

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof tr }
  }
}

function syncDocument() {
  document.documentElement.lang = i18n.resolvedLanguage ?? 'en'
  document.title = i18n.t('title')
}
i18n.on('languageChanged', syncDocument)

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: LANGUAGES,
    supportedLngs: Object.keys(LANGUAGES),
    fallbackLng: 'en',
    // Metinler paketin içinde; ilk çizimden önce hazır olsun.
    initAsync: false,
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      convertDetectedLanguage: (lng) => lng.split('-')[0],
    },
  })

export default i18n
