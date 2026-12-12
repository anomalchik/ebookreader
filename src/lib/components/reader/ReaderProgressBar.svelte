<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';

  interface Props {
    currentPage: number;
    totalPages: number;
    globalRatio: number;
    chapterTitle: string;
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
    chapterTitle,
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
  <div class="safe-bottom pointer-events-none fixed right-0 bottom-0 left-0 z-20 px-3 pb-1">
    <div class="mx-auto max-w-3xl space-y-0.5">
      <div class="flex items-center justify-between text-[10px] leading-tight text-[var(--page-muted)]">
        <span class="truncate pr-3">{chapterTitle}</span>
        <span class="shrink-0 tabular-nums">
          {t('reader.pageOf', { current: currentPage, total: totalPages })} • {displayedPercent}%
        </span>
      </div>
      <div class="h-[2px] w-full overflow-hidden rounded-full bg-[var(--page-muted)]/20">
        <div
          class="h-full bg-[var(--page-accent)]/70 transition-all duration-200"
          style="width: {displayedPercent}%"
        ></div>
      </div>
    </div>
  </div>
{:else}
  <!-- Compact Interactive Bottom Toolbar -->
  <footer
    class="safe-bottom fixed right-0 bottom-0 left-0 z-30 border-t border-[var(--ui-border)] bg-[var(--ui-surface)]/95 text-[var(--ui-text)] backdrop-blur"
  >
    <div class="mx-auto max-w-3xl px-3 py-1.5 sm:px-4">
      <div class="flex items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onclick={onPrev}
          disabled={!canPrev}
          aria-label={t('reader.prevPage')}
          title={t('reader.prevPage')}
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)] transition hover:border-[var(--ui-accent)] disabled:opacity-35"
        >
          <Icon name="chevron-left" class="h-4 w-4" />
        </button>

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <div class="flex items-center justify-between gap-2 text-[11px] leading-none text-[var(--ui-text-muted)]">
            <span class="truncate font-medium text-[var(--ui-text)]">{chapterTitle}</span>
            <span class="shrink-0 tabular-nums">
              {t('reader.pageOf', { current: displayedPage, total: totalPages })} ({displayedPercent}%)
            </span>
          </div>
          <input
            type="range"
            min="1"
            max={Math.max(1, totalPages)}
            step="1"
            value={displayedPage}
            oninput={handleScrubInput}
            onchange={handleScrubCommit}
            aria-label={t('reader.pageOf', { current: displayedPage, total: totalPages })}
            class="h-1.5 w-full cursor-pointer accent-[var(--ui-accent)]"
          />
        </div>

        <button
          type="button"
          onclick={onNext}
          disabled={!canNext}
          aria-label={t('reader.nextPage')}
          title={t('reader.nextPage')}
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] text-[var(--ui-text)] transition hover:border-[var(--ui-accent)] disabled:opacity-35"
        >
          <Icon name="chevron-right" class="h-4 w-4" />
        </button>
      </div>
    </div>
  </footer>
{/if}
