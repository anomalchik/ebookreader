import { createLocator, type BookLocator } from '$lib/core/book/locator';
import type { ChapterRef } from '$lib/core/book/types';

export interface BookPageMetrics {
  currentPage: number;
  totalPages: number;
  chapterPage: number;
  chapterTotalPages: number;
  globalRatio: number;
}

export interface TargetPageResolution {
  chapterIndex: number;
  chapterPageRatio: number;
}

const DEFAULT_CHARS_PER_PAGE = 1400;

export class BookPageEstimator {
  private readonly chapters: ChapterRef[];
  private readonly measuredChapterPages = new Map<number, number>();
  private charsPerPage = DEFAULT_CHARS_PER_PAGE;

  constructor(chapters: ChapterRef[]) {
    this.chapters = chapters;
  }

  resetMeasurements(): void {
    this.measuredChapterPages.clear();
  }

  recordChapterPages(chapterIndex: number, pageCount: number): void {
    const safePages = Math.max(1, Math.round(pageCount));
    this.measuredChapterPages.set(chapterIndex, safePages);

    let totalMeasuredChars = 0;
    let totalMeasuredPages = 0;
    for (const [idx, pages] of this.measuredChapterPages.entries()) {
      const ch = this.chapters[idx];
      if (!ch) continue;
      totalMeasuredChars += Math.max(1, ch.charLength);
      totalMeasuredPages += pages;
    }

    if (totalMeasuredPages > 0 && totalMeasuredChars > 0) {
      this.charsPerPage = Math.max(150, totalMeasuredChars / totalMeasuredPages);
    }
  }

  getChapterPageCount(chapterIndex: number): number {
    const measured = this.measuredChapterPages.get(chapterIndex);
    if (measured !== undefined) return measured;
    const ch = this.chapters[chapterIndex];
    if (!ch) return 1;
    return Math.max(1, Math.round(ch.charLength / this.charsPerPage));
  }

  getMetrics(chapterIndex: number, chapterPageZeroBased: number): BookPageMetrics {
    if (this.chapters.length === 0) {
      return {
        currentPage: 1,
        totalPages: 1,
        chapterPage: 1,
        chapterTotalPages: 1,
        globalRatio: 0,
      };
    }

    const safeChapter = Math.min(Math.max(0, chapterIndex), this.chapters.length - 1);
    const chapterTotalPages = this.getChapterPageCount(safeChapter);
    const chapterPageIndex = Math.min(Math.max(0, chapterPageZeroBased), chapterTotalPages - 1);

    let pagesBefore = 0;
    let totalPages = 0;

    for (let i = 0; i < this.chapters.length; i++) {
      const count = this.getChapterPageCount(i);
      if (i < safeChapter) {
        pagesBefore += count;
      }
      totalPages += count;
    }

    const currentPage = pagesBefore + chapterPageIndex + 1;
    const globalRatio =
      totalPages <= 1 ? 1 : Math.min(1, Math.max(0, (currentPage - 1) / (totalPages - 1)));

    return {
      currentPage,
      totalPages: Math.max(1, totalPages),
      chapterPage: chapterPageIndex + 1,
      chapterTotalPages,
      globalRatio,
    };
  }

  resolveGlobalPage(targetGlobalPageOneBased: number): TargetPageResolution {
    if (this.chapters.length === 0) {
      return { chapterIndex: 0, chapterPageRatio: 0 };
    }

    const target = Math.max(1, Math.round(targetGlobalPageOneBased));
    let acc = 0;

    for (let i = 0; i < this.chapters.length; i++) {
      const count = this.getChapterPageCount(i);
      if (target <= acc + count || i === this.chapters.length - 1) {
        const localZeroBased = Math.min(Math.max(0, target - acc - 1), count - 1);
        const chapterPageRatio = count <= 1 ? 0 : localZeroBased / (count - 1);
        return { chapterIndex: i, chapterPageRatio };
      }
      acc += count;
    }

    return { chapterIndex: this.chapters.length - 1, chapterPageRatio: 1 };
  }
}

interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

function collectTextSegments(el: Element): { segments: TextSegment[]; totalLength: number } {
  const segments: TextSegment[] = [];
  let offset = 0;

  const walk = (node: Node) => {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const textNode = node as Text;
      const len = textNode.data.length;
      if (len > 0) {
        segments.push({ node: textNode, start: offset, end: offset + len });
        offset += len;
      }
      return;
    }
    for (const child of Array.from(node.childNodes)) {
      walk(child);
    }
  };

  walk(el);
  return { segments, totalLength: offset };
}

function getCharRectLeft(
  segments: TextSegment[],
  charOffset: number,
  contentLeft: number,
): number | null {
  if (segments.length === 0) return null;
  const clamped = Math.max(0, charOffset);
  let targetSeg = segments[segments.length - 1];
  for (const seg of segments) {
    if (clamped < seg.end) {
      targetSeg = seg;
      break;
    }
  }

  const localStart = Math.min(Math.max(0, clamped - targetSeg.start), Math.max(0, targetSeg.node.data.length - 1));
  const localEnd = Math.min(targetSeg.node.data.length, localStart + 1);

  try {
    const range = document.createRange();
    range.setStart(targetSeg.node, localStart);
    range.setEnd(targetSeg.node, localEnd);
    const rects = range.getClientRects();
    const rect = rects.length > 0 ? rects[0] : range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    return rect.left - contentLeft;
  } catch {
    return null;
  }
}

function findFirstCharOffsetOnPage(
  el: Element,
  contentLeft: number,
  pageStart: number,
): number {
  const { segments, totalLength } = collectTextSegments(el);
  if (totalLength <= 1) return 0;

  let lo = 0;
  let hi = totalLength - 1;
  let best = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const relLeft = getCharRectLeft(segments, mid, contentLeft);
    if (relLeft === null) {
      lo = mid + 1;
      continue;
    }
    if (relLeft < pageStart - 2) {
      lo = mid + 1;
    } else {
      best = mid;
      hi = mid - 1;
    }
  }

  return best;
}

/**
 * Builds an exact `pageIndex -> BookLocator` map for every page in the current chapter.
 * - Prefers the first block that starts on page `p` (`charOffset = 0`).
 * - If page `p` is occupied by the continuation of a long multi-page paragraph,
 *   computes the exact `charOffset` of the first visible character on page `p` via binary search
 *   over DOM Range rects so restoring progress or jumping to a bookmark always lands on the exact page.
 */
export function buildPageLocatorMap(
  contentEl: HTMLElement,
  stride: number,
  pageWidth: number,
  pageCount: number,
  chapterIndex: number,
): Map<number, BookLocator> {
  const exactStarts = new Map<number, BookLocator>();
  const continuations = new Map<number, { el: HTMLElement; blockIndex: number }>();

  if (stride <= 0 || pageCount <= 0) return exactStarts;

  const contentLeft = contentEl.getBoundingClientRect().left;
  const blocks = contentEl.querySelectorAll<HTMLElement>('[data-block-index]');

  for (const el of blocks) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    const idx = Number(el.dataset.blockIndex ?? 0);
    if (!Number.isFinite(idx)) continue;

    const clientRects = el.getClientRects();
    const firstRect = clientRects.length > 0 ? clientRects[0] : rect;
    const relLeft = Math.max(0, firstRect.left - contentLeft);
    const relRight = Math.max(relLeft, rect.right - contentLeft);

    const startPage = Math.min(pageCount - 1, Math.floor((relLeft + 2) / stride));
    const endPage = Math.min(pageCount - 1, Math.floor(Math.max(0, relRight - 4) / stride));

    if (!exactStarts.has(startPage)) {
      exactStarts.set(startPage, createLocator(chapterIndex, idx, 0));
    }

    for (let p = startPage + 1; p <= endPage; p++) {
      if (!exactStarts.has(p) && !continuations.has(p)) {
        const pageStart = p * stride;
        const pageEnd = pageStart + pageWidth;
        if (relRight > pageStart + 4 && relLeft < pageEnd - 4) {
          continuations.set(p, { el, blockIndex: idx });
        }
      }
    }
  }

  const result = new Map<number, BookLocator>();
  let lastValid = createLocator(chapterIndex, 0, 0);

  for (let p = 0; p < pageCount; p++) {
    const started = exactStarts.get(p);
    if (started) {
      result.set(p, started);
      lastValid = started;
      continue;
    }

    const cont = continuations.get(p);
    if (cont) {
      const charOffset = findFirstCharOffsetOnPage(cont.el, contentLeft, p * stride);
      const loc = createLocator(chapterIndex, cont.blockIndex, charOffset);
      result.set(p, loc);
      lastValid = loc;
      continue;
    }

    result.set(p, lastValid);
  }

  return result;
}

export function findVisibleBlockScroll(
  contentEl: HTMLElement,
  scrollContainerEl: HTMLElement,
  chapterIndex: number,
): BookLocator {
  const containerTop = scrollContainerEl.getBoundingClientRect().top;
  const blocks = contentEl.querySelectorAll<HTMLElement>('[data-block-index]');

  for (const el of blocks) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom > containerTop + 8) {
      const idx = Number(el.dataset.blockIndex ?? 0);
      return { chapterIndex, blockIndex: Number.isFinite(idx) ? idx : 0, charOffset: 0 };
    }
  }

  return { chapterIndex, blockIndex: 0, charOffset: 0 };
}

export function findPageIndexForElement(
  contentEl: HTMLElement,
  targetEl: HTMLElement,
  stride: number,
  maxPageIndex: number,
): number {
  if (stride <= 0) return 0;
  const contentRect = contentEl.getBoundingClientRect();
  const rects = targetEl.getClientRects();
  const targetRect = rects.length > 0 ? rects[0] : targetEl.getBoundingClientRect();
  const relativeLeft = targetRect.left - contentRect.left;
  const pageIdx = Math.floor(Math.max(0, relativeLeft + 2) / stride);
  return Math.min(Math.max(0, pageIdx), maxPageIndex);
}

export function findPageIndexForLocator(
  contentEl: HTMLElement,
  locator: BookLocator,
  stride: number,
  maxPageIndex: number,
): number {
  if (stride <= 0) return 0;
  const blockEl = contentEl.querySelector<HTMLElement>(
    `[data-block-index="${locator.blockIndex}"]`,
  );
  if (!blockEl) return 0;

  if (locator.charOffset > 0) {
    const contentLeft = contentEl.getBoundingClientRect().left;
    const { segments } = collectTextSegments(blockEl);
    const relLeft = getCharRectLeft(segments, locator.charOffset, contentLeft);
    if (relLeft !== null) {
      const pageIdx = Math.floor(Math.max(0, relLeft + 2) / stride);
      return Math.min(Math.max(0, pageIdx), maxPageIndex);
    }
  }

  return findPageIndexForElement(contentEl, blockEl, stride, maxPageIndex);
}

export function extractExcerptAtLocator(contentEl: HTMLElement, locator: BookLocator): string {
  const target =
    contentEl.querySelector<HTMLElement>(`[data-block-index="${locator.blockIndex}"]`) ??
    contentEl.querySelector<HTMLElement>('[data-block-index]');
  const raw = (target?.textContent ?? contentEl.textContent ?? '').replace(/\u00AD/g, '');
  const sliced =
    locator.charOffset > 0 && locator.charOffset < raw.length
      ? raw.slice(locator.charOffset)
      : raw;
  const text = sliced.replace(/\s+/g, ' ').trim();
  if (text.length <= 140) return text;
  return `${text.slice(0, 137).trimEnd()}…`;
}
