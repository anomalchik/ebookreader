<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { getLocale, t } from '$lib/i18n/index.svelte';
  import type { BookmarkRecord } from '$lib/storage/types';

  interface Props {
    open: boolean;
    bookmarks: BookmarkRecord[];
    onAddCurrent: () => void;
    onJump: (bookmark: BookmarkRecord) => void;
    onUpdateNote: (id: string, note: string) => void;
    onDelete: (id: string) => void;
    onClose: () => void;
  }

  let { open, bookmarks, onAddCurrent, onJump, onUpdateNote, onDelete, onClose }: Props = $props();

  let editingId = $state<string | null>(null);
  let draftNote = $state('');

  function startEdit(bm: BookmarkRecord) {
    editingId = bm.id;
    draftNote = bm.note ?? '';
  }

  function saveEdit(id: string) {
    onUpdateNote(id, draftNote);
    editingId = null;
  }

  function formatDate(ts: number): string {
    try {
      return new Intl.DateTimeFormat(getLocale(), {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-end justify-end md:items-stretch">
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
    ></button>

    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('reader.bookmarks')}
      class="safe-bottom relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-2xl md:max-h-dvh md:w-96 md:rounded-none md:border-t-0 md:border-l"
    >
      <div class="flex items-center justify-between border-b border-[var(--ui-border)] px-5 py-4">
        <div class="flex items-center gap-2">
          <Icon name="bookmark" class="h-4 w-4 text-[var(--ui-accent)]" />
          <h2 class="text-base font-semibold">{t('reader.bookmarks')}</h2>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            onclick={onAddCurrent}
            class="inline-flex h-9 items-center gap-1 rounded-xl bg-[var(--ui-accent)] px-3 text-xs font-medium text-white transition hover:bg-[var(--ui-accent-hover)]"
          >
            <Icon name="plus" class="h-3.5 w-3.5" />
            <span>{t('reader.bookmarkAdd')}</span>
          </button>
          <button
            type="button"
            onclick={onClose}
            aria-label={t('pwa.close')}
            class="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]"
          >
            <Icon name="x" class="h-5 w-5" />
          </button>
        </div>
      </div>

      <div class="flex-1 space-y-3 overflow-y-auto p-4">
        {#if bookmarks.length === 0}
          <div class="py-12 text-center text-sm text-[var(--ui-text-muted)]">
            {t('reader.bookmarksEmpty')}
          </div>
        {:else}
          {#each bookmarks as bm (bm.id)}
            <div
              class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] p-3.5"
            >
              <button
                type="button"
                onclick={() => {
                  onJump(bm);
                  onClose();
                }}
                class="w-full text-left"
              >
                <div class="flex items-center justify-between gap-2 text-xs text-[var(--ui-text-muted)]">
                  <span class="truncate font-medium text-[var(--ui-accent)]">
                    {bm.chapterTitle}
                  </span>
                  <span class="shrink-0 tabular-nums">
                    {Math.round(bm.globalRatio * 100)}%
                  </span>
                </div>
                {#if bm.excerpt}
                  <p class="mt-1.5 line-clamp-3 text-sm leading-snug text-[var(--ui-text)]">
                    «{bm.excerpt}»
                  </p>
                {/if}
              </button>

              {#if editingId === bm.id}
                <div class="mt-2.5 flex gap-2">
                  <input
                    type="text"
                    bind:value={draftNote}
                    placeholder={t('reader.bookmarkNotePlaceholder')}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') saveEdit(bm.id);
                    }}
                    class="h-9 flex-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-xs text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onclick={() => saveEdit(bm.id)}
                    aria-label={t('reader.bookmarkSaveNote')}
                    class="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--ui-accent)] text-white"
                  >
                    <Icon name="check" class="h-4 w-4" />
                  </button>
                </div>
              {:else}
                <div class="mt-2.5 flex items-center justify-between gap-2 text-xs text-[var(--ui-text-muted)]">
                  <button
                    type="button"
                    onclick={() => startEdit(bm)}
                    class="truncate text-left hover:text-[var(--ui-text)]"
                  >
                    {bm.note || t('reader.bookmarkNotePlaceholder')}
                  </button>
                  <div class="flex shrink-0 items-center gap-2">
                    <span>{formatDate(bm.createdAt)}</span>
                    <button
                      type="button"
                      onclick={() => onDelete(bm.id)}
                      aria-label={t('library.delete')}
                      class="rounded-md p-1 text-[var(--ui-text-muted)] hover:text-[var(--ui-danger)]"
                    >
                      <Icon name="trash" class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              {/if}
            </div>
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/if}
