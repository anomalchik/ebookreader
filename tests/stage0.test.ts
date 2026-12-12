import { describe, expect, it, beforeEach } from 'vitest';
import {
  formatMessage,
  getLocale,
  resolveLocaleFromLanguages,
  setLocale,
  t,
} from '$lib/i18n/index.svelte';
import {
  DEFAULT_SETTINGS,
  PAGE_THEMES,
  SETTINGS_STORAGE_KEY,
  applyUiThemeToDocument,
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
    expect(t('pageTheme.grass')).toBe('Трава');
    expect(t('pageTheme.cherry')).toBe('Вишня');
    expect(t('pageTheme.sky')).toBe('Легкий голубой');
    expect(t('reader.pageOf', { current: 5, total: 120 })).toBe('Страница 5 из 120');

    setLocale('en', false);
    expect(getLocale()).toBe('en');
    expect(t('app.name')).toBe('EbookReader');
    expect(t('pageTheme.grass')).toBe('Grass');
    expect(t('pageTheme.cherry')).toBe('Cherry');
    expect(t('pageTheme.sky')).toBe('Light blue');
    expect(t('reader.pageOf', { current: 5, total: 120 })).toBe('Page 5 of 120');
  });

  it('interpolates parameters cleanly', () => {
    expect(formatMessage('Глава {n}', { n: 3 })).toBe('Глава 3');
  });
});

describe('settingsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.uiTheme = 'light';
  });

  it('contains all 6 required page themes', () => {
    expect(PAGE_THEMES).toEqual(['follow-ui', 'sepia', 'gray', 'grass', 'cherry', 'sky']);
  });

  it('uses 16px default font size on mobile and 18px on desktop', () => {
    expect(getDefaultFontSize(390, true)).toBe(16);
    expect(getDefaultFontSize(390, false)).toBe(16);
    expect(getDefaultFontSize(1280, true)).toBe(16);
    expect(getDefaultFontSize(1280, false)).toBe(18);
  });

  it('loads default settings when storage is empty or corrupted', () => {
    expect(loadSettings()).toMatchObject({
      pageTheme: DEFAULT_SETTINGS.pageTheme,
      readingMode: DEFAULT_SETTINGS.readingMode,
      hyphenation: true,
    });

    localStorage.setItem(SETTINGS_STORAGE_KEY, '{invalid-json');
    expect(loadSettings().fontSize).toBe(DEFAULT_SETTINGS.fontSize);
  });

  it('validates stored theme values against allowed enums', () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ uiTheme: 'dark', pageTheme: 'unknown-theme', fontSize: 22 }),
    );
    const loaded = loadSettings();
    expect(loaded.uiTheme).toBe('dark');
    expect(loaded.pageTheme).toBe('follow-ui');
    expect(loaded.fontSize).toBe(22);
  });

  it('updates theme attribute on document and persists changes', () => {
    settingsStore.update('uiTheme', 'dark');
    expect(document.documentElement.dataset.uiTheme).toBe('dark');

    settingsStore.update('pageTheme', 'sepia');
    const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
    expect(saved.uiTheme).toBe('dark');
    expect(saved.pageTheme).toBe('sepia');

    applyUiThemeToDocument('light');
    expect(document.documentElement.dataset.uiTheme).toBe('light');
  });
});
