import { en } from './locales/en';
import { ru } from './locales/ru';
import type { Locale, MessageKey, MessageParams } from './types';

export const LOCALE_STORAGE_KEY = 'ebookreader:locale';

const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'ru'] as const;

const dictionaries: Record<Locale, Record<MessageKey, string>> = {
  en,
  ru,
};

export function resolveLocaleFromLanguages(languages: readonly string[] | undefined): Locale {
  if (!languages || languages.length === 0) return 'en';

  for (const raw of languages) {
    if (!raw) continue;
    const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
    if (primary === 'ru') return 'ru';
    if (primary === 'en') return 'en';
  }

  return 'en';
}

export function detectSystemLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const candidates: string[] = [];
  if (Array.isArray(navigator.languages)) {
    candidates.push(...navigator.languages);
  }
  if (navigator.language) {
    candidates.push(navigator.language);
  }
  return resolveLocaleFromLanguages(candidates);
}

function loadInitialLocale(): Locale {
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved && SUPPORTED_LOCALES.includes(saved as Locale)) {
        return saved as Locale;
      }
    } catch {
      // Ignore storage errors
    }
  }
  return detectSystemLocale();
}

function applyLocaleToDocument(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.title = dictionaries[locale]['app.title'];
}

const initialLocale = loadInitialLocale();
let currentLocale = $state<Locale>(initialLocale);
applyLocaleToDocument(initialLocale);

export function formatMessage(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    return key in params ? String(params[key]) : match;
  });
}

export function t(key: MessageKey, params?: MessageParams): string {
  const dict = dictionaries[currentLocale] ?? dictionaries.en;
  const template = dict[key] ?? dictionaries.en[key] ?? key;
  return formatMessage(template, params);
}

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(locale: Locale, persist = true): void {
  currentLocale = locale;
  applyLocaleToDocument(locale);
  if (persist && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors
    }
  }
}

export function toggleLocale(): void {
  setLocale(currentLocale === 'ru' ? 'en' : 'ru', true);
}
