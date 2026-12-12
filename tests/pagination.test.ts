import { describe, expect, it } from 'vitest';
import { createLocator } from '$lib/core/book/locator';
import type { ChapterRef } from '$lib/core/book/types';
import { BookPageEstimator, extractExcerptAtLocator } from '$lib/reader/paginationEngine';

const sampleChapters: ChapterRef[] = [
  { index: 0, id: 'c0', title: 'Глава 1', href: 'c0.xhtml', charLength: 3000 },
  { index: 1, id: 'c1', title: 'Глава 2', href: 'c1.xhtml', charLength: 6000 },
  { index: 2, id: 'c2', title: 'Глава 3', href: 'c2.xhtml', charLength: 3000 },
];

describe('BookPageEstimator', () => {
  it('estimates total pages and current page proportionally from measured chapters', () => {
    const estimator = new BookPageEstimator(sampleChapters);
    // Chapter 0 has 3000 chars -> measured as 3 pages => 1000 chars/page
    estimator.recordChapterPages(0, 3);

    // Chapter 1 (6000 chars) -> ~6 pages, Chapter 2 (3000 chars) -> ~3 pages => total 12
    const start = estimator.getMetrics(0, 0);
    expect(start.currentPage).toBe(1);
    expect(start.totalPages).toBe(12);
    expect(start.globalRatio).toBe(0);

    const midCh1 = estimator.getMetrics(1, 2);
    expect(midCh1.currentPage).toBe(6); // 3 pages in ch0 + 3rd page of ch1
    expect(midCh1.totalPages).toBe(12);

    const end = estimator.getMetrics(2, 2);
    expect(end.currentPage).toBe(12);
    expect(end.globalRatio).toBe(1);
  });

  it('resolves global page scrubber positions back to chapter and ratio', () => {
    const estimator = new BookPageEstimator(sampleChapters);
    estimator.recordChapterPages(0, 3);

    expect(estimator.resolveGlobalPage(1)).toEqual({ chapterIndex: 0, chapterPageRatio: 0 });
    expect(estimator.resolveGlobalPage(4)).toEqual({ chapterIndex: 1, chapterPageRatio: 0 });
    expect(estimator.resolveGlobalPage(12)).toEqual({ chapterIndex: 2, chapterPageRatio: 1 });
  });

  it('extracts bookmark excerpt starting from exact charOffset inside a long paragraph', () => {
    const el = document.createElement('article');
    el.innerHTML =
      '<p data-block-index="0">Начало длинного абзаца на первой странице. Продолжение абзаца на второй странице.</p>';

    const excerptStart = extractExcerptAtLocator(el, createLocator(0, 0, 0));
    expect(excerptStart.startsWith('Начало длинного')).toBe(true);

    const excerptSecondPage = extractExcerptAtLocator(el, createLocator(0, 0, 43));
    expect(excerptSecondPage.startsWith('Продолжение абзаца')).toBe(true);
  });
});
