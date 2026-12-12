import { STORES, txDelete, txGet, txGetAll, txGetAllByIndex, txPut } from './db';
import type { BookmarkRecord, ReadingProgressRecord } from './types';

function createBookmarkId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function getProgress(bookId: string): Promise<ReadingProgressRecord | undefined> {
  return txGet<ReadingProgressRecord>(STORES.PROGRESS, bookId);
}

export async function getAllProgress(): Promise<Map<string, ReadingProgressRecord>> {
  const records = await txGetAll<ReadingProgressRecord>(STORES.PROGRESS);
  const map = new Map<string, ReadingProgressRecord>();
  for (const rec of records) {
    map.set(rec.bookId, rec);
  }
  return map;
}

export async function saveProgress(record: ReadingProgressRecord): Promise<void> {
  await txPut<ReadingProgressRecord>(STORES.PROGRESS, {
    ...record,
    updatedAt: Date.now(),
  });
}

export async function listBookmarks(bookId: string): Promise<BookmarkRecord[]> {
  const items = await txGetAllByIndex<BookmarkRecord>(STORES.BOOKMARKS, 'by_bookId', bookId);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function addBookmark(
  input: Omit<BookmarkRecord, 'id' | 'createdAt'>,
): Promise<BookmarkRecord> {
  const record: BookmarkRecord = {
    ...input,
    id: createBookmarkId(),
    createdAt: Date.now(),
  };
  await txPut<BookmarkRecord>(STORES.BOOKMARKS, record);
  return record;
}

export async function updateBookmarkNote(id: string, note: string): Promise<void> {
  const existing = await txGet<BookmarkRecord>(STORES.BOOKMARKS, id);
  if (!existing) return;
  await txPut<BookmarkRecord>(STORES.BOOKMARKS, {
    ...existing,
    note: note.trim() || undefined,
  });
}

export async function deleteBookmark(id: string): Promise<void> {
  await txDelete(STORES.BOOKMARKS, id);
}
