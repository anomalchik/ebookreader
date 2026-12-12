import { describe, expect, it } from 'vitest';
import { openBookFromBuffer } from '$lib/core/book/openBook';
import { BookParseError } from '$lib/core/book/types';
import { parseEpub } from '$lib/core/epub/epubParser';
import { buildZip } from './helpers/zipBuilder';

// 1x1 transparent PNG
const TINY_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
  0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10,
  45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function createSampleEpub3(): Uint8Array {
  return buildZip([
    { name: 'mimetype', content: 'application/epub+zip', compress: false },
    {
      name: 'META-INF/container.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`,
      compress: true,
    },
    {
      name: 'OEBPS/content.opf',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <package version="3.0" xmlns="http://www.idpf.org/2007/opf">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>Тестовая книга EPUB 3</dc:title>
            <dc:creator>Иван Иванов</dc:creator>
            <dc:language>ru</dc:language>
            <dc:description>Краткое описание книги.</dc:description>
          </metadata>
          <manifest>
            <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
            <item id="cover" href="images/cover.png" media-type="image/png" properties="cover-image"/>
            <item id="style" href="styles/book.css" media-type="text/css"/>
            <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
            <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine>
            <itemref idref="ch1"/>
            <itemref idref="ch2"/>
          </spine>
        </package>`,
      compress: true,
    },
    {
      name: 'OEBPS/nav.xhtml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
          <body>
            <nav epub:type="toc">
              <ol>
                <li><a href="text/ch1.xhtml">Глава 1. Начало</a></li>
                <li><a href="text/ch2.xhtml#sec-2">Глава 2. Финал</a></li>
              </ol>
            </nav>
          </body>
        </html>`,
      compress: true,
    },
    {
      name: 'OEBPS/styles/book.css',
      content: `body { color: black; } .italic { font-style: italic; }`,
      compress: true,
    },
    {
      name: 'OEBPS/text/ch1.xhtml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
          <head><link rel="stylesheet" href="../styles/book.css"/></head>
          <body>
            <h1>Глава 1</h1>
            <p class="italic">Привет, читатель!<a epub:type="noteref" href="#fn1">[1]</a></p>
            <p><img src="../images/cover.png" alt="Обложка"/></p>
            <script>alert('xss')</script>
            <aside id="fn1" epub:type="footnote"><p>Текст сноски 1</p></aside>
          </body>
        </html>`,
      compress: true,
    },
    {
      name: 'OEBPS/text/ch2.xhtml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body>
            <h1 id="sec-2">Глава 2</h1>
            <p>Завершающий абзац. <a href="ch1.xhtml">Назад к первой главе</a></p>
          </body>
        </html>`,
      compress: true,
    },
    { name: 'OEBPS/images/cover.png', content: TINY_PNG, compress: false },
  ]);
}

describe('EPUB Parser', () => {
  it('parses EPUB 3 metadata, cover, TOC, chapters, images, styles and footnotes', async () => {
    const epubBytes = createSampleEpub3();
    const book = await openBookFromBuffer(epubBytes, 'sample.epub');

    expect(book.format).toBe('epub');
    expect(book.metadata.title).toBe('Тестовая книга EPUB 3');
    expect(book.metadata.authors).toEqual(['Иван Иванов']);
    expect(book.metadata.language).toBe('ru');
    expect(book.metadata.coverBlob).toBeInstanceOf(Blob);
    expect(book.metadata.coverBlob?.size).toBe(TINY_PNG.byteLength);

    expect(book.chapters).toHaveLength(2);
    expect(book.toc).toHaveLength(2);
    expect(book.toc[0].title).toBe('Глава 1. Начало');
    expect(book.toc[1]).toMatchObject({
      title: 'Глава 2. Финал',
      chapterIndex: 1,
      anchor: 'sec-2',
    });

    const ch1 = await book.loadChapter(0);
    expect(ch1.html).toContain('Привет, читатель!');
    expect(ch1.html).not.toContain('<script');
    expect(ch1.html).toContain('data-block-index="0"');
    expect(ch1.html).toContain('blob:');
    expect(ch1.html).toContain('reader-note-ref');
    expect(ch1.styles.join('\n')).toContain('.reader-content .italic');
    expect(book.notes['fn1']).toContain('Текст сноски 1');

    const ch2 = await book.loadChapter(1);
    expect(ch2.html).toContain('data-internal-chapter="0"');
    expect(book.resolveAnchor('sec-2')).toEqual({ chapterIndex: 1, anchor: 'sec-2' });

    book.dispose();
  });

  it('parses EPUB 2 toc.ncx when nav.xhtml is absent', async () => {
    const epub2 = buildZip([
      {
        name: 'META-INF/container.xml',
        content: `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
          <rootfiles><rootfile full-path="book.opf"/></rootfiles>
        </container>`,
      },
      {
        name: 'book.opf',
        content: `<package version="2.0" xmlns="http://www.idpf.org/2007/opf">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>EPUB 2 Книга</dc:title>
          </metadata>
          <manifest>
            <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
            <item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine toc="ncx"><itemref idref="c1"/></spine>
        </package>`,
      },
      {
        name: 'toc.ncx',
        content: `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/">
          <navMap>
            <navPoint id="p1"><navLabel><text>Часть I</text></navLabel><content src="c1.xhtml"/></navPoint>
          </navMap>
        </ncx>`,
      },
      {
        name: 'c1.xhtml',
        content: `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Текст EPUB 2</p></body></html>`,
      },
    ]);

    const book = await parseEpub(epub2);
    expect(book.metadata.title).toBe('EPUB 2 Книга');
    expect(book.toc[0].title).toBe('Часть I');
    expect((await book.loadChapter(0)).html).toContain('Текст EPUB 2');
    book.dispose();
  });

  it('rejects DRM-encrypted EPUBs with DRM_PROTECTED error code', async () => {
    const drmEpub = buildZip([
      {
        name: 'META-INF/encryption.xml',
        content: `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
          <enc:EncryptedData>
            <enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/>
          </enc:EncryptedData>
        </encryption>`,
      },
      {
        name: 'META-INF/container.xml',
        content: `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
          <rootfiles><rootfile full-path="book.opf"/></rootfiles>
        </container>`,
      },
    ]);

    await expect(parseEpub(drmEpub)).rejects.toMatchObject({
      code: 'DRM_PROTECTED',
    } satisfies Partial<BookParseError>);
  });
});
