export type UiTheme = 'light' | 'dark';
export type PageTheme = 'follow-ui' | 'sepia' | 'gray' | 'grass' | 'cherry' | 'sky';
export type ReadingMode = 'paginated' | 'scroll';
export type FontFamily = 'serif' | 'sans' | 'mono';
export type TextAlign = 'justify' | 'left';

export interface ReaderSettings {
  uiTheme: UiTheme;
  pageTheme: PageTheme;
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

export const PAGE_THEMES: readonly PageTheme[] = [
  'follow-ui',
  'sepia',
  'gray',
  'grass',
  'cherry',
  'sky',
] as const;

export const DEFAULT_SETTINGS: ReaderSettings = {
  uiTheme: 'light',
  pageTheme: 'follow-ui',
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

function detectPreferredUiTheme(): UiTheme {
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

export function loadSettings(): ReaderSettings {
  const fallback: ReaderSettings = {
    ...DEFAULT_SETTINGS,
    fontSize: getDefaultFontSize(),
    uiTheme: detectPreferredUiTheme(),
  };

  if (typeof localStorage === 'undefined') {
    return fallback;
  }

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return {
      ...fallback,
      ...parsed,
      uiTheme: parsed.uiTheme === 'dark' || parsed.uiTheme === 'light' ? parsed.uiTheme : fallback.uiTheme,
      pageTheme:
        parsed.pageTheme && PAGE_THEMES.includes(parsed.pageTheme)
          ? parsed.pageTheme
          : fallback.pageTheme,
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

export function getPageThemeBarColor(
  pageTheme: PageTheme,
  uiTheme: UiTheme,
  toolbarVisible: boolean,
): { color: string; isDark: boolean } {
  if (pageTheme === 'follow-ui') {
    if (uiTheme === 'dark') {
      return { color: toolbarVisible ? '#1b1b1f' : '#121214', isDark: true };
    }
    return { color: '#ffffff', isDark: false };
  }

  switch (pageTheme) {
    case 'sepia':
      return { color: toolbarVisible ? '#ede2c8' : '#f4ecd8', isDark: false };
    case 'gray':
      return { color: toolbarVisible ? '#dcdfe5' : '#e5e7eb', isDark: false };
    case 'grass':
      return { color: toolbarVisible ? '#dcecd9' : '#e8f3e8', isDark: false };
    case 'cherry':
      return { color: toolbarVisible ? '#f3dfe5' : '#f9ebef', isDark: false };
    case 'sky':
      return { color: toolbarVisible ? '#dceaf6' : '#e8f2fa', isDark: false };
  }
}

export function setSystemBarsColor(color: string, isDark = false): void {
  if (typeof document === 'undefined') return;

  // Replace the <meta name="theme-color"> node so Android Edge / Chrome always
  // triggers a native status-bar & browser-chrome color update.
  const existingMetas = document.querySelectorAll('meta[name="theme-color"]');
  existingMetas.forEach((el) => el.remove());
  const nextMeta = document.createElement('meta');
  nextMeta.name = 'theme-color';
  nextMeta.content = color;
  document.head.appendChild(nextMeta);

  const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (appleMeta) {
    appleMeta.setAttribute('content', isDark ? 'black-translucent' : 'default');
  }

  // Sync root color-scheme and background so mobile navbar & safe-area bars match
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  document.documentElement.style.backgroundColor = color;
  if (document.body) {
    document.body.style.backgroundColor = color;
  }
}

export function applyUiThemeToDocument(theme: UiTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.uiTheme = theme;
  const barColor = theme === 'dark' ? '#1b1b1f' : '#ffffff';
  setSystemBarsColor(barColor, theme === 'dark');
}

class SettingsStore {
  state = $state<ReaderSettings>(loadSettings());

  constructor() {
    applyUiThemeToDocument(this.state.uiTheme);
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
    if (key === 'uiTheme') {
      applyUiThemeToDocument(value as UiTheme);
    }
    this.persist();
  }

  toggleUiTheme(): void {
    this.update('uiTheme', this.state.uiTheme === 'dark' ? 'light' : 'dark');
  }

  reset(): void {
    const next: ReaderSettings = {
      ...DEFAULT_SETTINGS,
      fontSize: getDefaultFontSize(),
      uiTheme: this.state.uiTheme,
    };
    Object.assign(this.state, next);
    this.persist();
  }
}

export const settingsStore = new SettingsStore();
