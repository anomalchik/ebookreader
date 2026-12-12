<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '$lib/components/ui/Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import { pwaState } from '$lib/pwa/registerSw.svelte';

  onMount(() => {
    pwaState.init();
  });
</script>

{#if pwaState.needRefresh || pwaState.offlineReady}
  <div
    role="status"
    aria-live="polite"
    class="fixed right-4 bottom-15 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3 text-sm text-[var(--ui-text)] shadow-[var(--ui-shadow)] md:bottom-6"
  >
    <div class="flex items-center gap-2.5">
      {#if pwaState.needRefresh}
        <Icon name="refresh" class="h-4 w-4 shrink-0 text-[var(--ui-accent)]" />
        <span>{t('pwa.updateAvailable')}</span>
      {:else}
        <Icon name="wifi-off" class="h-4 w-4 shrink-0 text-[var(--ui-accent)]" />
        <span>{t('pwa.offlineReady')}</span>
      {/if}
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      {#if pwaState.needRefresh}
        <button
          type="button"
          onclick={() => pwaState.updateServiceWorker()}
          class="rounded-full bg-[var(--ui-accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--ui-on-accent)] transition hover:bg-[var(--ui-accent-hover)]"
        >
          {t('pwa.reload')}
        </button>
      {/if}
      <button
        type="button"
        onclick={() => pwaState.dismiss()}
        aria-label={t('pwa.close')}
        class="rounded-lg p-1.5 text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]"
      >
        <Icon name="x" class="h-4 w-4" />
      </button>
    </div>
  </div>
{/if}
