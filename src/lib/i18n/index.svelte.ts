import { en } from './locales/en';
import type { Locale, LocalePreference, MessageKey, MessageParams } from './types';

export const LOCALE_STORAGE_KEY = 'ebookreader:locale';

export const SUPPORTED_LOCALES: readonly Locale[] = [
  'en',
  'ru',
  'de',
  'fr',
  'hi',
  'sr',
  'es',
] as const;

export const LOCALE_OPTIONS: ReadonlyArray<{ code: Locale; nativeName: string }> = [
  { code: 'en', nativeName: 'English' },
  { code: 'ru', nativeName: 'Русский' },
  { code: 'de', nativeName: 'Deutsch' },
  { code: 'fr', nativeName: 'Français' },
  { code: 'hi', nativeName: 'हिन्दी' },
  { code: 'sr', nativeName: 'Српски' },
  { code: 'es', nativeName: 'Español' },
];

type Dictionary = Record<MessageKey, string>;

const dictCache: Partial<Record<Locale, Dictionary>> = {
  en,
};

async function loadDictionary(locale: Locale): Promise<Dictionary> {
  const cached = dictCache[locale];
  if (cached) return cached;

  let loaded: Dictionary;
  switch (locale) {
    case 'ru':
      loaded = (await import('./locales/ru')).ru;
      break;
    case 'de':
      loaded = (await import('./locales/de')).de;
      break;
    case 'fr':
      loaded = (await import('./locales/fr')).fr;
      break;
    case 'hi':
      loaded = (await import('./locales/hi')).hi;
      break;
    case 'sr':
      loaded = (await import('./locales/sr')).sr;
      break;
    case 'es':
      loaded = (await import('./locales/es')).es;
      break;
    case 'en':
    default:
      loaded = en;
      break;
  }

  dictCache[locale] = loaded;
  return loaded;
}

export function resolveLocaleFromLanguages(languages: readonly string[] | undefined): Locale {
  if (!languages || languages.length === 0) return 'en';

  for (const raw of languages) {
    if (!raw) continue;
    const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
    if (SUPPORTED_LOCALES.includes(primary as Locale)) {
      return primary as Locale;
    }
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

function loadSavedPreference(): LocalePreference {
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
  return 'auto';
}

function resolveEffectiveLocale(pref: LocalePreference): Locale {
  return pref === 'auto' ? detectSystemLocale() : pref;
}

function applyLocaleToDocument(locale: Locale, dict: Dictionary): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.title = dict['app.title'];
}

const initialPreference = loadSavedPreference();
const initialLocale = resolveEffectiveLocale(initialPreference);

let currentPreference = $state<LocalePreference>(initialPreference);
let currentLocale = $state<Locale>(initialLocale);
let activeDict = $state<Dictionary>(dictCache[initialLocale] ?? en);

applyLocaleToDocument(initialLocale, dictCache[initialLocale] ?? en);

export async function initLocale(): Promise<void> {
  const dict = await loadDictionary(currentLocale);
  activeDict = dict;
  applyLocaleToDocument(currentLocale, dict);
}

export function formatMessage(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    return key in params ? String(params[key]) : match;
  });
}

export function t(key: MessageKey, params?: MessageParams): string {
  const template = activeDict[key] ?? en[key] ?? key;
  return formatMessage(template, params);
}

export function getLocale(): Locale {
  return currentLocale;
}

export function getLocalePreference(): LocalePreference {
  return currentPreference;
}

export async function setLocale(locale: Locale, persist = true): Promise<void> {
  const dict = await loadDictionary(locale);
  currentPreference = persist ? locale : currentPreference;
  currentLocale = locale;
  activeDict = dict;
  applyLocaleToDocument(locale, dict);
  if (persist && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors
    }
  }
}

export async function setLocalePreference(pref: LocalePreference): Promise<void> {
  currentPreference = pref;
  if (typeof localStorage !== 'undefined') {
    try {
      if (pref === 'auto') {
        localStorage.removeItem(LOCALE_STORAGE_KEY);
      } else {
        localStorage.setItem(LOCALE_STORAGE_KEY, pref);
      }
    } catch {
      // Ignore storage errors
    }
  }
  const effective = resolveEffectiveLocale(pref);
  const dict = await loadDictionary(effective);
  currentLocale = effective;
  activeDict = dict;
  applyLocaleToDocument(effective, dict);
}
