<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';

  interface Props {
    html: string | null;
    onClose: () => void;
  }

  let { html, onClose }: Props = $props();
</script>

{#if html}
  <div class="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/40"
    ></button>

    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('reader.footnoteTitle')}
      class="safe-bottom relative z-10 max-h-[65dvh] w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--page-chrome-border)] bg-[var(--page-chrome-bg)] text-[var(--page-text)] shadow-2xl"
    >
      <div class="flex items-center justify-between border-b border-[var(--page-chrome-border)] px-4 py-3">
        <h3 class="text-sm font-semibold">{t('reader.footnoteTitle')}</h3>
        <button
          type="button"
          onclick={onClose}
          aria-label={t('pwa.close')}
          class="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--page-muted)] transition hover:bg-[var(--page-chrome-surface)] hover:text-[var(--page-text)]"
        >
          <Icon name="x" class="h-4 w-4" />
        </button>
      </div>
      <div class="max-h-[52dvh] overflow-y-auto px-4 py-3.5 text-sm leading-relaxed">
        {@html html}
      </div>
    </div>
  </div>
{/if}
