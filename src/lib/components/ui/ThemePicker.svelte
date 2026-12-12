<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import type { MessageKey } from '$lib/i18n/types';
  import { APP_THEMES, settingsStore, type AppTheme } from '$lib/storage/settingsStore.svelte';

  function themeLabel(theme: AppTheme): string {
    return t(`theme.${theme}` as MessageKey);
  }
</script>

<div class="space-y-2.5">
  <div class="text-xs font-semibold uppercase tracking-wider text-[var(--ui-text-muted)]">
    {t('theme.title')}
  </div>
  <div class="grid grid-cols-3 gap-2">
    {#each APP_THEMES as theme}
      {@const isSelected = settingsStore.state.theme === theme}
      <button
        type="button"
        data-theme={theme}
        onclick={() => settingsStore.update('theme', theme)}
        class="flex flex-col items-start gap-0.5 rounded-xl border-2 bg-[var(--page-bg)] px-3 py-2.5 text-left text-[var(--page-text)] transition {isSelected
          ? 'border-[var(--page-accent)] ring-2 ring-[var(--page-accent)]/25'
          : 'border-[var(--ui-border)] hover:border-[var(--page-accent)]'}"
      >
        <span class="font-serif text-sm font-semibold">Aa</span>
        <span class="text-[11px] leading-tight font-medium">{themeLabel(theme)}</span>
      </button>
    {/each}
  </div>
</div>
