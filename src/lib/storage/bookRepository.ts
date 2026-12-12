import { openBookFromBuffer } from '$lib/core/book/openBook';
import type { ParsedBook } from '$lib/core/book/types';
import {
  STORES,
  openDatabase,
  requestToPromise,
  txGet,
  txGetAll,
  txPut,
  waitForTransaction,
} from './db';
import type { StoredBookFile, StoredBookMeta } from './types';

export interface ImportBookResult {
  book: StoredBookMeta;
  alreadyExisted: boolean;
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Не удалось прочитать файл'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function importBookFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  mimeType = 'application/octet-stream',
): Promise<ImportBookResult> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const parsed = await openBookFromBuffer(bytes, fileName);

  try {
    const existing = await txGet<StoredBookMeta>(STORES.BOOKS, parsed.id);
    const now = Date.now();

    if (existing) {
      const updated: StoredBookMeta = {
        ...existing,
        lastOpenedAt: now,
      };
      await txPut(STORES.BOOKS, updated);
      return { book: updated, alreadyExisted: true };
    }

    const totalChars = parsed.chapters.reduce((acc, ch) => acc + ch.charLength, 0);
    const fileData = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const coverData = parsed.metadata.coverBlob
      ? await blobToArrayBuffer(parsed.metadata.coverBlob)
      : undefined;

    const meta: StoredBookMeta = {
      id: parsed.id,
      title: parsed.metadata.title,
      authors: parsed.metadata.authors,
      format: parsed.format,
      language: parsed.metadata.language,
      description: parsed.metadata.description,
      series: parsed.metadata.series,
      fileName,
      fileSize: bytes.byteLength,
      coverData,
      coverMimeType: parsed.metadata.coverMimeType,
      totalChars,
      chapterCount: parsed.chapters.length,
      addedAt: now,
      lastOpenedAt: now,
    };

    const fileRecord: StoredBookFile = {
      id: parsed.id,
      fileData,
      mimeType,
      fileName,
    };

    const db = await openDatabase();
    const tx = db.transaction([STORES.BOOKS, STORES.BOOK_FILES], 'readwrite');
    tx.objectStore(STORES.BOOKS).put(meta);
    tx.objectStore(STORES.BOOK_FILES).put(fileRecord);
    await waitForTransaction(tx);

    return { book: meta, alreadyExisted: false };
  } finally {
    parsed.dispose();
  }
}

export async function importBookFromFile(
  file: File | Blob,
  explicitFileName?: string,
): Promise<ImportBookResult> {
  const fileName =
    explicitFileName ?? (file instanceof File ? file.name : 'book.epub');
  const buffer = await blobToArrayBuffer(file);
  return importBookFromBuffer(buffer, fileName, file.type || 'application/octet-stream');
}

export async function listBooks(): Promise<StoredBookMeta[]> {
  const books = await txGetAll<StoredBookMeta>(STORES.BOOKS);
  return books.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getBookMeta(id: string): Promise<StoredBookMeta | undefined> {
  return txGet<StoredBookMeta>(STORES.BOOKS, id);
}

export async function getBookFile(id: string): Promise<StoredBookFile | undefined> {
  return txGet<StoredBookFile>(STORES.BOOK_FILES, id);
}

export async function touchBook(id: string): Promise<void> {
  const meta = await getBookMeta(id);
  if (!meta) return;
  await txPut<StoredBookMeta>(STORES.BOOKS, {
    ...meta,
    lastOpenedAt: Date.now(),
  });
}

export async function openStoredBook(id: string): Promise<ParsedBook> {
  const fileRecord = await getBookFile(id);
  if (!fileRecord) {
    throw new Error('Файл книги не найден в локальном хранилище');
  }
  const parsed = await openBookFromBuffer(fileRecord.fileData, fileRecord.fileName);
  await touchBook(id);
  return parsed;
}

export async function deleteBook(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(
    [STORES.BOOKS, STORES.BOOK_FILES, STORES.PROGRESS, STORES.BOOKMARKS],
    'readwrite',
  );

  tx.objectStore(STORES.BOOKS).delete(id);
  tx.objectStore(STORES.BOOK_FILES).delete(id);
  tx.objectStore(STORES.PROGRESS).delete(id);

  const bookmarkStore = tx.objectStore(STORES.BOOKMARKS);
  const bookmarkIndex = bookmarkStore.index('by_bookId');
  const keys = await requestToPromise(bookmarkIndex.getAllKeys(id));
  for (const key of keys) {
    bookmarkStore.delete(key);
  }

  await waitForTransaction(tx);
}

export async function downloadStoredBookFile(id: string): Promise<boolean> {
  const fileRecord = await getBookFile(id);
  if (!fileRecord) return false;

  const blob = new Blob([fileRecord.fileData], {
    type: fileRecord.mimeType || 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileRecord.fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
