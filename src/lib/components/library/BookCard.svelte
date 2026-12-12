<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import type { ReadingProgressRecord, StoredBookMeta } from '$lib/storage/types';
  import { formatBytes } from '$lib/utils/format';

  interface Props {
    book: StoredBookMeta;
    progress?: ReadingProgressRecord;
    onOpen: (bookId: string) => void;
    onDownload: (book: StoredBookMeta) => void;
    onDeleteRequest: (book: StoredBookMeta) => void;
  }

  let { book, progress, onOpen, onDownload, onDeleteRequest }: Props = $props();

  let coverUrl = $state<string | null>(null);

  $effect(() => {
    const data = book.coverData;
    if (!data) {
      coverUrl = null;
      return;
    }
    const blob = new Blob([data], { type: book.coverMimeType || 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    coverUrl = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  });

  const percent = $derived(
    progress ? Math.min(100, Math.max(0, Math.round(progress.globalRatio * 100))) : 0,
  );

  const progressLabel = $derived(
    !progress || percent === 0
      ? t('library.newBook')
      : percent >= 100
        ? t('library.finished')
        : t('library.progressPercent', { percent }),
  );

  const authorsText = $derived(
    book.authors.length > 0 ? book.authors.join(', ') : t('library.unknownAuthor'),
  );

  // Deterministic subtle gradient hue for books without cover
  const placeholderHue = $derived.by(() => {
    let hash = 0;
    for (let i = 0; i < book.title.length; i++) {
      hash = (hash * 31 + book.title.charCodeAt(i)) % 360;
    }
    return hash;
  });
</script>

<article
  class="group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-[var(--ui-shadow)] transition hover:border-[var(--ui-accent)]/60"
>
  <button
    type="button"
    onclick={() => onOpen(book.id)}
    class="flex flex-1 flex-col text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-accent)]"
  >
    <!-- Cover Area -->
    <div class="relative aspect-[2/3] w-full overflow-hidden bg-[var(--ui-surface-elevated)]">
      {#if coverUrl}
        <img
          src={coverUrl}
          alt={book.title}
          loading="lazy"
          class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
      {:else}
        <div
          class="flex h-full w-full flex-col items-center justify-between p-4 text-center"
          style="background: linear-gradient(145deg, hsl({placeholderHue} 42% 32%), hsl({(placeholderHue + 35) % 360} 48% 22%)); color: #f8fafc;"
        >
          <span class="self-end rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
            {book.format}
          </span>
          <div class="flex flex-col items-center gap-2 px-1">
            <Icon name="book-open" class="h-8 w-8 opacity-75" />
            <span class="line-clamp-4 text-sm font-serif font-semibold leading-snug">
              {book.title}
            </span>
          </div>
          <span class="line-clamp-1 text-[11px] opacity-80">{authorsText}</span>
        </div>
      {/if}

      <!-- Format Badge -->
      <span
        class="absolute top-2.5 left-2.5 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur-xs"
      >
        {book.format}
      </span>

      <!-- Progress Badge -->
      <span
        class="absolute right-2.5 bottom-2.5 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs"
      >
        {progressLabel}
      </span>
    </div>

    <!-- Progress Strip -->
    <div class="h-1 w-full bg-[var(--ui-surface-elevated)]">
      <div
        class="h-full bg-[var(--ui-accent)] transition-all"
        style="width: {percent}%"
      ></div>
    </div>

    <!-- Metadata -->
    <div class="flex flex-1 flex-col gap-1 p-3.5">
      <h3 class="line-clamp-2 text-sm font-semibold leading-snug text-[var(--ui-text)]">
        {book.title}
      </h3>
      <p class="line-clamp-1 text-xs text-[var(--ui-text-muted)]">
        {authorsText}
      </p>
      {#if book.series}
        <p class="line-clamp-1 text-[11px] text-[var(--ui-accent)]">
          {book.series.name}{book.series.number ? ` #${book.series.number}` : ''}
        </p>
      {/if}
    </div>
  </button>

  <!-- Card Footer Actions -->
  <div
    class="flex items-center justify-between border-t border-[var(--ui-border)] px-3 py-2 text-xs text-[var(--ui-text-muted)]"
  >
    <span>{formatBytes(book.fileSize)}</span>
    <div class="flex items-center gap-1">
      <button
        type="button"
        onclick={(e) => {
          e.stopPropagation();
          onDownload(book);
        }}
        title={t('library.downloadFile')}
        aria-label={t('library.downloadFile')}
        class="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]"
      >
        <Icon name="download" class="h-4 w-4" />
      </button>
      <button
        type="button"
        onclick={(e) => {
          e.stopPropagation();
          onDeleteRequest(book);
        }}
        title={t('library.deleteBook')}
        aria-label={t('library.deleteBook')}
        class="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-danger)]"
      >
        <Icon name="trash" class="h-4 w-4" />
      </button>
    </div>
  </div>
</article>
