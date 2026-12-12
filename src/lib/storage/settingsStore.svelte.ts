export type AppTheme = 'light' | 'dark' | 'sepia' | 'gray' | 'grass' | 'cherry' | 'sky';
export type ReadingMode = 'paginated' | 'scroll';
export type FontFamily = 'serif' | 'sans' | 'mono';
export type TextAlign = 'justify' | 'left';

export interface ReaderSettings {
  theme: AppTheme;
  readingMode: ReadingMode;
  fontFamily: FontFamily;
  fontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  textIndent: number;
  marginX: number;
  marginY: number;
  hyphenation: boolean;
  textAlign: TextAlign;
  wakeLock: boolean;
}

export const SETTINGS_STORAGE_KEY = 'ebookreader:settings';

export const APP_THEMES: readonly AppTheme[] = [
  'light',
  'dark',
  'sepia',
  'gray',
  'grass',
  'cherry',
  'sky',
] as const;

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'light',
  readingMode: 'paginated',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.55,
  paragraphSpacing: 0.4,
  textIndent: 1.25,
  marginX: 24,
  marginY: 20,
  hyphenation: true,
  textAlign: 'justify',
  wakeLock: false,
};

function detectPreferredTheme(): AppTheme {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function getDefaultFontSize(viewportWidth?: number, isCoarsePointer?: boolean): number {
  const width =
    viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const coarse =
    isCoarsePointer ??
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches);
  return width < 768 || coarse ? 16 : 18;
}

function isAppTheme(value: unknown): value is AppTheme {
  return typeof value === 'string' && APP_THEMES.includes(value as AppTheme);
}

export function loadSettings(): ReaderSettings {
  const fallback: ReaderSettings = {
    ...DEFAULT_SETTINGS,
    fontSize: getDefaultFontSize(),
    theme: detectPreferredTheme(),
  };

  if (typeof localStorage === 'undefined') {
    return fallback;
  }

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ReaderSettings> & {
      uiTheme?: string;
      pageTheme?: string;
    };

    // Migrate legacy { uiTheme, pageTheme } format cleanly
    let resolvedTheme: AppTheme = fallback.theme;
    if (isAppTheme(parsed.theme)) {
      resolvedTheme = parsed.theme;
    } else if (isAppTheme(parsed.pageTheme)) {
      resolvedTheme = parsed.pageTheme;
    } else if (isAppTheme(parsed.uiTheme)) {
      resolvedTheme = parsed.uiTheme;
    }

    return {
      ...fallback,
      ...parsed,
      theme: resolvedTheme,
      readingMode:
        parsed.readingMode === 'paginated' || parsed.readingMode === 'scroll'
          ? parsed.readingMode
          : fallback.readingMode,
      fontFamily:
        parsed.fontFamily === 'serif' ||
        parsed.fontFamily === 'sans' ||
        parsed.fontFamily === 'mono'
          ? parsed.fontFamily
          : fallback.fontFamily,
      textAlign:
        parsed.textAlign === 'justify' || parsed.textAlign === 'left'
          ? parsed.textAlign
          : fallback.textAlign,
    };
  } catch {
    return fallback;
  }
}

export function getThemeBarColor(
  theme: AppTheme,
  surface: 'chrome' | 'page' = 'chrome',
): { color: string; isDark: boolean } {
  switch (theme) {
    case 'dark':
      return { color: surface === 'chrome' ? '#1b1b1f' : '#121214', isDark: true };
    case 'sepia':
      return { color: surface === 'chrome' ? '#ede2c8' : '#f4ecd8', isDark: false };
    case 'gray':
      return { color: surface === 'chrome' ? '#dcdfe5' : '#e5e7eb', isDark: false };
    case 'grass':
      return { color: surface === 'chrome' ? '#dcecd9' : '#e8f3e8', isDark: false };
    case 'cherry':
      return { color: surface === 'chrome' ? '#f3dfe5' : '#f9ebef', isDark: false };
    case 'sky':
      return { color: surface === 'chrome' ? '#dceaf6' : '#e8f2fa', isDark: false };
    case 'light':
    default:
      return { color: '#ffffff', isDark: false };
  }
}

export function setSystemBarsColor(color: string, isDark = false): void {
  if (typeof document === 'undefined') return;

  // Update existing <meta name="theme-color"> tags in-place (both light and dark
  // media variants) so Chrome/Edge/Safari reliably apply the active app theme
  // even when the OS is in dark mode.
  const existingMetas = document.querySelectorAll('meta[name="theme-color"]');
  if (existingMetas.length > 0) {
    existingMetas.forEach((el) => el.setAttribute('content', color));
  } else {
    const nextMeta = document.createElement('meta');
    nextMeta.name = 'theme-color';
    nextMeta.content = color;
    document.head.appendChild(nextMeta);
  }

  const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (appleMeta) {
    appleMeta.setAttribute('content', isDark ? 'black-translucent' : 'default');
  }

  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  document.documentElement.style.backgroundColor = color;
  if (document.body) {
    document.body.style.backgroundColor = color;
  }
}

export function applyThemeToDocument(
  theme: AppTheme,
  surface: 'chrome' | 'page' = 'chrome',
): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  const { color, isDark } = getThemeBarColor(theme, surface);
  setSystemBarsColor(color, isDark);
}

class SettingsStore {
  state = $state<ReaderSettings>(loadSettings());

  constructor() {
    applyThemeToDocument(this.state.theme, 'chrome');
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  update<K extends keyof ReaderSettings>(key: K, value: ReaderSettings[K]): void {
    this.state[key] = value;
    if (key === 'theme') {
      applyThemeToDocument(value as AppTheme, 'chrome');
    }
    this.persist();
  }

  reset(): void {
    const next: ReaderSettings = {
      ...DEFAULT_SETTINGS,
      fontSize: getDefaultFontSize(),
      theme: this.state.theme,
    };
    Object.assign(this.state, next);
    this.persist();
  }
}

export const settingsStore = new SettingsStore();
