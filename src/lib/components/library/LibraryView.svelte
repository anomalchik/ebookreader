<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '$lib/components/ui/Icon.svelte';
  import { getLocale, t } from '$lib/i18n/index.svelte';
  import {
    deleteBook,
    downloadStoredBookFile,
    importBookFromFile,
    listBooks,
  } from '$lib/storage/bookRepository';
  import { getStorageEstimate } from '$lib/storage/db';
  import { getAllProgress } from '$lib/storage/progressRepository';
  import type {
    ReadingProgressRecord,
    StorageEstimateInfo,
    StoredBookMeta,
  } from '$lib/storage/types';
  import { formatBytes } from '$lib/utils/format';
  import BookCard from './BookCard.svelte';
  import DeleteBookDialog from './DeleteBookDialog.svelte';

  type SortMode = 'recent' | 'title' | 'author' | 'added';

  interface Notice {
    kind: 'info' | 'success' | 'error';
    message: string;
  }

  interface LaunchParams {
    files?: Array<{ getFile: () => Promise<File> }>;
  }

  interface Props {
    onOpenBook: (bookId: string) => void;
  }

  let { onOpenBook }: Props = $props();

  let books = $state<StoredBookMeta[]>([]);
  let progressMap = $state<Map<string, ReadingProgressRecord>>(new Map());
  let storageInfo = $state<StorageEstimateInfo>({});
  let loading = $state(true);
  let importing = $state(false);
  let isDragging = $state(false);
  let dragCounter = 0;

  let searchQuery = $state('');
  let sortMode = $state<SortMode>('recent');
  let notice = $state<Notice | null>(null);
  let bookToDelete = $state<StoredBookMeta | null>(null);
  let fileInputEl: HTMLInputElement | undefined = $state();

  // iOS Files.app has no built-in UTI for .fb2 and grays out .fb2 files whenever
  // a non-empty `accept` filter is set. Omitting `accept` on iOS/iPadOS keeps .fb2 selectable.
  const isIosDevice =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const fileAccept = isIosDevice ? undefined : '.fb2,.zip,.epub';

  async function refreshLibrary() {
    try {
      const [loadedBooks, loadedProgress, estimate] = await Promise.all([
        listBooks(),
        getAllProgress(),
        getStorageEstimate(),
      ]);
      books = loadedBooks;
      progressMap = loadedProgress;
      storageInfo = estimate;
    } catch (err) {
      notice = {
        kind: 'error',
        message: err instanceof Error ? err.message : 'Ошибка загрузки локальной библиотеки',
      };
    } finally {
      loading = false;
    }
  }

  async function handleFiles(files: File[] | FileList, openIfSingle = false) {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    importing = true;
    notice = null;

    let lastImportedId: string | null = null;
    let addedCount = 0;
    let lastTitle = '';
    let wasDuplicate = false;
    const errors: string[] = [];

    for (const file of fileArray) {
      try {
        const result = await importBookFromFile(file);
        lastImportedId = result.book.id;
        lastTitle = result.book.title;
        if (result.alreadyExisted) {
          wasDuplicate = true;
        } else {
          addedCount++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Неизвестная ошибка';
        errors.push(`${file.name}: ${msg}`);
      }
    }

    await refreshLibrary();
    importing = false;

    if (errors.length > 0) {
      notice = { kind: 'error', message: errors.join(' • ') };
    } else if (fileArray.length === 1 && wasDuplicate) {
      notice = { kind: 'info', message: t('library.alreadyInLibrary', { title: lastTitle }) };
    } else if (addedCount === 1) {
      notice = { kind: 'success', message: t('library.addedSuccess', { title: lastTitle }) };
    } else if (addedCount > 1) {
      notice = { kind: 'success', message: t('library.addedMultiple', { count: addedCount }) };
    }

    if (openIfSingle && fileArray.length === 1 && lastImportedId && errors.length === 0) {
      onOpenBook(lastImportedId);
    }
  }

  function onFileInputChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      void handleFiles(input.files, false);
    }
    input.value = '';
  }

  function triggerFilePicker() {
    fileInputEl?.click();
  }

  function handleDragEnter(event: DragEvent) {
    event.preventDefault();
    dragCounter++;
    if (event.dataTransfer?.types.includes('Files')) {
      isDragging = true;
    }
  }

  function handleDragOver(event: DragEvent) {
    event.preventDefault();
  }

  function handleDragLeave(event: DragEvent) {
    event.preventDefault();
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) {
      isDragging = false;
    }
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    dragCounter = 0;
    isDragging = false;
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      void handleFiles(event.dataTransfer.files, false);
    }
  }

  async function handleDownload(book: StoredBookMeta) {
    await downloadStoredBookFile(book.id);
  }

  async function handleConfirmDelete(book: StoredBookMeta) {
    bookToDelete = null;
    try {
      await deleteBook(book.id);
      await refreshLibrary();
    } catch (err) {
      notice = {
        kind: 'error',
        message: err instanceof Error ? err.message : 'Не удалось удалить книгу',
      };
    }
  }

  const filteredBooks = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? books.filter((b) => {
          const hay = [b.title, ...b.authors, b.series?.name ?? '', b.fileName]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : [...books];

    const activeLocale = getLocale();
    switch (sortMode) {
      case 'title':
        return list.sort((a, b) => a.title.localeCompare(b.title, activeLocale));
      case 'author':
        return list.sort((a, b) =>
          (a.authors[0] ?? '').localeCompare(b.authors[0] ?? '', activeLocale),
        );
      case 'added':
        return list.sort((a, b) => b.addedAt - a.addedAt);
      case 'recent':
      default:
        return list.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    }
  });

  const totalFilesSize = $derived(books.reduce((sum, b) => sum + b.fileSize, 0));

  onMount(() => {
    void refreshLibrary();

    // Consume OS-opened files via PWA file_handlers (LaunchQueue API)
    const win = window as unknown as {
      launchQueue?: { setConsumer: (cb: (params: LaunchParams) => void) => void };
    };
    if (win.launchQueue) {
      win.launchQueue.setConsumer(async (params) => {
        if (!params.files || params.files.length === 0) return;
        const files: File[] = [];
        for (const handle of params.files) {
          try {
            files.push(await handle.getFile());
          } catch {
            // Skip unreadable file handle
          }
        }
        if (files.length > 0) {
          await handleFiles(files, true);
        }
      });
    }
  });
</script>

<svelte:window
  ondragenter={handleDragEnter}
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={handleDrop}
/>

<input
  bind:this={fileInputEl}
  type="file"
  multiple
  accept={fileAccept}
  onchange={onFileInputChange}
  class="hidden"
/>

<section class="space-y-5">
  <!-- Header Row -->
  <div class="flex items-center justify-between gap-2">
    <h1 class="min-w-0 truncate text-xl font-bold tracking-tight sm:text-2xl">
      {t('library.title')}
    </h1>

    {#if books.length > 0}
      <button
        type="button"
        onclick={triggerFilePicker}
        disabled={importing}
        class="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--ui-accent)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--ui-on-accent)] shadow-sm transition hover:bg-[var(--ui-accent-hover)] disabled:opacity-60 sm:min-h-11 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
      >
        {#if importing}
          <Icon name="loader" class="h-4 w-4 animate-spin" />
          <span>{t('library.importing')}</span>
        {:else}
          <Icon name="folder-open" class="h-4 w-4" />
          <span>{t('library.openFile')}</span>
        {/if}
      </button>
    {/if}
  </div>

  <!-- Notification Banner -->
  {#if notice}
    <div
      role="status"
      class="flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm {notice.kind ===
      'error'
        ? 'border-[var(--ui-danger)]/40 bg-[var(--ui-danger)]/10 text-[var(--ui-danger)]'
        : notice.kind === 'success'
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : 'border-[var(--ui-accent)]/40 bg-[var(--ui-accent-soft)] text-[var(--ui-text)]'}"
    >
      <div class="flex items-start gap-2.5">
        {#if notice.kind === 'error'}
          <Icon name="alert-circle" class="mt-0.5 h-4 w-4 shrink-0" />
        {:else}
          <Icon name="check-circle" class="mt-0.5 h-4 w-4 shrink-0" />
        {/if}
        <span>{notice.message}</span>
      </div>
      <button
        type="button"
        onclick={() => (notice = null)}
        aria-label={t('pwa.close')}
        class="rounded-lg p-1 opacity-75 transition hover:opacity-100"
      >
        <Icon name="x" class="h-4 w-4" />
      </button>
    </div>
  {/if}

  <!-- Search & Sort Controls (visible when books exist) -->
  {#if books.length > 0}
    <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center">
      <div class="relative flex-1">
        <Icon
          name="search"
          class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ui-text-muted)]"
        />
        <input
          type="search"
          bind:value={searchQuery}
          placeholder={t('library.searchPlaceholder')}
          class="h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] pr-9 pl-10 text-sm text-[var(--ui-text)] placeholder:text-[var(--ui-text-muted)] focus:border-[var(--ui-accent)] focus:outline-none"
        />
        {#if searchQuery}
          <button
            type="button"
            onclick={() => (searchQuery = '')}
            aria-label={t('pwa.close')}
            class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[var(--ui-text-muted)] hover:text-[var(--ui-text)]"
          >
            <Icon name="x" class="h-4 w-4" />
          </button>
        {/if}
      </div>

      <div class="relative flex items-center">
        <Icon
          name="arrow-up-down"
          class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ui-text-muted)]"
        />
        <select
          bind:value={sortMode}
          aria-label={t('library.sortAria')}
          class="custom-select h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] pr-10 pl-10 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none sm:w-auto"
        >
          <option value="recent">{t('library.sortRecent')}</option>
          <option value="title">{t('library.sortTitle')}</option>
          <option value="author">{t('library.sortAuthor')}</option>
          <option value="added">{t('library.sortAdded')}</option>
        </select>
        <Icon
          name="chevron-right"
          class="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 rotate-90 text-[var(--ui-text-muted)]"
        />
      </div>
    </div>
  {/if}

  <!-- Book Grid / Empty State -->
  {#if loading}
    <div class="flex items-center justify-center py-20 text-[var(--ui-text-muted)]">
      <Icon name="loader" class="h-6 w-6 animate-spin" />
    </div>
  {:else if books.length === 0}
    <div
      class="rounded-2xl border-2 border-dashed border-[var(--ui-border)] bg-[var(--ui-surface)] p-8 text-center shadow-[var(--ui-shadow)] sm:p-12"
    >
      <div
        class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]"
      >
        <Icon name="book-open" class="h-7 w-7" />
      </div>
      <h2 class="text-lg font-semibold">{t('library.emptyTitle')}</h2>
      <p class="mx-auto mt-2 max-w-md text-sm text-[var(--ui-text-muted)]">
        {t('library.emptyDescription')}
      </p>
      <div class="mt-6">
        <button
          type="button"
          onclick={triggerFilePicker}
          disabled={importing}
          class="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--ui-accent)] px-6 py-2.5 text-sm font-medium text-[var(--ui-on-accent)] transition hover:bg-[var(--ui-accent-hover)] disabled:opacity-60"
        >
          {#if importing}
            <Icon name="loader" class="h-4 w-4 animate-spin" />
            <span>{t('library.importing')}</span>
          {:else}
            <Icon name="folder-open" class="h-4 w-4" />
            <span>{t('library.openFile')}</span>
          {/if}
        </button>
      </div>
      <p class="mt-4 text-xs text-[var(--ui-text-muted)]">
        {t('library.supportedFormats')}
      </p>
    </div>
  {:else if filteredBooks.length === 0}
    <div
      class="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-10 text-center text-sm text-[var(--ui-text-muted)]"
    >
      {t('library.noSearchResults')}
    </div>
  {:else}
    <div class="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:gap-5 lg:grid-cols-4">
      {#each filteredBooks as book (book.id)}
        <BookCard
          {book}
          progress={progressMap.get(book.id)}
          onOpen={onOpenBook}
          onDownload={handleDownload}
          onDeleteRequest={(b) => (bookToDelete = b)}
        />
      {/each}
    </div>
  {/if}

  <!-- Storage Footer -->
  {#if books.length > 0}
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3 text-xs text-[var(--ui-text-muted)]"
    >
      <div class="flex items-center gap-2">
        <Icon name="hard-drive" class="h-4 w-4 shrink-0 text-[var(--ui-accent)]" />
        <span>
          {t('library.storageSummary', {
            count: books.length,
            size: formatBytes(totalFilesSize),
          })}
        </span>
      </div>
      {#if storageInfo.usageBytes !== undefined && storageInfo.quotaBytes !== undefined}
        <span>
          {t('library.storageQuota', {
            used: formatBytes(storageInfo.usageBytes),
            quota: formatBytes(storageInfo.quotaBytes),
          })}
        </span>
      {/if}
    </div>
  {/if}
</section>

<!-- Drag & Drop Fullscreen Overlay -->
{#if isDragging}
  <div
    class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
  >
    <div
      class="flex max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-[var(--ui-accent)] bg-[var(--ui-surface)] px-8 py-10 text-center shadow-2xl"
    >
      <Icon name="upload" class="h-10 w-10 text-[var(--ui-accent)]" />
      <p class="text-base font-semibold text-[var(--ui-text)]">{t('library.dropHint')}</p>
      <p class="text-xs text-[var(--ui-text-muted)]">{t('library.supportedFormats')}</p>
    </div>
  </div>
{/if}

<DeleteBookDialog
  book={bookToDelete}
  onCancel={() => (bookToDelete = null)}
  onConfirm={handleConfirmDelete}
/>
