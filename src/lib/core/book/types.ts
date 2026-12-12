export type BookFormat = 'epub' | 'fb2';

export type BookErrorCode =
  | 'UNSUPPORTED_FORMAT'
  | 'CORRUPTED_ARCHIVE'
  | 'DRM_PROTECTED'
  | 'INVALID_XML'
  | 'EMPTY_BOOK';

export class BookParseError extends Error {
  readonly code: BookErrorCode;

  constructor(code: BookErrorCode, message: string) {
    super(message);
    this.name = 'BookParseError';
    this.code = code;
  }
}

export interface BookSeries {
  name: string;
  number?: string;
}

export interface BookMetadata {
  title: string;
  authors: string[];
  language?: string;
  description?: string;
  publisher?: string;
  date?: string;
  identifier?: string;
  series?: BookSeries;
  coverBlob?: Blob;
  coverMimeType?: string;
}

export interface TocItem {
  id: string;
  title: string;
  chapterIndex: number;
  anchor?: string;
  children: TocItem[];
}

export interface ChapterRef {
  index: number;
  id: string;
  title: string;
  href: string;
  charLength: number;
}

export interface ChapterContent {
  index: number;
  id: string;
  title: string;
  html: string;
  styles: string[];
  blockCount: number;
  textLength: number;
}

export interface AnchorTarget {
  chapterIndex: number;
  anchor: string;
}

export interface ParsedBook {
  id: string;
  format: BookFormat;
  metadata: BookMetadata;
  toc: TocItem[];
  chapters: ChapterRef[];
  notes: Record<string, string>;
  loadChapter(index: number): Promise<ChapterContent>;
  resolveAnchor(anchorId: string): AnchorTarget | null;
  dispose(): void;
}
