import type { BookLocator } from '$lib/core/book/locator';
import type { BookFormat, BookSeries } from '$lib/core/book/types';

export interface StoredBookMeta {
  id: string;
  title: string;
  authors: string[];
  format: BookFormat;
  language?: string;
  description?: string;
  series?: BookSeries;
  fileName: string;
  fileSize: number;
  coverData?: ArrayBuffer;
  coverMimeType?: string;
  totalChars: number;
  chapterCount: number;
  addedAt: number;
  lastOpenedAt: number;
}

export interface StoredBookFile {
  id: string;
  fileData: ArrayBuffer;
  mimeType: string;
  fileName: string;
}

export interface ReadingProgressRecord {
  bookId: string;
  locator: BookLocator;
  globalRatio: number;
  currentPage: number;
  totalPages: number;
  chapterTitle?: string;
  updatedAt: number;
}

export interface BookmarkRecord {
  id: string;
  bookId: string;
  locator: BookLocator;
  chapterTitle: string;
  excerpt: string;
  note?: string;
  globalRatio: number;
  createdAt: number;
}

export interface OpdsCatalogRecord {
  id: string;
  name: string;
  url: string;
  corsProxyUrl?: string;
  authHeader?: string;
  createdAt: number;
}

export interface StorageEstimateInfo {
  usageBytes?: number;
  quotaBytes?: number;
}
