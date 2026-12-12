import type { StorageEstimateInfo } from './types';

export const DB_NAME = 'ebookreader_db';
export const DB_VERSION = 1;

export const STORES = {
  BOOKS: 'books',
  BOOK_FILES: 'bookFiles',
  PROGRESS: 'progress',
  BOOKMARKS: 'bookmarks',
  OPDS_CATALOGS: 'opdsCatalogs',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступен в текущем окружении'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORES.BOOKS)) {
        const books = db.createObjectStore(STORES.BOOKS, { keyPath: 'id' });
        books.createIndex('by_lastOpenedAt', 'lastOpenedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.BOOK_FILES)) {
        db.createObjectStore(STORES.BOOK_FILES, { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains(STORES.PROGRESS)) {
        db.createObjectStore(STORES.PROGRESS, { keyPath: 'bookId' });
      }

      if (!db.objectStoreNames.contains(STORES.BOOKMARKS)) {
        const bookmarks = db.createObjectStore(STORES.BOOKMARKS, { keyPath: 'id' });
        bookmarks.createIndex('by_bookId', 'bookId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.OPDS_CATALOGS)) {
        db.createObjectStore(STORES.OPDS_CATALOGS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Ошибка открытия базы данных IndexedDB'));
    };
  });

  return dbPromise;
}

export async function closeDatabase(): Promise<void> {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    db.close();
  } finally {
    dbPromise = null;
  }
}

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ошибка запроса IndexedDB'));
  });
}

export function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка транзакции IndexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция IndexedDB отменена'));
  });
}

export async function txGet<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const result = await requestToPromise(tx.objectStore(storeName).get(key));
  return result as T | undefined;
}

export async function txGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const result = await requestToPromise(tx.objectStore(storeName).getAll());
  return result as T[];
}

export async function txGetAllByIndex<T>(
  storeName: StoreName,
  indexName: string,
  key: IDBValidKey,
): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const index = tx.objectStore(storeName).index(indexName);
  const result = await requestToPromise(index.getAll(key));
  return result as T[];
}

export async function txPut<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await waitForTransaction(tx);
}

export async function txDelete(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await waitForTransaction(tx);
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.estimate === 'function'
  ) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage,
        quotaBytes: est.quota,
      };
    } catch {
      return {};
    }
  }
  return {};
}
