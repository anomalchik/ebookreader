import type { ru } from './locales/ru';

export type Locale = 'en' | 'ru';
export type LocalePreference = 'auto' | Locale;
export type MessageKey = keyof typeof ru;
export type MessageParams = Record<string, string | number>;
