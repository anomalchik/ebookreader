<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { getLocale, setLocale, t } from '$lib/i18n/index.svelte';
  import { settingsStore } from '$lib/storage/settingsStore.svelte';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();

  function handleKeyDown(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      onClose();
    }
  }
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if open}
  <div class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/50"
    ></button>

    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.settings')}
      class="safe-bottom relative z-10 w-full rounded-t-3xl border-t border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-2xl sm:max-w-sm sm:rounded-2xl sm:border"
    >
      <div class="flex items-center justify-between border-b border-[var(--ui-border)] px-5 py-4">
        <div class="flex items-center gap-2">
          <Icon name="cog" class="h-4 w-4 text-[var(--ui-accent)]" />
          <h2 class="text-base font-semibold">{t('nav.settings')}</h2>
        </div>
        <button
          type="button"
          onclick={onClose}
          aria-label={t('pwa.close')}
          class="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]"
        >
          <Icon name="x" class="h-5 w-5" />
        </button>
      </div>

      <div class="space-y-5 p-5">
        <!-- UI Theme (Light / Dark) -->
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--ui-text-muted)]">
            {t('theme.title')}
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onclick={() => settingsStore.update('uiTheme', 'light')}
              class="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.uiTheme === 'light'
                ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                : 'border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)]'}"
            >
              <Icon name="sun" class="h-4 w-4" />
              <span>{t('theme.uiLight')}</span>
            </button>
            <button
              type="button"
              onclick={() => settingsStore.update('uiTheme', 'dark')}
              class="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {settingsStore
                .state.uiTheme === 'dark'
                ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                : 'border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)]'}"
            >
              <Icon name="moon" class="h-4 w-4" />
              <span>{t('theme.uiDark')}</span>
            </button>
          </div>
        </div>

        <!-- Interface Language (RU / EN) -->
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--ui-text-muted)]">
            {t('lang.title')}
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onclick={() => setLocale('ru', true)}
              class="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {getLocale() ===
              'ru'
                ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                : 'border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)]'}"
            >
              <span>{t('lang.ru')}</span>
            </button>
            <button
              type="button"
              onclick={() => setLocale('en', true)}
              class="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition {getLocale() ===
              'en'
                ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                : 'border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)]'}"
            >
              <span>{t('lang.en')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}
