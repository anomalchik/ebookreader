import { getLocale } from '$lib/i18n/index.svelte';
import type { Locale } from '$lib/i18n/types';

export function formatBytes(bytes: number, locale: Locale = getLocale()): string {
  const units =
    locale === 'ru' || locale === 'sr'
      ? (['Б', 'КБ', 'МБ', 'ГБ'] as const)
      : locale === 'fr'
        ? (['o', 'Ko', 'Mo', 'Go'] as const)
        : (['B', 'KB', 'MB', 'GB'] as const);

  if (!Number.isFinite(bytes) || bytes < 0) return `0 ${units[0]}`;
  if (bytes < 1024) return `${Math.round(bytes)} ${units[0]}`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} ${units[1]}`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} ${units[2]}`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} ${units[3]}`;
}
