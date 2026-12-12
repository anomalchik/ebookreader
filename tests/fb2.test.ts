import { describe, expect, it } from 'vitest';
import { openBookFromBuffer } from '$lib/core/book/openBook';
import { detectXmlEncoding } from '$lib/core/fb2/encoding';
import { parseFb2 } from '$lib/core/fb2/fb2Parser';
import { buildZip } from './helpers/zipBuilder';

// 1x1 PNG in base64
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';

const SAMPLE_FB2 = `<?xml version="1.0" encoding="UTF-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <author>
        <first-name>Антон</first-name>
        <middle-name>Павлович</middle-name>
        <last-name>Чехов</last-name>
      </author>
      <book-title>Тестовый рассказ</book-title>
      <annotation><p>Аннотация рассказа.</p></annotation>
      <coverpage><image l:href="#cover.png"/></coverpage>
      <lang>ru</lang>
      <sequence name="Собрание сочинений" number="2"/>
    </title-info>
  </description>
  <body>
    <section id="ch1">
      <title><p>Глава первая</p></title>
      <epigraph><p>Краткость — сестра таланта.</p><text-author>Автор</text-author></epigraph>
      <p>Первый абзац с <emphasis>курсивом</emphasis> и сноской<a l:href="#n1" type="note">[1]</a>.</p>
      <p>Ссылка на <a l:href="#target-sec">вторую главу</a>.</p>
      <poem><stanza><v>Первая строка стиха</v><v>Вторая строка стиха</v></stanza></poem>
      <image l:href="#cover.png" alt="Иллюстрация"/>
      <section>
        <title><p>Подглава 1.1</p></title>
        <p>Текст подглавы.</p>
      </section>
    </section>
    <section id="target-sec">
      <title><p>Глава вторая</p></title>
      <p>Завершающий текст.</p>
    </section>
  </body>
  <body name="notes">
    <section id="n1">
      <title><p>1</p></title>
      <p>Подробное пояснение в сноске.</p>
    </section>
  </body>
  <binary id="cover.png" content-type="image/png">${TINY_PNG_B64}</binary>
</FictionBook>`;

function encodeWindows1251(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code >= 0x0410 && code <= 0x044f) {
      // А-я -> 0xC0..0xFF
      bytes.push(code - 0x0410 + 0xc0);
    } else if (code === 0x0401) {
      bytes.push(0xa8); // Ё
    } else if (code === 0x0451) {
      bytes.push(0xb8); // ё
    } else {
      bytes.push(0x3f);
    }
  }
  return new Uint8Array(bytes);
}

describe('FB2 Parser', () => {
  it('parses UTF-8 FB2 metadata, cover, nested TOC, HTML, images and footnotes', async () => {
    const bytes = new TextEncoder().encode(SAMPLE_FB2);
    const book = await openBookFromBuffer(bytes, 'story.fb2');

    expect(book.format).toBe('fb2');
    expect(book.metadata.title).toBe('Тестовый рассказ');
    expect(book.metadata.authors).toEqual(['Антон Павлович Чехов']);
    expect(book.metadata.series).toEqual({ name: 'Собрание сочинений', number: '2' });
    expect(book.metadata.coverBlob).toBeInstanceOf(Blob);

    expect(book.chapters).toHaveLength(2);
    expect(book.toc).toHaveLength(2);
    expect(book.toc[0].title).toBe('Глава первая');
    expect(book.toc[0].children).toHaveLength(1);
    expect(book.toc[0].children[0].title).toBe('Подглава 1.1');

    expect(book.notes['n1']).toContain('Подробное пояснение в сноске.');
    expect(book.resolveAnchor('target-sec')).toEqual({
      chapterIndex: 1,
      anchor: 'target-sec',
    });

    const ch1 = await book.loadChapter(0);
    expect(ch1.html).toContain('<em>курсивом</em>');
    expect(ch1.html).toContain('reader-note-ref');
    expect(ch1.html).toContain('data-note-id="n1"');
    expect(ch1.html).toContain('data-internal-chapter="1"');
    expect(ch1.html).toContain('fb2-poem');
    expect(ch1.html).toContain('blob:');
    expect(ch1.blockCount).toBeGreaterThan(3);

    book.dispose();
  });

  it('decodes windows-1251 encoded FB2 files accurately', async () => {
    const xmlWin1251 = `<?xml version="1.0" encoding="windows-1251"?>
      <FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">
        <description><title-info><book-title>Заголовок Кириллицей</book-title></title-info></description>
        <body><section><p>Привет из кодировки виндовс</p></section></body>
      </FictionBook>`;
    const rawBytes = encodeWindows1251(xmlWin1251);

    expect(detectXmlEncoding(rawBytes)).toBe('windows-1251');

    const book = await parseFb2(rawBytes);
    expect(book.metadata.title).toBe('Заголовок Кириллицей');
    const ch = await book.loadChapter(0);
    expect(ch.html).toContain('Привет из кодировки виндовс');
    book.dispose();
  });

  it('transparently unpacks and parses .fb2.zip archives', async () => {
    const zippedFb2 = buildZip([
      { name: 'Рассказ.fb2', content: SAMPLE_FB2, compress: true },
    ]);

    const book = await openBookFromBuffer(zippedFb2, 'story.fb2 (1).zip');
    expect(book.format).toBe('fb2');
    expect(book.metadata.title).toBe('Тестовый рассказ');
    expect(book.chapters).toHaveLength(2);
    book.dispose();
  });
});
