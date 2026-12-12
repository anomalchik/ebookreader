import type { ru } from './locales/ru';

export type Locale = 'en' | 'ru' | 'de' | 'fr' | 'hi' | 'sr' | 'es';
export type LocalePreference = 'auto' | Locale;
export type MessageKey = keyof typeof ru;
export type MessageParams = Record<string, string | number>;
