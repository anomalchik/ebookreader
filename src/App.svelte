<script lang="ts">
  import { onMount } from 'svelte';
  import LibraryView from '$lib/components/library/LibraryView.svelte';
  import PwaUpdateBanner from '$lib/components/PwaUpdateBanner.svelte';
  import Icon from '$lib/components/ui/Icon.svelte';
  import { getLocale, t, toggleLocale } from '$lib/i18n/index.svelte';
  import { settingsStore } from '$lib/storage/settingsStore.svelte';

  type RouteState =
    | { name: 'library' }
    | { name: 'opds' }
    | { name: 'read'; bookId: string };

  function parseRoute(): RouteState {
    if (typeof window === 'undefined') return { name: 'library' };
    const hash = window.location.hash.replace(/^#\/?/, '');
    if (hash.startsWith('read/')) {
      const bookId = decodeURIComponent(hash.slice('read/'.length));
      if (bookId) return { name: 'read', bookId };
    }
    if (hash.startsWith('opds')) return { name: 'opds' };
    return { name: 'library' };
  }

  let route = $state<RouteState>(parseRoute());
  let pushedReaderFromApp = false;

  const loadReader = () => import('$lib/components/reader/ReaderView.svelte');
  const loadOpds = () => import('$lib/components/opds/OpdsView.svelte');

  function navigateLibrary() {
    route = { name: 'library' };
    if (typeof window !== 'undefined' && window.location.hash !== '#/') {
      window.history.replaceState(null, '', '#/');
    }
  }

  function navigateOpds() {
    route = { name: 'opds' };
    if (typeof window !== 'undefined' && window.location.hash !== '#/opds') {
      window.history.replaceState(null, '', '#/opds');
    }
  }

  function navigateRead(bookId: string) {
    route = { name: 'read', bookId };
    if (typeof window !== 'undefined') {
      const targetHash = `#/read/${encodeURIComponent(bookId)}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState({ reader: true }, '', targetHash);
        pushedReaderFromApp = true;
      }
    }
  }

  function navigateBackFromReader() {
    if (typeof window !== 'undefined' && pushedReaderFromApp) {
      pushedReaderFromApp = false;
      window.history.back();
      return;
    }
    route = { name: 'library' };
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#/');
    }
  }

  onMount(() => {
    const syncRoute = () => {
      const next = parseRoute();
      if (next.name !== 'read') {
        pushedReaderFromApp = false;
      }
      route = next;
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  });
</script>

{#if route.name === 'read'}
  {#await loadReader()}
    <div class="flex h-dvh items-center justify-center bg-[var(--ui-bg)] text-[var(--ui-text-muted)]">
      <Icon name="loader" class="h-7 w-7 animate-spin" />
    </div>
  {:then { default: ReaderView }}
    <ReaderView bookId={route.bookId} onBack={navigateBackFromReader} />
  {/await}
{:else}
  <div class="flex min-h-dvh flex-col bg-[var(--ui-bg)] text-[var(--ui-text)]">
    <!-- Desktop / Mobile Top Header -->
    <header
      class="safe-top sticky top-0 z-30 border-b border-[var(--ui-border)] bg-[var(--ui-surface)]"
    >
      <div class="safe-x mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <button
          type="button"
          onclick={navigateLibrary}
          class="flex items-center gap-2.5 text-left"
        >
          <div
            class="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--ui-accent)] text-[var(--ui-on-accent)] shadow-xs"
          >
            <Icon name="book-open" class="h-5 w-5" />
          </div>
          <div class="leading-tight">
            <div class="text-base font-bold tracking-tight">{t('app.name')}</div>
            <div class="hidden text-xs text-[var(--ui-text-muted)] sm:block">
              {t('app.tagline')}
            </div>
          </div>
        </button>

        <!-- Desktop Navigation (Material 3 Expressive pills) -->
        <nav aria-label={t('nav.mainAria')} class="hidden items-center gap-1.5 md:flex">
          <button
            type="button"
            onclick={navigateLibrary}
            class="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition {route.name ===
            'library'
              ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
              : 'text-[var(--ui-text-muted)] hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]'}"
          >
            <Icon name="library" class="h-4 w-4" />
            <span>{t('nav.library')}</span>
          </button>

          <button
            type="button"
            onclick={navigateOpds}
            class="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition {route.name ===
            'opds'
              ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
              : 'text-[var(--ui-text-muted)] hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]'}"
          >
            <Icon name="globe" class="h-4 w-4" />
            <span>{t('nav.opds')}</span>
          </button>
        </nav>

        <!-- Language + UI Theme Controls -->
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={toggleLocale}
            aria-label={t('lang.switch')}
            title={t('lang.switch')}
            class="flex h-10 items-center gap-1.5 rounded-full border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] px-3 text-xs font-semibold uppercase text-[var(--ui-text)] transition hover:border-[var(--ui-accent)]"
          >
            <Icon name="languages" class="h-4 w-4 text-[var(--ui-text-muted)]" />
            <span>{getLocale()}</span>
          </button>

          <button
            type="button"
            onclick={() => settingsStore.toggleUiTheme()}
            aria-label={settingsStore.state.uiTheme === 'dark'
              ? t('theme.toggleToLight')
              : t('theme.toggleToDark')}
            title={settingsStore.state.uiTheme === 'dark'
              ? t('theme.toggleToLight')
              : t('theme.toggleToDark')}
            class="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)] transition hover:border-[var(--ui-accent)]"
          >
            {#if settingsStore.state.uiTheme === 'dark'}
              <Icon name="sun" class="h-5 w-5" />
            {:else}
              <Icon name="moon" class="h-5 w-5" />
            {/if}
          </button>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="safe-x mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-18 md:pb-10">
      {#if route.name === 'library'}
        <LibraryView onOpenBook={navigateRead} />
      {:else}
        {#await loadOpds()}
          <div class="flex justify-center py-20 text-[var(--ui-text-muted)]">
            <Icon name="loader" class="h-6 w-6 animate-spin" />
          </div>
        {:then { default: OpdsView }}
          <OpdsView onOpenBook={navigateRead} />
        {/await}
      {/if}
    </main>

    <!-- Mobile Bottom Navigation -->
    <nav
      aria-label={t('nav.mobileAria')}
      class="safe-bottom fixed right-0 bottom-0 left-0 z-30 border-t border-[var(--ui-border)] bg-[var(--ui-surface)] md:hidden"
    >
      <div class="grid h-12 grid-cols-2 px-3 py-1.5 gap-2">
        <button
          type="button"
          onclick={navigateLibrary}
          class="flex items-center justify-center gap-2 rounded-full text-xs font-semibold transition {route.name ===
          'library'
            ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
            : 'text-[var(--ui-text-muted)]'}"
        >
          <Icon name="library" class="h-4 w-4" />
          <span>{t('nav.library')}</span>
        </button>

        <button
          type="button"
          onclick={navigateOpds}
          class="flex items-center justify-center gap-2 rounded-full text-xs font-semibold transition {route.name ===
          'opds'
            ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
            : 'text-[var(--ui-text-muted)]'}"
        >
          <Icon name="globe" class="h-4 w-4" />
          <span>{t('nav.opds')}</span>
        </button>
      </div>
    </nav>
  </div>
{/if}

<PwaUpdateBanner />
