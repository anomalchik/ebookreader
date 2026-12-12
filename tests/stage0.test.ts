import { describe, expect, it, beforeEach } from 'vitest';
import {
  formatMessage,
  getLocale,
  resolveLocaleFromLanguages,
  setLocale,
  t,
} from '$lib/i18n/index.svelte';
import {
  APP_THEMES,
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  applyThemeToDocument,
  getDefaultFontSize,
  loadSettings,
  settingsStore,
} from '$lib/storage/settingsStore.svelte';

describe('i18n (RU + EN + System Locale Detection)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('detects Russian for ru locales and defaults to English for unsupported locales', () => {
    expect(resolveLocaleFromLanguages(['ru-RU', 'en-US'])).toBe('ru');
    expect(resolveLocaleFromLanguages(['ru'])).toBe('ru');
    expect(resolveLocaleFromLanguages(['en-GB'])).toBe('en');
    expect(resolveLocaleFromLanguages(['de-DE', 'fr-FR'])).toBe('en');
    expect(resolveLocaleFromLanguages(['ja-JP'])).toBe('en');
    expect(resolveLocaleFromLanguages([])).toBe('en');
    expect(resolveLocaleFromLanguages(['de-DE', 'ru-RU'])).toBe('ru');
  });

  it('returns localized strings for both Russian and English', () => {
    setLocale('ru', false);
    expect(getLocale()).toBe('ru');
    expect(t('app.name')).toBe('EbookReader');
    expect(t('theme.grass')).toBe('Трава');
    expect(t('theme.cherry')).toBe('Вишня');
    expect(t('theme.sky')).toBe('Легкий голубой');
    expect(t('reader.pageOf', { current: 5, total: 120 })).toBe('Страница 5 из 120');

    setLocale('en', false);
    expect(getLocale()).toBe('en');
    expect(t('app.name')).toBe('EbookReader');
    expect(t('theme.grass')).toBe('Grass');
    expect(t('theme.cherry')).toBe('Cherry');
    expect(t('theme.sky')).toBe('Light blue');
    expect(t('reader.pageOf', { current: 5, total: 120 })).toBe('Page 5 of 120');
  });

  it('interpolates parameters cleanly', () => {
    expect(formatMessage('Глава {n}', { n: 3 })).toBe('Глава 3');
  });
});

describe('settingsStore (Unified 7-Theme System)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
  });

  it('contains all 7 unified app & page themes', () => {
    expect(APP_THEMES).toEqual(['light', 'dark', 'sepia', 'gray', 'grass', 'cherry', 'sky']);
  });

  it('uses 16px default font size on mobile and 18px on desktop', () => {
    expect(getDefaultFontSize(390, true)).toBe(16);
    expect(getDefaultFontSize(390, false)).toBe(16);
    expect(getDefaultFontSize(1280, true)).toBe(16);
    expect(getDefaultFontSize(1280, false)).toBe(18);
  });

  it('loads default settings when storage is empty or corrupted', () => {
    expect(loadSettings()).toMatchObject({
      theme: DEFAULT_SETTINGS.theme,
      readingMode: DEFAULT_SETTINGS.readingMode,
      hyphenation: true,
    });

    localStorage.setItem(SETTINGS_STORAGE_KEY, '{invalid-json');
    expect(loadSettings().fontSize).toBe(DEFAULT_SETTINGS.fontSize);
  });

  it('migrates legacy uiTheme/pageTheme settings cleanly and validates unknown values', () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ uiTheme: 'dark', pageTheme: 'sepia', fontSize: 22 }),
    );
    expect(loadSettings()).toMatchObject({ theme: 'sepia', fontSize: 22 });

    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ uiTheme: 'dark', pageTheme: 'follow-ui' }),
    );
    expect(loadSettings().theme).toBe('dark');

    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ theme: 'nonexistent-theme' }),
    );
    expect(loadSettings().theme).toBe('light');
  });

  it('updates data-theme attribute on document and persists changes', () => {
    settingsStore.update('theme', 'dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    settingsStore.update('theme', 'grass');
    expect(document.documentElement.dataset.theme).toBe('grass');
    const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
    expect(saved.theme).toBe('grass');

    applyThemeToDocument('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
