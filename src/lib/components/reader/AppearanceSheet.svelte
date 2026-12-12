<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import type { MessageKey } from '$lib/i18n/types';
  import { WakeLockController } from '$lib/reader/wakeLock';
  import {
    PAGE_THEMES,
    settingsStore,
    type FontFamily,
    type PageTheme,
  } from '$lib/storage/settingsStore.svelte';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();

  const wakeLockSupported = WakeLockController.isSupported();

  const fontFamilies: ReadonlyArray<{ id: FontFamily; labelKey: MessageKey; sample: string }> = [
    { id: 'serif', labelKey: 'reader.fontSerif', sample: 'Aa' },
    { id: 'sans', labelKey: 'reader.fontSans', sample: 'Aa' },
    { id: 'mono', labelKey: 'reader.fontMono', sample: 'Aa' },
  ];

  function pageThemeLabel(theme: PageTheme): string {
    return t(`pageTheme.${theme}` as MessageKey);
  }

  function stepFontSize(delta: number) {
    const next = Math.min(36, Math.max(12, settingsStore.state.fontSize + delta));
    settingsStore.update('fontSize', next);
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-end justify-end md:items-stretch">
    <!-- Backdrop -->
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/45"
    ></button>

    <!-- Sheet / Drawer Panel -->
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('reader.appearance')}
      class="safe-bottom relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--page-chrome-border)] bg-[var(--page-chrome-bg)] text-[var(--page-text)] shadow-2xl md:max-h-dvh md:w-96 md:rounded-none md:border-t-0 md:border-l"
    >
      <!-- Header -->
      <div class="flex items-center justify-between border-b border-[var(--page-chrome-border)] px-5 py-4">
        <h2 class="text-base font-semibold">{t('reader.appearance')}</h2>
        <button
          type="button"
          onclick={onClose}
          aria-label={t('pwa.close')}
          class="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--page-muted)] transition hover:bg-[var(--page-chrome-surface)] hover:text-[var(--page-text)]"
        >
          <Icon name="x" class="h-5 w-5" />
        </button>
      </div>

      <!-- Scrollable Settings Body -->
      <div class="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <!-- UI Theme (Light / Dark) -->
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--page-muted)]">
            {t('theme.title')}
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onclick={() => settingsStore.update('uiTheme', 'light')}
              class="flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.uiTheme === 'light'
                ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
            >
              <Icon name="sun" class="h-4 w-4" />
              <span>{t('theme.uiLight')}</span>
            </button>
            <button
              type="button"
              onclick={() => settingsStore.update('uiTheme', 'dark')}
              class="flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.uiTheme === 'dark'
                ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
            >
              <Icon name="moon" class="h-4 w-4" />
              <span>{t('theme.uiDark')}</span>
            </button>
          </div>
        </div>

        <!-- 6 Page Themes -->
        <div class="space-y-2.5">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--page-muted)]">
            {t('pageTheme.title')}
          </div>
          <div class="grid grid-cols-3 gap-2">
            {#each PAGE_THEMES as theme}
              <button
                type="button"
                data-page-theme={theme}
                onclick={() => settingsStore.update('pageTheme', theme)}
                class="flex flex-col items-start gap-0.5 rounded-xl border-2 bg-[var(--page-bg)] px-3 py-2.5 text-left text-[var(--page-text)] transition {settingsStore
                  .state.pageTheme === theme
                  ? 'border-[var(--page-accent)] ring-2 ring-[var(--page-accent)]/25'
                  : 'border-[var(--page-chrome-border)] hover:border-[var(--page-accent)]'}"
              >
                <span class="font-serif text-sm font-semibold">Aa</span>
                <span class="text-[11px] leading-tight font-medium">{pageThemeLabel(theme)}</span>
              </button>
            {/each}
          </div>
        </div>

        <!-- Reading Mode -->
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--page-muted)]">
            {t('reader.readingMode')}
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onclick={() => settingsStore.update('readingMode', 'paginated')}
              class="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.readingMode === 'paginated'
                ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
            >
              <Icon name="book-open" class="h-4 w-4" />
              <span>{t('reader.modePaginated')}</span>
            </button>
            <button
              type="button"
              onclick={() => settingsStore.update('readingMode', 'scroll')}
              class="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.readingMode === 'scroll'
                ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
            >
              <Icon name="scroll-text" class="h-4 w-4" />
              <span>{t('reader.modeScroll')}</span>
            </button>
          </div>
        </div>

        <!-- Font Family -->
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--page-muted)]">
            {t('reader.fontFamily')}
          </div>
          <div class="grid grid-cols-3 gap-2">
            {#each fontFamilies as ff}
              <button
                type="button"
                onclick={() => settingsStore.update('fontFamily', ff.id)}
                class="flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 text-center transition {settingsStore
                  .state.fontFamily === ff.id
                  ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                  : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
              >
                <span
                  class="text-base font-semibold {ff.id === 'serif'
                    ? 'font-serif'
                    : ff.id === 'mono'
                      ? 'font-mono'
                      : 'font-sans'}"
                >
                  {ff.sample}
                </span>
                <span class="text-[11px]">{t(ff.labelKey)}</span>
              </button>
            {/each}
          </div>
        </div>

        <!-- Font Size -->
        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold uppercase tracking-wider text-[var(--page-muted)]">
              {t('reader.fontSize')}
            </span>
            <span class="font-mono font-medium">{settingsStore.state.fontSize}px</span>
          </div>
          <div class="flex items-center gap-2.5">
            <button
              type="button"
              onclick={() => stepFontSize(-1)}
              aria-label="A-"
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] transition hover:border-[var(--page-accent)]"
            >
              <Icon name="minus" class="h-4 w-4" />
            </button>
            <input
              type="range"
              min="12"
              max="36"
              step="1"
              value={settingsStore.state.fontSize}
              oninput={(e) => settingsStore.update('fontSize', Number(e.currentTarget.value))}
              class="h-2 flex-1 accent-[var(--page-accent)]"
            />
            <button
              type="button"
              onclick={() => stepFontSize(1)}
              aria-label="A+"
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] transition hover:border-[var(--page-accent)]"
            >
              <Icon name="plus" class="h-4 w-4" />
            </button>
          </div>
        </div>

        <!-- Line Height -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold uppercase tracking-wider text-[var(--page-muted)]">
              {t('reader.lineHeight')}
            </span>
            <span class="font-mono font-medium">{settingsStore.state.lineHeight.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min="1.1"
            max="2.2"
            step="0.05"
            value={settingsStore.state.lineHeight}
            oninput={(e) => settingsStore.update('lineHeight', Number(e.currentTarget.value))}
            class="h-2 w-full accent-[var(--page-accent)]"
          />
        </div>

        <!-- Paragraph Spacing -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold uppercase tracking-wider text-[var(--page-muted)]">
              {t('reader.paragraphSpacing')}
            </span>
            <span class="font-mono font-medium">
              {settingsStore.state.paragraphSpacing.toFixed(2)}em
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="1.5"
            step="0.1"
            value={settingsStore.state.paragraphSpacing}
            oninput={(e) => settingsStore.update('paragraphSpacing', Number(e.currentTarget.value))}
            class="h-2 w-full accent-[var(--page-accent)]"
          />
        </div>

        <!-- First-line Indent -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold uppercase tracking-wider text-[var(--page-muted)]">
              {t('reader.textIndent')}
            </span>
            <span class="font-mono font-medium">
              {settingsStore.state.textIndent.toFixed(2)}em
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="3"
            step="0.25"
            value={settingsStore.state.textIndent}
            oninput={(e) => settingsStore.update('textIndent', Number(e.currentTarget.value))}
            class="h-2 w-full accent-[var(--page-accent)]"
          />
        </div>

        <!-- Margins (Horizontal & Vertical) -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold uppercase tracking-wider text-[var(--page-muted)]">
                {t('reader.marginX')}
              </span>
              <span class="font-mono font-medium">{settingsStore.state.marginX}px</span>
            </div>
            <input
              type="range"
              min="8"
              max="80"
              step="4"
              value={settingsStore.state.marginX}
              oninput={(e) => settingsStore.update('marginX', Number(e.currentTarget.value))}
              class="h-2 w-full accent-[var(--page-accent)]"
            />
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold uppercase tracking-wider text-[var(--page-muted)]">
                {t('reader.marginY')}
              </span>
              <span class="font-mono font-medium">{settingsStore.state.marginY}px</span>
            </div>
            <input
              type="range"
              min="8"
              max="64"
              step="4"
              value={settingsStore.state.marginY}
              oninput={(e) => settingsStore.update('marginY', Number(e.currentTarget.value))}
              class="h-2 w-full accent-[var(--page-accent)]"
            />
          </div>
        </div>

        <!-- Text Alignment -->
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--page-muted)]">
            {t('reader.textAlign')}
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onclick={() => settingsStore.update('textAlign', 'justify')}
              class="flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.textAlign === 'justify'
                ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
            >
              <Icon name="align-justify" class="h-4 w-4" />
              <span>{t('reader.alignJustify')}</span>
            </button>
            <button
              type="button"
              onclick={() => settingsStore.update('textAlign', 'left')}
              class="flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.textAlign === 'left'
                ? 'border-[var(--page-accent)] bg-[var(--page-selection)] text-[var(--page-accent)]'
                : 'border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)]'}"
            >
              <Icon name="align-left" class="h-4 w-4" />
              <span>{t('reader.alignLeft')}</span>
            </button>
          </div>
        </div>

        <!-- Word Hyphenation Toggle -->
        <label
          class="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] px-4 py-3"
        >
          <span class="text-sm font-medium">{t('reader.hyphenation')}</span>
          <input
            type="checkbox"
            checked={settingsStore.state.hyphenation}
            onchange={(e) => settingsStore.update('hyphenation', e.currentTarget.checked)}
            class="h-5 w-5 rounded accent-[var(--page-accent)]"
          />
        </label>

        <!-- Screen Wake Lock Toggle (Mobile) -->
        <label
          class="flex items-center justify-between gap-3 rounded-xl border border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] px-4 py-3 {wakeLockSupported
            ? 'cursor-pointer'
            : 'opacity-60'}"
        >
          <div class="flex items-start gap-2.5">
            <Icon name="smartphone" class="mt-0.5 h-4 w-4 shrink-0 text-[var(--page-accent)]" />
            <div>
              <div class="text-sm font-medium">{t('reader.wakeLock')}</div>
              <div class="text-[11px] text-[var(--page-muted)]">
                {wakeLockSupported
                  ? t('reader.wakeLockActive')
                  : t('reader.wakeLockUnsupported')}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!wakeLockSupported}
            checked={settingsStore.state.wakeLock}
            onchange={(e) => settingsStore.update('wakeLock', e.currentTarget.checked)}
            class="h-5 w-5 shrink-0 rounded accent-[var(--page-accent)]"
          />
        </label>

        <!-- Reset Button -->
        <button
          type="button"
          onclick={() => settingsStore.reset()}
          class="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--page-chrome-border)] py-2.5 text-sm font-medium text-[var(--page-muted)] transition hover:border-[var(--page-accent)] hover:text-[var(--page-text)]"
        >
          <Icon name="rotate-ccw" class="h-4 w-4" />
          <span>{t('reader.resetSettings')}</span>
        </button>
      </div>
    </div>
  </div>
{/if}
