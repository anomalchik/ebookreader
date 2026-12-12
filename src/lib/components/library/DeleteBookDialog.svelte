<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import type { StoredBookMeta } from '$lib/storage/types';

  interface Props {
    book: StoredBookMeta | null;
    onCancel: () => void;
    onConfirm: (book: StoredBookMeta) => void;
  }

  let { book, onCancel, onConfirm }: Props = $props();

  function handleKeyDown(event: KeyboardEvent) {
    if (book && event.key === 'Escape') {
      onCancel();
    }
  }
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if book}
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <button
      type="button"
      aria-label={t('library.cancel')}
      onclick={onCancel}
      class="fixed inset-0 bg-black/50 backdrop-blur-xs"
    ></button>

    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-book-title"
      aria-describedby="delete-book-desc"
      class="relative z-10 w-full max-w-md rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-6 text-[var(--ui-text)] shadow-[var(--ui-shadow)]"
    >
      <h2 id="delete-book-title" class="text-lg font-semibold">
        {t('library.deleteConfirmTitle')}
      </h2>
      <p id="delete-book-desc" class="mt-2 text-sm text-[var(--ui-text-muted)]">
        {t('library.deleteConfirmText', { title: book.title })}
      </p>

      <div class="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          onclick={onCancel}
          class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] px-4 py-2 text-sm font-medium text-[var(--ui-text)] transition hover:border-[var(--ui-accent)]"
        >
          {t('library.cancel')}
        </button>
        <button
          type="button"
          onclick={() => onConfirm(book)}
          class="rounded-xl bg-[var(--ui-danger)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
        >
          {t('library.delete')}
        </button>
      </div>
    </div>
  </div>
{/if}
