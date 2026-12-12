<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import type { TocItem } from '$lib/core/book/types';
  import { t } from '$lib/i18n/index.svelte';
  import TocNode from './TocNode.svelte';

  interface Props {
    open: boolean;
    items: TocItem[];
    currentChapterIndex: number;
    onSelect: (item: TocItem) => void;
    onClose: () => void;
  }

  let { open, items, currentChapterIndex, onSelect, onClose }: Props = $props();
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-end justify-start md:items-stretch">
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/45"
    ></button>

    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('reader.toc')}
      class="safe-bottom relative z-10 flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--page-chrome-border)] bg-[var(--page-chrome-bg)] text-[var(--page-text)] shadow-2xl md:max-h-dvh md:w-96 md:rounded-none md:border-t-0 md:border-r"
    >
      <div class="flex items-center justify-between border-b border-[var(--page-chrome-border)] px-5 py-4">
        <div class="flex items-center gap-2">
          <Icon name="list" class="h-4 w-4 text-[var(--page-accent)]" />
          <h2 class="text-base font-semibold">{t('reader.toc')}</h2>
        </div>
        <button
          type="button"
          onclick={onClose}
          aria-label={t('pwa.close')}
          class="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--page-muted)] transition hover:bg-[var(--page-chrome-surface)] hover:text-[var(--page-text)]"
        >
          <Icon name="x" class="h-5 w-5" />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto p-3">
        {#if items.length === 0}
          <p class="py-10 text-center text-sm text-[var(--page-muted)]">
            {t('reader.tocEmpty')}
          </p>
        {:else}
          <TocNode
            {items}
            {currentChapterIndex}
            onSelect={(item) => {
              onSelect(item);
              onClose();
            }}
          />
        {/if}
      </div>
    </div>
  </div>
{/if}
