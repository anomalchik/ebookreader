<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';

  interface Props {
    currentPage: number;
    totalPages: number;
    globalRatio: number;
    toolbarVisible: boolean;
    canPrev: boolean;
    canNext: boolean;
    onPrev: () => void;
    onNext: () => void;
    onSeekPage: (targetPage: number) => void;
  }

  let {
    currentPage,
    totalPages,
    globalRatio,
    toolbarVisible,
    canPrev,
    canNext,
    onPrev,
    onNext,
    onSeekPage,
  }: Props = $props();

  let scrubbingPage = $state<number | null>(null);

  const displayedPage = $derived(scrubbingPage ?? currentPage);
  const displayedPercent = $derived(
    totalPages <= 1
      ? Math.round(globalRatio * 100)
      : Math.min(100, Math.max(0, Math.round(((displayedPage - 1) / (totalPages - 1)) * 100))),
  );

  function handleScrubInput(event: Event) {
    const val = Number((event.currentTarget as HTMLInputElement).value);
    scrubbingPage = val;
  }

  function handleScrubCommit(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const val = Number(input.value);
    scrubbingPage = null;
    input.blur();
    onSeekPage(val);
  }
</script>

<!-- Subtle always-visible bottom reading status strip -->
{#if !toolbarVisible}
  <div class="pointer-events-none fixed right-0 bottom-0 left-0 z-20">
    <!-- Soft fade so scrolled text never shows half-clipped glyph tops -->
    <div
      class="h-4 w-full"
      style="background: linear-gradient(to bottom, transparent, var(--page-bg));"
    ></div>
    <div class="safe-bottom bg-[var(--page-bg)] px-4">
      <div class="mx-auto max-w-3xl space-y-1 py-2.5">
        <div
          class="flex items-center justify-end text-[10px] leading-none text-[var(--page-muted)] tabular-nums"
        >
          <span>
            {t('reader.pageOf', { current: currentPage, total: totalPages })} • {displayedPercent}%
          </span>
        </div>
        <div class="h-[2px] w-full overflow-hidden rounded-full bg-[var(--page-muted)]/20">
          {#if displayedPercent > 0}
            <div
              class="h-full bg-[var(--page-accent)]/70 transition-all duration-200"
              style="width: {displayedPercent}%"
            ></div>
          {/if}
        </div>
      </div>
    </div>
  </div>
{:else}
  <!-- Compact Single-Row Interactive Bottom Toolbar -->
  <footer
    class="safe-bottom fixed right-0 bottom-0 left-0 z-30 border-t border-[var(--page-chrome-border)] bg-[var(--page-chrome-bg)] text-[var(--page-text)]"
  >
    <div class="mx-auto max-w-3xl px-3 py-1.5 sm:px-4">
      <div class="flex items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onclick={onPrev}
          disabled={!canPrev}
          aria-label={t('reader.prevPage')}
          title={t('reader.prevPage')}
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)] transition hover:border-[var(--page-accent)] disabled:opacity-35"
        >
          <Icon name="chevron-left" class="h-4 w-4" />
        </button>

        <input
          type="range"
          min="1"
          max={Math.max(1, totalPages)}
          step="1"
          value={displayedPage}
          oninput={handleScrubInput}
          onchange={handleScrubCommit}
          aria-label={t('reader.pageOf', { current: displayedPage, total: totalPages })}
          class="reader-range flex-1 cursor-pointer"
        />

        <span class="shrink-0 text-[11px] text-[var(--page-muted)] tabular-nums">
          {displayedPage}/{totalPages} · {displayedPercent}%
        </span>

        <button
          type="button"
          onclick={onNext}
          disabled={!canNext}
          aria-label={t('reader.nextPage')}
          title={t('reader.nextPage')}
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--page-chrome-border)] bg-[var(--page-chrome-surface)] text-[var(--page-text)] transition hover:border-[var(--page-accent)] disabled:opacity-35"
        >
          <Icon name="chevron-right" class="h-4 w-4" />
        </button>
      </div>
    </div>
  </footer>
{/if}
