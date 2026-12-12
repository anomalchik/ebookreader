import type { BookLocator } from '$lib/core/book/locator';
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

export function buildPageBlockMap(
  contentEl: HTMLElement,
  stride: number,
  pageWidth: number,
  pageCount: number,
): Map<number, number> {
  const map = new Map<number, number>();
  if (stride <= 0 || pageCount <= 0) return map;

  const contentLeft = contentEl.getBoundingClientRect().left;
  const blocks = contentEl.querySelectorAll<HTMLElement>('[data-block-index]');

  for (const el of blocks) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    const idx = Number(el.dataset.blockIndex ?? 0);
    if (!Number.isFinite(idx)) continue;

    const relLeft = Math.max(0, rect.left - contentLeft);
    const relRight = Math.max(relLeft, rect.right - contentLeft);
    const startPage = Math.min(pageCount - 1, Math.floor((relLeft + 4) / stride));
    const endPage = Math.min(pageCount - 1, Math.floor(Math.max(0, relRight - 4) / stride));

    for (let p = startPage; p <= endPage; p++) {
      if (!map.has(p)) {
        const pageStart = p * stride;
        const pageEnd = pageStart + pageWidth;
        if (relRight > pageStart + 4 && relLeft < pageEnd - 4) {
          map.set(p, idx);
        }
      }
    }
  }

  return map;
}

export function findVisibleBlockPaginated(
  contentEl: HTMLElement,
  pageIndex: number,
  stride: number,
  pageWidth: number,
  chapterIndex: number,
): BookLocator {
  const contentLeft = contentEl.getBoundingClientRect().left;
  const pageStart = pageIndex * stride;
  const pageEnd = pageStart + pageWidth;
  const blocks = contentEl.querySelectorAll<HTMLElement>('[data-block-index]');

  for (const el of blocks) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    const relLeft = rect.left - contentLeft;
    const relRight = rect.right - contentLeft;
    if (relRight > pageStart + 4 && relLeft < pageEnd - 4) {
      const idx = Number(el.dataset.blockIndex ?? 0);
      return { chapterIndex, blockIndex: Number.isFinite(idx) ? idx : 0, charOffset: 0 };
    }
  }

  return { chapterIndex, blockIndex: 0, charOffset: 0 };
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
  const targetRect = targetEl.getBoundingClientRect();
  const relativeLeft = targetRect.left - contentRect.left;
  const pageIdx = Math.floor(Math.max(0, relativeLeft + 2) / stride);
  return Math.min(Math.max(0, pageIdx), maxPageIndex);
}

export function extractExcerptAroundBlock(contentEl: HTMLElement, blockIndex: number): string {
  const target =
    contentEl.querySelector<HTMLElement>(`[data-block-index="${blockIndex}"]`) ??
    contentEl.querySelector<HTMLElement>('[data-block-index]');
  const text = (target?.textContent ?? contentEl.textContent ?? '')
    .replace(/\u00AD/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= 140) return text;
  return `${text.slice(0, 137).trimEnd()}…`;
}
