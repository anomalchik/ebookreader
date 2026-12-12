import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { createLocator } from '$lib/core/book/locator';
import {
  deleteBook,
  getBookFile,
  getBookMeta,
  importBookFromBuffer,
  listBooks,
  openStoredBook,
} from '$lib/storage/bookRepository';
import { DB_NAME, closeDatabase } from '$lib/storage/db';
import {
  addBookmark,
  deleteBookmark,
  getAllProgress,
  getProgress,
  listBookmarks,
  saveProgress,
  updateBookmarkNote,
} from '$lib/storage/progressRepository';
import { formatBytes } from '$lib/utils/format';

const SAMPLE_FB2 = `<?xml version="1.0" encoding="UTF-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">
  <description>
    <title-info>
      <author><first-name>Лев</first-name><last-name>Толстой</last-name></author>
      <book-title>Короткий рассказ</book-title>
      <lang>ru</lang>
    </title-info>
  </description>
  <body>
    <section>
      <title><p>Глава 1</p></title>
      <p>Текст первой главы для проверки локальной библиотеки.</p>
    </section>
  </body>
</FictionBook>`;

async function resetDb(): Promise<void> {
  await closeDatabase();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

describe('IndexedDB Local Storage Layer', () => {
  afterEach(async () => {
    await resetDb();
  });

  it('imports book, deduplicates by SHA-256 hash, lists and reopens stored book', async () => {
    const bytes = new TextEncoder().encode(SAMPLE_FB2);

    const firstImport = await importBookFromBuffer(bytes, 'tolstoy.fb2');
    expect(firstImport.alreadyExisted).toBe(false);
    expect(firstImport.book.title).toBe('Короткий рассказ');
    expect(firstImport.book.authors).toEqual(['Лев Толстой']);
    expect(firstImport.book.format).toBe('fb2');

    // Re-importing same file should deduplicate
    const secondImport = await importBookFromBuffer(bytes, 'tolstoy_copy.fb2');
    expect(secondImport.alreadyExisted).toBe(true);
    expect(secondImport.book.id).toBe(firstImport.book.id);

    const books = await listBooks();
    expect(books).toHaveLength(1);

    const reopened = await openStoredBook(firstImport.book.id);
    expect(reopened.metadata.title).toBe('Короткий рассказ');
    const ch0 = await reopened.loadChapter(0);
    expect(ch0.html).toContain('Текст первой главы');
    reopened.dispose();
  });

  it('persists reading progress and bookmarks and cascades delete on deleteBook', async () => {
    const bytes = new TextEncoder().encode(SAMPLE_FB2);
    const { book } = await importBookFromBuffer(bytes, 'tolstoy.fb2');

    await saveProgress({
      bookId: book.id,
      locator: createLocator(0, 1, 10),
      globalRatio: 0.42,
      currentPage: 5,
      totalPages: 12,
      chapterTitle: 'Глава 1',
      updatedAt: Date.now(),
    });

    const loadedProgress = await getProgress(book.id);
    expect(loadedProgress?.currentPage).toBe(5);
    expect((await getAllProgress()).get(book.id)?.globalRatio).toBe(0.42);

    const bm1 = await addBookmark({
      bookId: book.id,
      locator: createLocator(0, 1, 0),
      chapterTitle: 'Глава 1',
      excerpt: 'Текст первой главы...',
      globalRatio: 0.42,
    });
    const bm2 = await addBookmark({
      bookId: book.id,
      locator: createLocator(0, 0, 0),
      chapterTitle: 'Глава 1',
      excerpt: 'Начало главы',
      globalRatio: 0.05,
    });

    await updateBookmarkNote(bm1.id, 'Важная цитата');
    let bookmarks = await listBookmarks(book.id);
    expect(bookmarks).toHaveLength(2);
    expect(bookmarks.find((b) => b.id === bm1.id)?.note).toBe('Важная цитата');

    await deleteBookmark(bm2.id);
    bookmarks = await listBookmarks(book.id);
    expect(bookmarks).toHaveLength(1);

    // Cascade delete book
    await deleteBook(book.id);
    expect(await getBookMeta(book.id)).toBeUndefined();
    expect(await getBookFile(book.id)).toBeUndefined();
    expect(await getProgress(book.id)).toBeUndefined();
    expect(await listBookmarks(book.id)).toHaveLength(0);
  });

  it('formats byte sizes cleanly in Russian and English', () => {
    expect(formatBytes(512, 'ru')).toBe('512 Б');
    expect(formatBytes(2048, 'ru')).toBe('2.0 КБ');
    expect(formatBytes(1_572_864, 'ru')).toBe('1.5 МБ');
    expect(formatBytes(2048, 'en')).toBe('2.0 KB');
  });
});
