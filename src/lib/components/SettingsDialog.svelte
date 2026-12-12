<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import ThemePicker from '$lib/components/ui/ThemePicker.svelte';
  import {
    LOCALE_OPTIONS,
    getLocalePreference,
    setLocalePreference,
    t,
  } from '$lib/i18n/index.svelte';
  import type { LocalePreference } from '$lib/i18n/types';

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

  function handleLocaleChange(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value as LocalePreference;
    void setLocalePreference(value);
  }
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if open}
  <div class="fixed inset-0 z-50 flex items-end justify-end md:items-stretch">
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/45"
    ></button>

    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.settings')}
      class="safe-bottom relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-2xl md:max-h-dvh md:w-96 md:rounded-none md:border-t-0 md:border-l"
    >
      <div class="flex items-center justify-between border-b border-[var(--ui-border)] px-5 py-4">
        <div class="flex items-center gap-2">
          <Icon name="sliders" class="h-4 w-4 text-[var(--ui-accent)]" />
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

      <div class="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <!-- Unified 7-Theme Picker -->
        <ThemePicker />

        <!-- Interface Language Dropdown -->
        <div class="space-y-2">
          <label
            for="settings-locale"
            class="block text-xs font-semibold uppercase tracking-wider text-[var(--ui-text-muted)]"
          >
            {t('lang.title')}
          </label>
          <div class="relative flex items-center">
            <select
              id="settings-locale"
              value={getLocalePreference()}
              onchange={handleLocaleChange}
              class="custom-select h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] pr-10 pl-3.5 text-sm font-medium text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
            >
              <option value="auto">{t('lang.auto')}</option>
              {#each LOCALE_OPTIONS as opt (opt.code)}
                <option value={opt.code}>{opt.nativeName}</option>
              {/each}
            </select>
            <Icon
              name="chevron-right"
              class="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 rotate-90 text-[var(--ui-text-muted)]"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}
