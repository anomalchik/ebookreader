<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '$lib/components/ui/Icon.svelte';
  import {
    applySearchTemplate,
    buildProxiedUrl,
    downloadOpdsBook,
    fetchOpdsFeed,
    triggerBrowserDownload,
  } from '$lib/core/opds/opdsClient';
  import {
    OpdsError,
    type OpdsAcquisitionLink,
    type OpdsEntry,
    type OpdsFeed,
  } from '$lib/core/opds/types';
  import { t } from '$lib/i18n/index.svelte';
  import { importBookFromBuffer } from '$lib/storage/bookRepository';
  import {
    deleteOpdsCatalog,
    listOpdsCatalogs,
    saveOpdsCatalog,
  } from '$lib/storage/opdsRepository';
  import type { OpdsCatalogRecord } from '$lib/storage/types';
  import { formatBytes } from '$lib/utils/format';
  import AddCatalogDialog from './AddCatalogDialog.svelte';

  interface Props {
    onOpenBook: (bookId: string) => void;
  }

  let { onOpenBook }: Props = $props();

  interface BreadcrumbItem {
    title: string;
    url: string;
  }

  let catalogs = $state<OpdsCatalogRecord[]>([]);
  let loadingCatalogs = $state(true);
  let dialogOpen = $state(false);
  let editingCatalog = $state<OpdsCatalogRecord | null>(null);

  let activeCatalog = $state<OpdsCatalogRecord | null>(null);
  let feed = $state<OpdsFeed | null>(null);
  let breadcrumbs = $state<BreadcrumbItem[]>([]);
  let loadingFeed = $state(false);
  let feedError = $state<{ isCors: boolean; message: string } | null>(null);
  let searchQuery = $state('');

  // Track download progress & saved book IDs per acquisition href
  let downloadingHref = $state<string | null>(null);
  let downloadProgressLabel = $state('');
  let savedBookIdsByHref = $state<Record<string, string>>({});
  let notice = $state<{ kind: 'success' | 'error'; message: string } | null>(null);

  async function refreshCatalogs() {
    catalogs = await listOpdsCatalogs();
    loadingCatalogs = false;
  }

  async function handleSaveCatalog(data: {
    id?: string;
    createdAt?: number;
    name: string;
    url: string;
    corsProxyUrl?: string;
    authHeader?: string;
  }) {
    const saved = await saveOpdsCatalog(data);
    dialogOpen = false;
    editingCatalog = null;
    await refreshCatalogs();

    // If we edited the currently open catalog (e.g. added CORS proxy), reload it
    if (activeCatalog && activeCatalog.id === saved.id) {
      activeCatalog = saved;
      const targetUrl = breadcrumbs[breadcrumbs.length - 1]?.url ?? saved.url;
      await loadFeed(targetUrl, saved, false);
    }
  }

  async function handleDeleteCatalog(id: string) {
    await deleteOpdsCatalog(id);
    if (activeCatalog?.id === id) {
      activeCatalog = null;
      feed = null;
      breadcrumbs = [];
    }
    await refreshCatalogs();
  }

  async function openCatalog(catalog: OpdsCatalogRecord) {
    activeCatalog = catalog;
    breadcrumbs = [{ title: catalog.name, url: catalog.url }];
    searchQuery = '';
    await loadFeed(catalog.url, catalog, false);
  }

  async function loadFeed(
    url: string,
    catalog: OpdsCatalogRecord,
    pushCrumb = true,
    crumbTitle?: string,
  ) {
    loadingFeed = true;
    feedError = null;
    notice = null;

    try {
      const loaded = await fetchOpdsFeed(url, {
        corsProxyUrl: catalog.corsProxyUrl,
        authHeader: catalog.authHeader,
      });
      feed = loaded;
      if (pushCrumb) {
        breadcrumbs = [...breadcrumbs, { title: crumbTitle || loaded.title, url }];
      }
    } catch (err) {
      if (err instanceof OpdsError && err.code === 'CORS_OR_NETWORK') {
        feedError = { isCors: true, message: t('opds.corsErrorHint') };
      } else {
        feedError = {
          isCors: false,
          message: err instanceof Error ? err.message : 'Ошибка загрузки OPDS',
        };
      }
    } finally {
      loadingFeed = false;
    }
  }

  function jumpToBreadcrumb(index: number) {
    if (!activeCatalog) return;
    const target = breadcrumbs[index];
    if (!target) return;
    breadcrumbs = breadcrumbs.slice(0, index + 1);
    void loadFeed(target.url, activeCatalog, false);
  }

  function handleSearchSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!activeCatalog || !feed?.searchTemplate || !searchQuery.trim()) return;
    const url = applySearchTemplate(feed.searchTemplate, searchQuery);
    void loadFeed(url, activeCatalog, true, `«${searchQuery.trim()}»`);
  }

  async function handleDownload(
    entry: OpdsEntry,
    acq: OpdsAcquisitionLink,
    mode: 'library' | 'device',
  ) {
    if (!activeCatalog || downloadingHref) return;
    downloadingHref = acq.href;
    downloadProgressLabel = '';
    notice = null;

    try {
      const result = await downloadOpdsBook(
        acq.href,
        entry.title,
        acq.mimeType,
        {
          corsProxyUrl: activeCatalog.corsProxyUrl,
          authHeader: activeCatalog.authHeader,
        },
        (loaded, total) => {
          downloadProgressLabel = total
            ? `${Math.min(100, Math.round((loaded / total) * 100))}%`
            : formatBytes(loaded);
        },
      );

      if (mode === 'device') {
        triggerBrowserDownload(result.bytes, result.fileName, result.mimeType);
        notice = {
          kind: 'success',
          message: t('opds.downloadedToDevice', { fileName: result.fileName }),
        };
      } else {
        const imported = await importBookFromBuffer(result.bytes, result.fileName, result.mimeType);
        savedBookIdsByHref = {
          ...savedBookIdsByHref,
          [acq.href]: imported.book.id,
        };
        notice = {
          kind: 'success',
          message: t('opds.downloadedToLibrary', { title: imported.book.title }),
        };
      }
    } catch (err) {
      notice = {
        kind: 'error',
        message: err instanceof Error ? err.message : 'Не удалось скачать книгу',
      };
    } finally {
      downloadingHref = null;
      downloadProgressLabel = '';
    }
  }

  function thumbnailSrc(url: string | undefined): string | undefined {
    if (!url || !activeCatalog) return url;
    return activeCatalog.corsProxyUrl ? buildProxiedUrl(url, activeCatalog.corsProxyUrl) : url;
  }

  onMount(() => {
    void refreshCatalogs();
  });
</script>

<section class="space-y-5">
  {#if !activeCatalog}
    <!-- Saved Catalogs List -->
    <div class="flex items-center justify-between gap-2">
      <h1 class="min-w-0 truncate text-xl font-bold tracking-tight sm:text-2xl">
        {t('opds.title')}
      </h1>
      {#if catalogs.length > 0}
        <button
          type="button"
          onclick={() => {
            editingCatalog = null;
            dialogOpen = true;
          }}
          class="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--ui-accent)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--ui-on-accent)] shadow-sm transition hover:bg-[var(--ui-accent-hover)] sm:min-h-11 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
        >
          <Icon name="plus" class="h-4 w-4" />
          <span>{t('opds.addCatalog')}</span>
        </button>
      {/if}
    </div>

    {#if loadingCatalogs}
      <div class="flex justify-center py-16 text-[var(--ui-text-muted)]">
        <Icon name="loader" class="h-6 w-6 animate-spin" />
      </div>
    {:else if catalogs.length === 0}
      <div
        class="rounded-2xl border-2 border-dashed border-[var(--ui-border)] bg-[var(--ui-surface)] p-8 text-center shadow-[var(--ui-shadow)] sm:p-12"
      >
        <div
          class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]"
        >
          <Icon name="globe" class="h-7 w-7" />
        </div>
        <h2 class="text-lg font-semibold">{t('opds.emptyTitle')}</h2>
        <p class="mx-auto mt-2 max-w-md text-sm text-[var(--ui-text-muted)]">
          {t('opds.emptyDescription')}
        </p>
        <div class="mt-6">
          <button
            type="button"
            onclick={() => {
              editingCatalog = null;
              dialogOpen = true;
            }}
            class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--ui-accent)] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[var(--ui-accent-hover)]"
          >
            <Icon name="plus" class="h-4 w-4" />
            <span>{t('opds.addCatalog')}</span>
          </button>
        </div>
      </div>
    {:else}
      <div class="grid gap-3 sm:grid-cols-2">
        {#each catalogs as cat (cat.id)}
          <div
            class="flex items-center justify-between gap-3 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 shadow-[var(--ui-shadow)] transition hover:border-[var(--ui-accent)]/60"
          >
            <button
              type="button"
              onclick={() => void openCatalog(cat)}
              class="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <div
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]"
              >
                <Icon name="globe" class="h-5 w-5" />
              </div>
              <div class="min-w-0">
                <div class="truncate text-sm font-semibold text-[var(--ui-text)]">{cat.name}</div>
                <div class="truncate text-xs text-[var(--ui-text-muted)]">{cat.url}</div>
                {#if cat.corsProxyUrl}
                  <span
                    class="mt-1 inline-block rounded bg-[var(--ui-surface-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ui-accent)]"
                  >
                    {t('opds.proxyEnabled')}
                  </span>
                {/if}
              </div>
            </button>

            <div class="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onclick={() => {
                  editingCatalog = cat;
                  dialogOpen = true;
                }}
                aria-label={t('opds.editCatalog')}
                class="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]"
              >
                <Icon name="pencil" class="h-4 w-4" />
              </button>
              <button
                type="button"
                onclick={() => void handleDeleteCatalog(cat.id)}
                aria-label={t('library.delete')}
                class="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--ui-text-muted)] transition hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-danger)]"
              >
                <Icon name="trash" class="h-4 w-4" />
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {:else}
    <!-- Active Catalog Browser -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        onclick={() => {
          activeCatalog = null;
          feed = null;
          feedError = null;
          notice = null;
        }}
        class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 text-sm font-medium transition hover:border-[var(--ui-accent)]"
      >
        <Icon name="arrow-left" class="h-4 w-4" />
        <span>{t('opds.backToCatalogs')}</span>
      </button>

      <button
        type="button"
        onclick={() => {
          editingCatalog = activeCatalog;
          dialogOpen = true;
        }}
        class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 text-xs font-medium text-[var(--ui-text-muted)] transition hover:border-[var(--ui-accent)] hover:text-[var(--ui-text)]"
      >
        <Icon name="settings" class="h-4 w-4" />
        <span>{t('opds.editCatalog')}</span>
      </button>
    </div>

    <!-- Breadcrumbs -->
    {#if breadcrumbs.length > 0}
      <nav aria-label="Breadcrumb" class="flex flex-wrap items-center gap-1 text-xs">
        {#each breadcrumbs as crumb, idx}
          {#if idx > 0}
            <Icon name="chevron-right" class="h-3.5 w-3.5 text-[var(--ui-text-muted)]" />
          {/if}
          <button
            type="button"
            onclick={() => jumpToBreadcrumb(idx)}
            class="rounded-md px-1.5 py-0.5 transition {idx === breadcrumbs.length - 1
              ? 'font-semibold text-[var(--ui-text)]'
              : 'text-[var(--ui-text-muted)] hover:text-[var(--ui-accent)]'}"
          >
            {crumb.title}
          </button>
        {/each}
      </nav>
    {/if}

    <!-- Search Bar (if catalog supports OpenSearch) -->
    {#if feed?.searchTemplate}
      <form onsubmit={handleSearchSubmit} class="flex gap-2">
        <div class="relative flex-1">
          <Icon
            name="search"
            class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ui-text-muted)]"
          />
          <input
            type="search"
            bind:value={searchQuery}
            placeholder={t('opds.searchPlaceholder')}
            class="h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] pr-3 pl-10 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          class="h-11 rounded-xl bg-[var(--ui-accent)] px-4 text-sm font-medium text-white transition hover:bg-[var(--ui-accent-hover)]"
        >
          {t('opds.search')}
        </button>
      </form>
    {/if}

    <!-- Download / Import Notice -->
    {#if notice}
      <div
        role="status"
        class="flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm {notice.kind ===
        'error'
          ? 'border-[var(--ui-danger)]/40 bg-[var(--ui-danger)]/10 text-[var(--ui-danger)]'
          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'}"
      >
        <div class="flex items-center gap-2">
          {#if notice.kind === 'error'}
            <Icon name="alert-circle" class="h-4 w-4 shrink-0" />
          {:else}
            <Icon name="check-circle" class="h-4 w-4 shrink-0" />
          {/if}
          <span>{notice.message}</span>
        </div>
        <button type="button" onclick={() => (notice = null)} aria-label={t('pwa.close')}>
          <Icon name="x" class="h-4 w-4" />
        </button>
      </div>
    {/if}

    {#if loadingFeed}
      <div class="flex flex-col items-center justify-center gap-2.5 py-20 text-[var(--ui-text-muted)]">
        <Icon name="loader" class="h-6 w-6 animate-spin" />
        <span class="text-sm">{t('opds.loading')}</span>
      </div>
    {:else if feedError}
      <div
        class="space-y-3 rounded-2xl border border-[var(--ui-danger)]/40 bg-[var(--ui-danger)]/10 p-5 text-sm text-[var(--ui-danger)]"
      >
        <div class="flex items-start gap-2.5">
          <Icon name="alert-circle" class="mt-0.5 h-5 w-5 shrink-0" />
          <p>{feedError.message}</p>
        </div>
        {#if feedError.isCors}
          <button
            type="button"
            onclick={() => {
              editingCatalog = activeCatalog;
              dialogOpen = true;
            }}
            class="rounded-xl bg-[var(--ui-accent)] px-4 py-2 text-xs font-medium text-white"
          >
            {t('opds.configureProxy')}
          </button>
        {/if}
      </div>
    {:else if feed}
      {#if feed.entries.length === 0}
        <div
          class="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-10 text-center text-sm text-[var(--ui-text-muted)]"
        >
          {t('opds.emptyFeed')}
        </div>
      {:else}
        <div class="space-y-3">
          {#each feed.entries as entry (entry.id + entry.title)}
            {#if entry.acquisitions.length === 0 && entry.navigationHref}
              <!-- Folder / Navigation Entry -->
              <button
                type="button"
                onclick={() => {
                  if (activeCatalog && entry.navigationHref) {
                    void loadFeed(entry.navigationHref, activeCatalog, true, entry.title);
                  }
                }}
                class="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3.5 text-left transition hover:border-[var(--ui-accent)]"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <div
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]"
                  >
                    <Icon name="folder" class="h-5 w-5" />
                  </div>
                  <div class="min-w-0">
                    <div class="truncate text-sm font-semibold text-[var(--ui-text)]">
                      {entry.title}
                    </div>
                    {#if entry.summary}
                      <div class="line-clamp-1 text-xs text-[var(--ui-text-muted)]">
                        {entry.summary}
                      </div>
                    {/if}
                  </div>
                </div>
                <Icon name="chevron-right" class="h-4 w-4 shrink-0 text-[var(--ui-text-muted)]" />
              </button>
            {:else}
              <!-- Book / Acquisition Entry -->
              <article
                class="flex flex-col gap-3.5 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 shadow-[var(--ui-shadow)] sm:flex-row"
              >
                {#if entry.thumbnailUrl}
                  <img
                    src={thumbnailSrc(entry.thumbnailUrl)}
                    alt={entry.title}
                    loading="lazy"
                    class="h-32 w-22 shrink-0 self-start rounded-lg bg-[var(--ui-surface-elevated)] object-cover"
                  />
                {:else}
                  <div
                    class="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-surface-elevated)] text-[var(--ui-text-muted)]"
                  >
                    <Icon name="book-open" class="h-6 w-6" />
                  </div>
                {/if}

                <div class="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div>
                    <h3 class="text-base font-semibold leading-snug text-[var(--ui-text)]">
                      {entry.title}
                    </h3>
                    {#if entry.authors.length > 0}
                      <p class="mt-0.5 text-xs text-[var(--ui-text-muted)]">
                        {entry.authors.join(', ')}
                      </p>
                    {/if}
                    {#if entry.summary}
                      <p class="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--ui-text-muted)]">
                        {entry.summary}
                      </p>
                    {/if}
                  </div>

                  <!-- Format Download Buttons -->
                  <div class="flex flex-wrap items-center gap-2">
                    {#each entry.acquisitions as acq (acq.href)}
                      {@const isBusy = downloadingHref === acq.href}
                      {@const savedId = savedBookIdsByHref[acq.href]}

                      {#if acq.supported}
                        <div class="flex flex-wrap items-center gap-1.5">
                          {#if savedId}
                            <button
                              type="button"
                              onclick={() => onOpenBook(savedId)}
                              class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-medium text-white transition hover:bg-emerald-700"
                            >
                              <Icon name="book-open" class="h-3.5 w-3.5" />
                              <span>{t('opds.openBook')} ({acq.formatLabel})</span>
                            </button>
                          {:else}
                            <button
                              type="button"
                              disabled={downloadingHref !== null}
                              onclick={() => void handleDownload(entry, acq, 'library')}
                              class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--ui-accent)] px-3 text-xs font-medium text-white transition hover:bg-[var(--ui-accent-hover)] disabled:opacity-50"
                            >
                              {#if isBusy}
                                <Icon name="loader" class="h-3.5 w-3.5 animate-spin" />
                                <span>
                                  {t('opds.downloading', { percent: downloadProgressLabel })}
                                </span>
                              {:else}
                                <Icon name="library" class="h-3.5 w-3.5" />
                                <span>{t('opds.addToLibrary')} ({acq.formatLabel})</span>
                              {/if}
                            </button>
                          {/if}

                          <button
                            type="button"
                            disabled={downloadingHref !== null}
                            onclick={() => void handleDownload(entry, acq, 'device')}
                            title={t('opds.saveToDevice')}
                            class="inline-flex h-9 items-center gap-1 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] px-2.5 text-xs font-medium text-[var(--ui-text)] transition hover:border-[var(--ui-accent)] disabled:opacity-50"
                          >
                            <Icon name="download" class="h-3.5 w-3.5" />
                            <span>{t('opds.saveToDevice')}</span>
                          </button>
                        </div>
                      {:else}
                        <button
                          type="button"
                          disabled={downloadingHref !== null}
                          onclick={() => void handleDownload(entry, acq, 'device')}
                          class="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--ui-border)] px-2.5 text-[11px] text-[var(--ui-text-muted)] transition hover:border-[var(--ui-accent)]"
                        >
                          <Icon name="download" class="h-3 w-3" />
                          <span>{acq.formatLabel}</span>
                        </button>
                      {/if}
                    {/each}
                  </div>
                </div>
              </article>
            {/if}
          {/each}
        </div>

        <!-- Feed Pagination -->
        {#if feed.prevUrl || feed.nextUrl}
          <div class="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={!feed.prevUrl}
              onclick={() => {
                if (activeCatalog && feed?.prevUrl) {
                  void loadFeed(feed.prevUrl, activeCatalog, false);
                }
              }}
              class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-2 text-sm font-medium disabled:opacity-40"
            >
              {t('opds.prevPage')}
            </button>
            <button
              type="button"
              disabled={!feed.nextUrl}
              onclick={() => {
                if (activeCatalog && feed?.nextUrl) {
                  void loadFeed(feed.nextUrl, activeCatalog, false);
                }
              }}
              class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-2 text-sm font-medium disabled:opacity-40"
            >
              {t('opds.nextPage')}
            </button>
          </div>
        {/if}
      {/if}
    {/if}
  {/if}
</section>

<AddCatalogDialog
  open={dialogOpen}
  editing={editingCatalog}
  onClose={() => {
    dialogOpen = false;
    editingCatalog = null;
  }}
  onSave={(data) => void handleSaveCatalog(data)}
/>
