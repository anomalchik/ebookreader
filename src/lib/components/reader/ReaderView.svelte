<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Icon from '$lib/components/ui/Icon.svelte';
  import { createLocator, type BookLocator } from '$lib/core/book/locator';
  import type { ChapterContent, ParsedBook, TocItem } from '$lib/core/book/types';
  import { hyphenateHtml } from '$lib/core/hyphenation/hyphenator';
  import { t } from '$lib/i18n/index.svelte';
  import { fullscreenStore } from '$lib/reader/fullscreen.svelte';
  import {
    classifyEdgeTapZone,
    detectHorizontalSwipe,
    detectWheelPageDirection,
    isSystemEdgeGesture,
  } from '$lib/reader/inputController';
  import {
    BookPageEstimator,
    buildPageLocatorMap,
    extractExcerptAtLocator,
    findPageIndexForElement,
    findPageIndexForLocator,
    findVisibleBlockScroll,
    type BookPageMetrics,
  } from '$lib/reader/paginationEngine';
  import { WakeLockController } from '$lib/reader/wakeLock';
  import { openStoredBook } from '$lib/storage/bookRepository';
  import {
    addBookmark,
    deleteBookmark,
    getProgress,
    listBookmarks,
    saveProgress,
    updateBookmarkNote,
  } from '$lib/storage/progressRepository';
  import {
    applyThemeToDocument,
    settingsStore,
    type FontFamily,
  } from '$lib/storage/settingsStore.svelte';
  import type { BookmarkRecord } from '$lib/storage/types';
  import AppearanceSheet from './AppearanceSheet.svelte';
  import BookmarksDrawer from './BookmarksDrawer.svelte';
  import FootnotePopover from './FootnotePopover.svelte';
  import ReaderProgressBar from './ReaderProgressBar.svelte';
  import TocDrawer from './TocDrawer.svelte';

  interface Props {
    bookId: string;
    onBack: () => void;
  }

  let { bookId, onBack }: Props = $props();

  const COLUMN_GAP = 40;
  const MAX_READABLE_WIDTH = 780;

  let book = $state<ParsedBook | null>(null);
  let chapter = $state<ChapterContent | null>(null);
  let currentChapterIndex = $state(0);
  let chapterPageIndex = $state(0);
  let chapterPageCount = $state(1);

  let loading = $state(true);
  let error = $state<string | null>(null);
  let toolbarVisible = $state(true);

  let appearanceOpen = $state(false);
  let tocOpen = $state(false);
  let bookmarksOpen = $state(false);
  let activeFootnoteHtml = $state<string | null>(null);
  let returnLocator = $state<BookLocator | null>(null);
  let toastMessage = $state<string | null>(null);

  let bookmarks = $state<BookmarkRecord[]>([]);

  let viewportEl: HTMLDivElement | undefined = $state();
  let pageFrameEl: HTMLDivElement | undefined = $state();
  let contentEl: HTMLElement | undefined = $state();
  let scrollEl: HTMLDivElement | undefined = $state();

  let pageWidth = $state(600);
  let pageHeight = $state(700);

  let estimator = $state<BookPageEstimator | null>(null);
  let currentLocator = $state<BookLocator>(createLocator(0, 0, 0));
  let scrollRatioInChapter = $state(0);

  let metrics = $state<BookPageMetrics>({
    currentPage: 1,
    totalPages: 1,
    chapterPage: 1,
    chapterTotalPages: 1,
    globalRatio: 0,
  });

  // Touch swipe & instant tap tracking for mobile pagination (eliminates 300ms click delay)
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let touchStartTarget: EventTarget | null = null;
  let touchCancelled = false;
  let lastTouchHandledAt = 0;

  // Cached pageIndex -> exact BookLocator map for O(1) zero-reflow page flips
  let pageLocatorMap = new Map<number, BookLocator>();
  // Cached bookmarkId -> exact pageIndex in current chapter (prevents multi-page bookmark bleed)
  let bookmarkPageMap = $state<Map<string, number>>(new Map());

  // Desktop mouse wheel pagination cooldown
  let lastWheelFlipAt = 0;
  const WHEEL_COOLDOWN_MS = 260;

  // Screen Wake Lock controller
  let wakeLockCtrl: WakeLockController | null = null;

  // Memoized hyphenated chapter HTML cache
  const hyphenCache = new Map<string, string>();

  const renderedHtml = $derived.by(() => {
    if (!chapter) return '';
    if (!settingsStore.state.hyphenation) {
      return chapter.html;
    }
    const cacheKey = `${bookId}:${chapter.index}`;
    const cached = hyphenCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const processed = hyphenateHtml(chapter.html);
    hyphenCache.set(cacheKey, processed);
    return processed;
  });

  const scopedBookCss = $derived(chapter ? chapter.styles.join('\n') : '');

  function getFontFamilyCss(ff: FontFamily): string {
    switch (ff) {
      case 'sans':
        return "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      case 'mono':
        return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      case 'serif':
      default:
        return "Georgia, 'Palatino Linotype', 'Book Antiqua', 'Times New Roman', serif";
    }
  }

  const readerInlineStyle = $derived(
    `--reader-font-family: ${getFontFamilyCss(settingsStore.state.fontFamily)};` +
      `--reader-font-size: ${settingsStore.state.fontSize}px;` +
      `--reader-line-height: ${settingsStore.state.lineHeight};` +
      `--reader-paragraph-spacing: ${settingsStore.state.paragraphSpacing}em;` +
      `--reader-text-indent: ${settingsStore.state.textIndent}em;` +
      `--reader-text-align: ${settingsStore.state.textAlign};` +
      `--reader-max-img-height: ${Math.max(200, pageHeight - 24)}px;`,
  );

  const stride = $derived(pageWidth + COLUMN_GAP);
  const canPrev = $derived(
    settingsStore.state.readingMode === 'paginated'
      ? currentChapterIndex > 0 || chapterPageIndex > 0
      : currentChapterIndex > 0,
  );
  const canNext = $derived(
    !book
      ? false
      : settingsStore.state.readingMode === 'paginated'
        ? currentChapterIndex < book.chapters.length - 1 ||
          chapterPageIndex < chapterPageCount - 1
        : currentChapterIndex < book.chapters.length - 1,
  );

  function rebuildBookmarkPageMap() {
    const next = new Map<string, number>();
    if (
      settingsStore.state.readingMode === 'paginated' &&
      contentEl &&
      stride > 0 &&
      chapterPageCount > 0
    ) {
      const maxPage = Math.max(0, chapterPageCount - 1);
      for (const bm of bookmarks) {
        if (bm.locator.chapterIndex === currentChapterIndex) {
          next.set(bm.id, findPageIndexForLocator(contentEl, bm.locator, stride, maxPage));
        }
      }
    }
    bookmarkPageMap = next;
  }

  // Exact single-page bookmark match (never bleeds across adjacent pages)
  const currentPageBookmark = $derived.by(() => {
    if (settingsStore.state.readingMode === 'paginated') {
      return (
        bookmarks.find(
          (bm) =>
            bm.locator.chapterIndex === currentChapterIndex &&
            bookmarkPageMap.get(bm.id) === chapterPageIndex,
        ) ?? null
      );
    }
    return (
      bookmarks.find(
        (bm) =>
          bm.locator.chapterIndex === currentLocator.chapterIndex &&
          bm.locator.blockIndex === currentLocator.blockIndex,
      ) ?? null
    );
  });

  const bookmarkCountLabel = $derived(
    bookmarks.length > 99 ? '99+' : String(bookmarks.length),
  );

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  function showToast(msg: string) {
    toastMessage = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMessage = null;
    }, 2200);
  }

  // Apply horizontal page offset via native scrollLeft — ZERO style mutation on <article>
  function applyPaginatedOffset(pageIdx: number) {
    if (pageFrameEl) {
      pageFrameEl.scrollTop = 0;
      pageFrameEl.scrollLeft = pageIdx * stride;
    }
  }

  function handlePaginatedFrameScroll() {
    if (!pageFrameEl || settingsStore.state.readingMode !== 'paginated') return;
    if (pageFrameEl.scrollTop !== 0) {
      pageFrameEl.scrollTop = 0;
    }
    const expectedLeft = chapterPageIndex * stride;
    if (Math.abs(pageFrameEl.scrollLeft - expectedLeft) > 1) {
      pageFrameEl.scrollLeft = expectedLeft;
    }
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleSaveProgress(immediate = false) {
    if (!book || !chapter) return;
    const record = {
      bookId: book.id,
      locator: { ...currentLocator },
      globalRatio: metrics.globalRatio,
      currentPage: metrics.currentPage,
      totalPages: metrics.totalPages,
      chapterTitle: chapter.title,
      updatedAt: Date.now(),
    };

    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }

    if (immediate) {
      void saveProgress(record);
    } else {
      saveTimer = setTimeout(() => {
        saveTimer = null;
        void saveProgress(record);
      }, 400);
    }
  }

  function updateMetrics() {
    if (!estimator) return;
    if (settingsStore.state.readingMode === 'paginated') {
      metrics = estimator.getMetrics(currentChapterIndex, chapterPageIndex);
    } else {
      const approxChapterPages = estimator.getChapterPageCount(currentChapterIndex);
      const localPage = Math.min(
        approxChapterPages - 1,
        Math.round(scrollRatioInChapter * Math.max(0, approxChapterPages - 1)),
      );
      metrics = estimator.getMetrics(currentChapterIndex, localPage);
    }
  }

  function syncThemeColorMeta() {
    applyThemeToDocument(settingsStore.state.theme, toolbarVisible ? 'chrome' : 'page');
  }

  async function measureAndRestore(
    options: {
      locator?: BookLocator;
      anchorId?: string;
      goToLastPage?: boolean;
      targetPageRatio?: number;
      resetEstimator?: boolean;
    } = {},
  ) {
    await tick();
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));

    if (!book || !chapter) return;

    if (settingsStore.state.readingMode === 'paginated') {
      if (!viewportEl || !contentEl) return;

      const rect = viewportEl.getBoundingClientRect();
      const computed = getComputedStyle(viewportEl);
      const padTop = parseFloat(computed.paddingTop) || 0;
      const padBottom = parseFloat(computed.paddingBottom) || 0;
      const availableHeight = rect.height - padTop - padBottom;
      const horizontalMargin = settingsStore.state.marginX;
      const verticalMargin = settingsStore.state.marginY;
      const innerWidth = Math.max(
        220,
        Math.min(MAX_READABLE_WIDTH, rect.width - horizontalMargin * 2),
      );
      const innerHeight = Math.max(200, availableHeight - verticalMargin * 2);

      pageWidth = Math.floor(innerWidth);
      pageHeight = Math.floor(innerHeight);

      await tick();
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));

      if (!contentEl) return;
      const currentStride = pageWidth + COLUMN_GAP;
      const rawScrollWidth = Math.max(contentEl.scrollWidth, pageFrameEl?.scrollWidth ?? 0);
      const computedPages = Math.max(
        1,
        Math.round((rawScrollWidth + COLUMN_GAP) / Math.max(1, currentStride)),
      );
      chapterPageCount = computedPages;

      if (options.resetEstimator) {
        estimator?.resetMeasurements();
      }
      estimator?.recordChapterPages(currentChapterIndex, computedPages);

      let nextPage = chapterPageIndex;

      if (options.goToLastPage) {
        nextPage = computedPages - 1;
      } else if (options.targetPageRatio !== undefined) {
        nextPage = Math.round(options.targetPageRatio * Math.max(0, computedPages - 1));
      } else if (options.anchorId) {
        const anchorEl = contentEl.querySelector<HTMLElement>(
          `[id="${CSS.escape(options.anchorId)}"]`,
        );
        nextPage = anchorEl
          ? findPageIndexForElement(contentEl, anchorEl, currentStride, computedPages - 1)
          : 0;
      } else if (options.locator && options.locator.chapterIndex === currentChapterIndex) {
        nextPage = findPageIndexForLocator(
          contentEl,
          options.locator,
          currentStride,
          computedPages - 1,
        );
      }

      chapterPageIndex = Math.min(Math.max(0, nextPage), computedPages - 1);
      applyPaginatedOffset(chapterPageIndex);

      if (contentEl) {
        pageLocatorMap = buildPageLocatorMap(
          contentEl,
          currentStride,
          pageWidth,
          computedPages,
          currentChapterIndex,
        );
        currentLocator =
          pageLocatorMap.get(chapterPageIndex) ?? createLocator(currentChapterIndex, 0, 0);
        rebuildBookmarkPageMap();
      }
      updateMetrics();
      scheduleSaveProgress(false);
    } else {
      if (!scrollEl || !contentEl) return;
      const approxPages = Math.max(
        1,
        Math.ceil(contentEl.scrollHeight / Math.max(300, scrollEl.clientHeight)),
      );
      if (options.resetEstimator) {
        estimator?.resetMeasurements();
      }
      estimator?.recordChapterPages(currentChapterIndex, approxPages);

      if (options.anchorId) {
        const anchorEl = contentEl.querySelector<HTMLElement>(
          `[id="${CSS.escape(options.anchorId)}"]`,
        );
        if (anchorEl) {
          anchorEl.scrollIntoView({ block: 'start' });
        }
      } else if (options.targetPageRatio !== undefined) {
        const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
        scrollEl.scrollTop = Math.round(options.targetPageRatio * maxScroll);
      } else if (options.locator && options.locator.chapterIndex === currentChapterIndex) {
        const blockEl = contentEl.querySelector<HTMLElement>(
          `[data-block-index="${options.locator.blockIndex}"]`,
        );
        if (blockEl) {
          blockEl.scrollIntoView({ block: 'start' });
        } else {
          scrollEl.scrollTop = 0;
        }
      } else {
        scrollEl.scrollTop = 0;
      }

      const maxScroll = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
      scrollRatioInChapter = Math.min(1, Math.max(0, scrollEl.scrollTop / maxScroll));
      currentLocator = findVisibleBlockScroll(contentEl, scrollEl, currentChapterIndex);
      updateMetrics();
      scheduleSaveProgress(false);
    }
  }

  async function loadChapterAt(
    chapterIdx: number,
    opts: {
      locator?: BookLocator;
      anchorId?: string;
      goToLastPage?: boolean;
      targetPageRatio?: number;
    } = {},
  ) {
    if (!book || chapterIdx < 0 || chapterIdx >= book.chapters.length) return;
    currentChapterIndex = chapterIdx;
    chapterPageIndex = 0;
    if (pageFrameEl) pageFrameEl.scrollLeft = 0;
    const loaded = await book.loadChapter(chapterIdx);
    chapter = loaded;
    await measureAndRestore(opts);
  }

  async function goNextPage() {
    if (!book) return;
    if (settingsStore.state.readingMode === 'scroll') {
      if (currentChapterIndex < book.chapters.length - 1) {
        await loadChapterAt(currentChapterIndex + 1);
      }
      return;
    }

    if (chapterPageIndex < chapterPageCount - 1) {
      chapterPageIndex += 1;
      applyPaginatedOffset(chapterPageIndex);
      currentLocator = pageLocatorMap.get(chapterPageIndex) ?? currentLocator;
      updateMetrics();
      scheduleSaveProgress(false);
    } else if (currentChapterIndex < book.chapters.length - 1) {
      await loadChapterAt(currentChapterIndex + 1);
    }
  }

  async function goPrevPage() {
    if (!book) return;
    if (settingsStore.state.readingMode === 'scroll') {
      if (currentChapterIndex > 0) {
        await loadChapterAt(currentChapterIndex - 1);
      }
      return;
    }

    if (chapterPageIndex > 0) {
      chapterPageIndex -= 1;
      applyPaginatedOffset(chapterPageIndex);
      currentLocator =
        pageLocatorMap.get(chapterPageIndex) ?? createLocator(currentChapterIndex, 0, 0);
      updateMetrics();
      scheduleSaveProgress(false);
    } else if (currentChapterIndex > 0) {
      await loadChapterAt(currentChapterIndex - 1, { goToLastPage: true });
    }
  }

  async function seekGlobalPage(targetPage: number) {
    if (!estimator || !book) return;
    const target = estimator.resolveGlobalPage(targetPage);
    if (target.chapterIndex === currentChapterIndex) {
      await measureAndRestore({ targetPageRatio: target.chapterPageRatio });
    } else {
      await loadChapterAt(target.chapterIndex, { targetPageRatio: target.chapterPageRatio });
    }
  }

  async function handleTocSelect(item: TocItem) {
    returnLocator = { ...currentLocator };
    if (item.chapterIndex === currentChapterIndex) {
      await measureAndRestore({ anchorId: item.anchor });
    } else {
      await loadChapterAt(item.chapterIndex, { anchorId: item.anchor });
    }
  }

  async function refreshBookmarks() {
    bookmarks = await listBookmarks(bookId);
    rebuildBookmarkPageMap();
  }

  async function handleToggleBookmark() {
    if (!book || !chapter) return;

    if (currentPageBookmark) {
      await deleteBookmark(currentPageBookmark.id);
      await refreshBookmarks();
      showToast(t('reader.bookmarkRemoved'));
      return;
    }

    const excerpt = contentEl
      ? extractExcerptAtLocator(contentEl, currentLocator)
      : '';
    await addBookmark({
      bookId: book.id,
      locator: { ...currentLocator },
      chapterTitle: chapter.title,
      excerpt,
      globalRatio: metrics.globalRatio,
    });
    await refreshBookmarks();
    showToast(t('reader.bookmarkAdded'));
  }

  async function handleAddCurrentBookmarkFromDrawer() {
    if (!book || !chapter) return;
    const excerpt = contentEl
      ? extractExcerptAtLocator(contentEl, currentLocator)
      : '';
    await addBookmark({
      bookId: book.id,
      locator: { ...currentLocator },
      chapterTitle: chapter.title,
      excerpt,
      globalRatio: metrics.globalRatio,
    });
    await refreshBookmarks();
    showToast(t('reader.bookmarkAdded'));
  }

  async function handleJumpBookmark(bm: BookmarkRecord) {
    returnLocator = { ...currentLocator };
    if (bm.locator.chapterIndex === currentChapterIndex) {
      await measureAndRestore({ locator: bm.locator });
    } else {
      await loadChapterAt(bm.locator.chapterIndex, { locator: bm.locator });
    }
  }

  async function handleUpdateBookmarkNote(id: string, note: string) {
    await updateBookmarkNote(id, note);
    await refreshBookmarks();
  }

  async function handleDeleteBookmark(id: string) {
    await deleteBookmark(id);
    await refreshBookmarks();
  }

  async function handleJumpBack() {
    const prev = returnLocator;
    returnLocator = null;
    if (!prev) return;
    if (prev.chapterIndex === currentChapterIndex) {
      await measureAndRestore({ locator: prev });
    } else {
      await loadChapterAt(prev.chapterIndex, { locator: prev });
    }
  }

  let scrollRafId: number | null = null;
  function handleScroll() {
    if (scrollRafId !== null) return;
    scrollRafId = requestAnimationFrame(() => {
      scrollRafId = null;
      if (!scrollEl || !contentEl || settingsStore.state.readingMode !== 'scroll') return;
      const maxScroll = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
      scrollRatioInChapter = Math.min(1, Math.max(0, scrollEl.scrollTop / maxScroll));
      currentLocator = findVisibleBlockScroll(contentEl, scrollEl, currentChapterIndex);
      updateMetrics();
      scheduleSaveProgress(false);
    });
  }

  function handleTouchStart(event: TouchEvent) {
    if (event.touches.length !== 1) return;
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
    touchStartTime = performance.now();
    touchStartTarget = event.target;
    touchCancelled = false;
  }

  function handleTouchCancel() {
    touchCancelled = true;
  }

  function handleTouchEnd(event: TouchEvent) {
    if (touchCancelled) {
      touchCancelled = false;
      return;
    }
    if (settingsStore.state.readingMode !== 'paginated') return;
    if (event.changedTouches.length !== 1) return;

    const targetEl = touchStartTarget as HTMLElement | null;
    if (targetEl?.closest('a, button, input')) return;

    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) return;

    const endX = event.changedTouches[0].clientX;
    const endY = event.changedTouches[0].clientY;

    // Ignore swipes starting at the extreme screen bezel where Android/iOS OS back gestures begin
    const startedAtSystemEdge = isSystemEdgeGesture(touchStartX, window.innerWidth);
    if (!startedAtSystemEdge) {
      const swipe = detectHorizontalSwipe(touchStartX, touchStartY, endX, endY);
      if (swipe === 'left') {
        lastTouchHandledAt = performance.now();
        void goNextPage();
        return;
      }
      if (swipe === 'right') {
        lastTouchHandledAt = performance.now();
        void goPrevPage();
        return;
      }
    }

    // Instant edge-tap handling directly on touchend (0ms delay, no waiting for synthetic click)
    const elapsed = performance.now() - touchStartTime;
    const moved = Math.hypot(endX - touchStartX, endY - touchStartY);
    if (elapsed < 350 && moved < 14 && viewportEl) {
      lastTouchHandledAt = performance.now();
      const rect = viewportEl.getBoundingClientRect();
      const zone = classifyEdgeTapZone(endX, rect.left, rect.width, 0.28);
      if (zone === 'prev') {
        void goPrevPage();
      } else if (zone === 'next') {
        void goNextPage();
      } else {
        toolbarVisible = !toolbarVisible;
      }
    }
  }

  function handleWheel(event: WheelEvent) {
    if (settingsStore.state.readingMode !== 'paginated') return;
    if (event.ctrlKey || event.metaKey) return;
    if (appearanceOpen || tocOpen || bookmarksOpen || activeFootnoteHtml) return;

    const dir = detectWheelPageDirection(event.deltaX, event.deltaY);
    if (!dir) return;

    event.preventDefault();

    const now = performance.now();
    if (now - lastWheelFlipAt < WHEEL_COOLDOWN_MS) return;
    lastWheelFlipAt = now;

    if (dir === 'next') {
      void goNextPage();
    } else {
      void goPrevPage();
    }
  }

  function handleContentClick(event: MouseEvent) {
    // Skip synthetic click following an already-handled touch tap/swipe
    if (performance.now() - lastTouchHandledAt < 450) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (!target) return;

    // 1. Handle footnote popups & internal links
    const link = target.closest<HTMLAnchorElement>('a');
    if (link) {
      const noteId = link.dataset.noteId;
      if (noteId && book && book.notes[noteId]) {
        event.preventDefault();
        event.stopPropagation();
        activeFootnoteHtml = book.notes[noteId];
        return;
      }

      const targetChapterAttr = link.dataset.internalChapter;
      const targetAnchor = link.dataset.internalAnchor;

      if (targetChapterAttr !== undefined || targetAnchor) {
        event.preventDefault();
        event.stopPropagation();

        // Check if targetAnchor directly matches a note in book.notes
        if (targetAnchor && book && book.notes[targetAnchor]) {
          activeFootnoteHtml = book.notes[targetAnchor];
          return;
        }

        // Save current position for quick Jump-Back snackbar
        returnLocator = { ...currentLocator };

        if (targetChapterAttr !== undefined) {
          const chIdx = Number(targetChapterAttr);
          if (Number.isFinite(chIdx)) {
            if (chIdx === currentChapterIndex && targetAnchor) {
              void measureAndRestore({ anchorId: targetAnchor });
            } else {
              void loadChapterAt(chIdx, { anchorId: targetAnchor });
            }
          }
        } else if (targetAnchor && book) {
          const resolved = book.resolveAnchor(targetAnchor);
          if (resolved) {
            if (resolved.chapterIndex === currentChapterIndex) {
              void measureAndRestore({ anchorId: resolved.anchor });
            } else {
              void loadChapterAt(resolved.chapterIndex, { anchorId: resolved.anchor });
            }
          }
        }
        return;
      }
      return;
    }

    // 2. Do not flip pages or toggle HUD while selecting text
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) return;

    // 3. Mobile / touch screen edge tap zones in paginated mode
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768);

    if (settingsStore.state.readingMode === 'paginated' && isCoarsePointer && viewportEl) {
      const rect = viewportEl.getBoundingClientRect();
      const zone = classifyEdgeTapZone(event.clientX, rect.left, rect.width, 0.28);
      if (zone === 'prev') {
        void goPrevPage();
        return;
      }
      if (zone === 'next') {
        void goNextPage();
        return;
      }
    }

    toolbarVisible = !toolbarVisible;
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (activeFootnoteHtml) {
      if (event.key === 'Escape') activeFootnoteHtml = null;
      return;
    }
    if (appearanceOpen || tocOpen || bookmarksOpen) {
      if (event.key === 'Escape') {
        appearanceOpen = false;
        tocOpen = false;
        bookmarksOpen = false;
      }
      return;
    }

    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    switch (event.key) {
      case 'ArrowRight':
      case 'PageDown':
        event.preventDefault();
        void goNextPage();
        break;
      case 'ArrowLeft':
      case 'PageUp':
        event.preventDefault();
        void goPrevPage();
        break;
      case 'Home':
        event.preventDefault();
        if (settingsStore.state.readingMode === 'paginated') {
          void measureAndRestore({ targetPageRatio: 0 });
        } else if (scrollEl) {
          scrollEl.scrollTo({ top: 0, behavior: 'smooth' });
        }
        break;
      case 'End':
        event.preventDefault();
        if (settingsStore.state.readingMode === 'paginated') {
          void measureAndRestore({ goToLastPage: true });
        } else if (scrollEl) {
          scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: 'smooth' });
        }
        break;
      case ' ':
        if (settingsStore.state.readingMode === 'paginated') {
          event.preventDefault();
          if (event.shiftKey) {
            void goPrevPage();
          } else {
            void goNextPage();
          }
        }
        break;
      case 'b':
      case 'B':
      case 'и':
      case 'И':
        event.preventDefault();
        void handleToggleBookmark();
        break;
      case 't':
      case 'T':
      case 'е':
      case 'Е':
        event.preventDefault();
        tocOpen = true;
        break;
      case 'f':
      case 'F':
      case 'а':
      case 'А':
        if (fullscreenStore.supported) {
          event.preventDefault();
          void fullscreenStore.toggle();
        }
        break;
      case 'Escape':
        toolbarVisible = !toolbarVisible;
        break;
    }
  }

  // Open book, restore progress, and load bookmarks
  $effect(() => {
    let cancelled = false;
    let activeBook: ParsedBook | null = null;
    loading = true;
    error = null;
    book = null;
    chapter = null;
    returnLocator = null;
    activeFootnoteHtml = null;
    hyphenCache.clear();

    Promise.all([openStoredBook(bookId), getProgress(bookId), listBookmarks(bookId)])
      .then(async ([parsed, saved, loadedBookmarks]) => {
        if (cancelled) {
          parsed.dispose();
          return;
        }
        activeBook = parsed;
        book = parsed;
        bookmarks = loadedBookmarks;
        estimator = new BookPageEstimator(parsed.chapters);

        const initialChapter = saved
          ? Math.min(Math.max(0, saved.locator.chapterIndex), parsed.chapters.length - 1)
          : 0;
        const initialLocator = saved?.locator ?? createLocator(initialChapter, 0, 0);

        currentChapterIndex = initialChapter;
        currentLocator = initialLocator;
        chapter = await parsed.loadChapter(initialChapter);

        if (!cancelled) {
          loading = false;
          await measureAndRestore({ locator: initialLocator });
          syncThemeColorMeta();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          error = err instanceof Error ? err.message : t('reader.loadError');
          loading = false;
        }
      });

    return () => {
      cancelled = true;
      scheduleSaveProgress(true);
      activeBook?.dispose();
    };
  });

  // Re-paginate ONLY when typography, margins, hyphenation, or reading mode change (debounced for smooth sliders)
  let repaginateTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    const _deps = [
      settingsStore.state.readingMode,
      settingsStore.state.fontFamily,
      settingsStore.state.fontSize,
      settingsStore.state.lineHeight,
      settingsStore.state.paragraphSpacing,
      settingsStore.state.textIndent,
      settingsStore.state.marginX,
      settingsStore.state.marginY,
      settingsStore.state.textAlign,
      settingsStore.state.hyphenation,
    ];
    void _deps;

    untrack(() => {
      if (!loading && book && chapter) {
        if (repaginateTimer) clearTimeout(repaginateTimer);
        repaginateTimer = setTimeout(() => {
          repaginateTimer = null;
          const savedLoc = { ...currentLocator };
          void measureAndRestore({ locator: savedLoc, resetEstimator: true });
        }, 70);
      }
    });
  });

  // Sync system status bar & navbar color immediately on theme/toolbar change
  $effect(() => {
    applyThemeToDocument(settingsStore.state.theme, toolbarVisible ? 'chrome' : 'page');
  });

  // Sync Screen Wake Lock with setting
  $effect(() => {
    const enabled = settingsStore.state.wakeLock;
    if (wakeLockCtrl) {
      void wakeLockCtrl.setEnabled(enabled);
    }
  });

  // Attach ResizeObserver whenever the paginated viewport mounts
  $effect(() => {
    const el = viewportEl;
    if (!el) return;
    let firstCallback = true;
    const observer = new ResizeObserver(() => {
      if (firstCallback) {
        firstCallback = false;
        return;
      }
      untrack(() => {
        if (!loading && book && chapter) {
          const savedLoc = { ...currentLocator };
          void measureAndRestore({ locator: savedLoc, resetEstimator: true });
        }
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  });

  onMount(() => {
    wakeLockCtrl = new WakeLockController();
    void wakeLockCtrl.setEnabled(settingsStore.state.wakeLock);

    const onPageHide = () => scheduleSaveProgress(true);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onPageHide);

    return () => {
      wakeLockCtrl?.dispose();
      wakeLockCtrl = null;
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onPageHide);
      applyThemeToDocument(settingsStore.state.theme, 'chrome');
    };
  });
</script>

<svelte:window onkeydown={handleKeyDown} />

<svelte:head>
  {#if scopedBookCss}
    {@html `<style>${scopedBookCss}</style>`}
  {/if}
</svelte:head>

<div
  class="fixed inset-0 flex flex-col overflow-hidden overscroll-none bg-[var(--page-bg)] text-[var(--page-text)] select-text"
>
  <!-- Top Reader Toolbar -->
  {#if toolbarVisible}
    <header
      class="safe-top fixed top-0 right-0 left-0 z-30 border-b border-[var(--page-chrome-border)] bg-[var(--page-chrome-bg)] text-[var(--page-text)]"
    >
      <div class="mx-auto flex h-14 max-w-4xl items-center justify-between gap-1.5 px-2.5 sm:px-4">
        <div class="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onclick={() => {
              scheduleSaveProgress(true);
              onBack();
            }}
            aria-label={t('reader.backToLibrary')}
            class="inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium transition hover:bg-[var(--page-chrome-surface)] sm:px-2.5"
          >
            <Icon name="arrow-left" class="h-4 w-4" />
            <span class="hidden sm:inline">{t('reader.backToLibrary')}</span>
          </button>

          <!-- Table of Contents -->
          <button
            type="button"
            onclick={() => (tocOpen = true)}
            aria-label={t('reader.toc')}
            title={t('reader.toc')}
            class="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--page-text)] transition hover:bg-[var(--page-chrome-surface)]"
          >
            <Icon name="list" class="h-5 w-5" />
          </button>
        </div>

        <div class="min-w-0 flex-1 text-center">
          <div class="truncate text-sm font-semibold">
            {book?.metadata.title ?? t('app.name')}
          </div>
          {#if chapter}
            <div class="truncate text-[11px] text-[var(--page-muted)]">
              {chapter.title}
            </div>
          {/if}
        </div>

        <div class="flex shrink-0 items-center gap-0.5">
          <!-- Bookmarks (Count inside Bookmark Icon, 0..99 / 99+) -->
          <button
            type="button"
            onclick={() => (bookmarksOpen = true)}
            aria-label="{t('reader.bookmarks')} ({bookmarkCountLabel})"
            title={t('reader.bookmarks')}
            class="flex h-10 w-10 items-center justify-center rounded-xl transition hover:bg-[var(--page-chrome-surface)] {currentPageBookmark
              ? 'text-[var(--page-accent)]'
              : 'text-[var(--page-text)]'}"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 28 28"
              class="h-7 w-7"
              aria-hidden="true"
            >
              <path
                d="M5.5 3.5h17a2 2 0 0 1 2 2v19.2a.8.8 0 0 1-1.23.67L14 19.6l-9.27 5.77a.8.8 0 0 1-1.23-.67V5.5a2 2 0 0 1 2-2Z"
                fill={currentPageBookmark ? 'currentColor' : 'none'}
                stroke="currentColor"
                stroke-width="1.9"
                stroke-linejoin="round"
              />
              <text
                x="14"
                y="13.8"
                text-anchor="middle"
                dominant-baseline="central"
                font-size={bookmarkCountLabel.length >= 3 ? '7.4' : '9.2'}
                font-weight="700"
                font-family="system-ui, -apple-system, sans-serif"
                fill={currentPageBookmark ? 'var(--page-on-accent)' : 'currentColor'}
              >
                {bookmarkCountLabel}
              </text>
            </svg>
          </button>

          <!-- Fullscreen Toggle -->
          {#if fullscreenStore.supported}
            <button
              type="button"
              onclick={() => void fullscreenStore.toggle()}
              aria-label={fullscreenStore.active ? t('fullscreen.exit') : t('fullscreen.enter')}
              title={fullscreenStore.active ? t('fullscreen.exit') : t('fullscreen.enter')}
              class="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--page-text)] transition hover:bg-[var(--page-chrome-surface)]"
            >
              <Icon name={fullscreenStore.active ? 'minimize' : 'maximize'} class="h-5 w-5" />
            </button>
          {/if}

          <!-- Appearance / Typography Settings -->
          <button
            type="button"
            onclick={() => (appearanceOpen = true)}
            aria-label={t('reader.appearance')}
            title={t('reader.appearance')}
            class="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--page-text)] transition hover:bg-[var(--page-chrome-surface)]"
          >
            <Icon name="sliders" class="h-5 w-5" />
          </button>
        </div>
      </div>
    </header>
  {/if}

  <!-- Reading Viewport -->
  {#if loading}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 text-[var(--page-muted)]">
      <Icon name="loader" class="h-7 w-7 animate-spin" />
      <span class="text-sm">{t('reader.loadingBook')}</span>
    </div>
  {:else if error}
    <div class="flex flex-1 items-center justify-center p-6">
      <div
        class="max-w-md rounded-2xl border border-[var(--ui-danger)]/40 bg-[var(--ui-danger)]/10 p-6 text-center text-sm text-[var(--ui-danger)]"
      >
        <p>{error}</p>
        <button
          type="button"
          onclick={onBack}
          class="mt-4 rounded-xl bg-[var(--ui-accent)] px-4 py-2 text-white"
        >
          {t('reader.backToLibrary')}
        </button>
      </div>
    </div>
  {:else if book && chapter}
    {#if settingsStore.state.readingMode === 'paginated'}
      <!-- Paginated Multi-Column Viewport -->
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        bind:this={viewportEl}
        onclick={handleContentClick}
        ontouchstart={handleTouchStart}
        ontouchcancel={handleTouchCancel}
        ontouchend={handleTouchEnd}
        onwheel={handleWheel}
        class="relative flex flex-1 touch-none items-center justify-center overflow-hidden overscroll-none pt-2 pb-12"
      >
        <!-- Desktop subtle edge hover controls -->
        {#if canPrev}
          <button
            type="button"
            onclick={(e) => {
              e.stopPropagation();
              void goPrevPage();
            }}
            aria-label={t('reader.prevPage')}
            class="absolute top-1/2 left-3 z-10 hidden h-12 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--page-muted)] opacity-0 transition hover:bg-[var(--page-muted)]/15 hover:text-[var(--page-text)] hover:opacity-100 focus-visible:opacity-100 md:flex"
          >
            <Icon name="chevron-left" class="h-6 w-6" />
          </button>
        {/if}

        <div
          bind:this={pageFrameEl}
          onscroll={handlePaginatedFrameScroll}
          class="overflow-hidden overscroll-none"
          style="width: {pageWidth}px; height: {pageHeight}px; contain: strict;"
        >
          <article
            bind:this={contentEl}
            class="reader-content h-full"
            style="{readerInlineStyle} column-width: {pageWidth}px; column-gap: {COLUMN_GAP}px; column-fill: auto; height: {pageHeight}px;"
          >
            {@html renderedHtml}
          </article>
        </div>

        {#if canNext}
          <button
            type="button"
            onclick={(e) => {
              e.stopPropagation();
              void goNextPage();
            }}
            aria-label={t('reader.nextPage')}
            class="absolute top-1/2 right-3 z-10 hidden h-12 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--page-muted)] opacity-0 transition hover:bg-[var(--page-muted)]/15 hover:text-[var(--page-text)] hover:opacity-100 focus-visible:opacity-100 md:flex"
          >
            <Icon name="chevron-right" class="h-6 w-6" />
          </button>
        {/if}
      </div>
    {:else}
      <!-- Continuous Scroll Viewport -->
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        bind:this={scrollEl}
        onscroll={handleScroll}
        onclick={handleContentClick}
        class="flex-1 overflow-y-auto scroll-smooth"
      >
        <div
          class="mx-auto max-w-[780px]"
          style="padding: {Math.max(64, settingsStore.state.marginY + 52)}px {settingsStore.state
            .marginX}px {Math.max(96, settingsStore.state.marginY + 72)}px;"
        >
          <article bind:this={contentEl} class="reader-content" style={readerInlineStyle}>
            {@html renderedHtml}
          </article>

          {#if book.chapters.length > 1}
            <div
              class="mt-10 flex items-center justify-between gap-3 border-t border-[var(--page-muted)]/25 pt-5"
            >
              <button
                type="button"
                disabled={currentChapterIndex === 0}
                onclick={(e) => {
                  e.stopPropagation();
                  void loadChapterAt(currentChapterIndex - 1);
                }}
                class="inline-flex items-center gap-1.5 rounded-xl border border-[var(--page-muted)]/30 px-4 py-2 text-sm text-[var(--page-text)] transition hover:border-[var(--page-accent)] disabled:opacity-35"
              >
                <Icon name="chevron-left" class="h-4 w-4" />
                <span>{t('reader.prevChapter')}</span>
              </button>
              <button
                type="button"
                disabled={currentChapterIndex >= book.chapters.length - 1}
                onclick={(e) => {
                  e.stopPropagation();
                  void loadChapterAt(currentChapterIndex + 1);
                }}
                class="inline-flex items-center gap-1.5 rounded-xl border border-[var(--page-muted)]/30 px-4 py-2 text-sm text-[var(--page-text)] transition hover:border-[var(--page-accent)] disabled:opacity-35"
              >
                <span>{t('reader.nextChapter')}</span>
                <Icon name="chevron-right" class="h-4 w-4" />
              </button>
            </div>
          {/if}
        </div>
      </div>
    {/if}

    <!-- Jump-Back Snackbar (after clicking internal anchor / TOC / bookmark) -->
    {#if returnLocator}
      <div class="fixed bottom-16 left-1/2 z-30 -translate-x-1/2">
        <button
          type="button"
          onclick={() => void handleJumpBack()}
          class="inline-flex items-center gap-2 rounded-full border border-[var(--page-chrome-border)] bg-[var(--page-chrome-bg)] px-4 py-2 text-xs font-medium text-[var(--page-text)] shadow-lg transition hover:border-[var(--page-accent)]"
        >
          <Icon name="undo" class="h-3.5 w-3.5 text-[var(--page-accent)]" />
          <span>{t('reader.jumpBack')}</span>
        </button>
      </div>
    {/if}

    <!-- Toast Notification -->
    {#if toastMessage}
      <div
        role="status"
        class="pointer-events-none fixed top-16 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[var(--page-chrome-bg)] px-4 py-1.5 text-xs font-medium text-[var(--page-text)] shadow-lg ring-1 ring-[var(--page-chrome-border)]"
      >
        {toastMessage}
      </div>
    {/if}

    <!-- Progress Bar & Page Count -->
    <ReaderProgressBar
      currentPage={metrics.currentPage}
      totalPages={metrics.totalPages}
      globalRatio={metrics.globalRatio}
      {toolbarVisible}
      {canPrev}
      {canNext}
      onPrev={() => void goPrevPage()}
      onNext={() => void goNextPage()}
      onSeekPage={(p) => void seekGlobalPage(p)}
    />
  {/if}

  <!-- Drawers & Popovers -->
  <TocDrawer
    open={tocOpen}
    items={book?.toc ?? []}
    {currentChapterIndex}
    onSelect={(item) => void handleTocSelect(item)}
    onClose={() => (tocOpen = false)}
  />

  <BookmarksDrawer
    open={bookmarksOpen}
    {bookmarks}
    onAddCurrent={() => void handleAddCurrentBookmarkFromDrawer()}
    onJump={(bm) => void handleJumpBookmark(bm)}
    onUpdateNote={(id, note) => void handleUpdateBookmarkNote(id, note)}
    onDelete={(id) => void handleDeleteBookmark(id)}
    onClose={() => (bookmarksOpen = false)}
  />

  <AppearanceSheet open={appearanceOpen} onClose={() => (appearanceOpen = false)} />

  <FootnotePopover
    html={activeFootnoteHtml}
    onClose={() => (activeFootnoteHtml = null)}
  />
</div>
