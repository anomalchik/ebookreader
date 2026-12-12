import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openBookFromBuffer } from '$lib/core/book/openBook';

const BOOKS_DIR = path.resolve(process.cwd(), 'books');
const HAS_REAL_BOOKS = fs.existsSync(BOOKS_DIR);

describe.skipIf(!HAS_REAL_BOOKS)('Real books integration tests (books/)', () => {
  const files = HAS_REAL_BOOKS
    ? fs
        .readdirSync(BOOKS_DIR)
        .filter((f) => /\.(epub|fb2|zip)$/i.test(f))
        .sort()
    : [];

  it('finds test books in books/ directory', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const fileName of files) {
    it(`parses "${fileName}" cleanly`, async () => {
      const fullPath = path.join(BOOKS_DIR, fileName);
      const raw = fs.readFileSync(fullPath);
      const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

      const book = await openBookFromBuffer(bytes, fileName);

      expect(book.id).toMatch(/^[a-f0-9]{64}$/);
      expect(book.metadata.title).toContain('Сибирская тетрадь');
      expect(book.metadata.authors.join(' ')).toContain('Достоевский');
      expect(book.chapters.length).toBeGreaterThan(0);
      expect(book.toc.length).toBeGreaterThan(0);

      // Load first and last chapters and verify clean indexed HTML
      const firstChapter = await book.loadChapter(0);
      expect(firstChapter.textLength).toBeGreaterThan(0);
      expect(firstChapter.html).not.toContain('<script');

      if (book.chapters.length > 1) {
        const lastChapter = await book.loadChapter(book.chapters.length - 1);
        expect(lastChapter.textLength).toBeGreaterThan(0);
      }

      if (book.format === 'fb2') {
        expect(book.metadata.coverBlob).toBeInstanceOf(Blob);
        expect(Object.keys(book.notes).length).toBeGreaterThan(0);
        expect(book.resolveAnchor('prim1')).not.toBeNull();
      }

      book.dispose();
    });
  }
});
