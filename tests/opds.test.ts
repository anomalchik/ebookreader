import { describe, expect, it } from 'vitest';
import {
  applySearchTemplate,
  buildBasicAuthHeader,
  buildProxiedUrl,
} from '$lib/core/opds/opdsClient';
import { parseOpdsFeed, parseOpenSearchTemplate } from '$lib/core/opds/opdsParser';

const SAMPLE_OPDS_1_XML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Тестовый OPDS каталог</title>
  <link rel="search" type="application/opensearchdescription+xml" href="/opds/search.xml"/>
  <link rel="next" type="application/atom+xml;profile=opds-catalog" href="/opds?page=2"/>
  <entry>
    <id>urn:cat:classic</id>
    <title>Русская классика</title>
    <summary>Раздел классической литературы</summary>
    <link rel="subsection" type="application/atom+xml;profile=opds-catalog;kind=acquisition" href="/opds/classic"/>
  </entry>
  <entry>
    <id>urn:book:1</id>
    <title>Сибирская тетрадь</title>
    <author><name>Ф. М. Достоевский</name></author>
    <summary>&lt;p&gt;Записная книжка писателя.&lt;/p&gt;</summary>
    <link rel="http://opds-spec.org/image/thumbnail" type="image/jpeg" href="/covers/1.jpg"/>
    <link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="/books/1.epub"/>
    <link rel="http://opds-spec.org/acquisition" type="application/fb2+zip" href="/books/1.fb2.zip"/>
    <link rel="http://opds-spec.org/acquisition" type="application/pdf" href="/books/1.pdf"/>
  </entry>
</feed>`;

const SAMPLE_OPENSEARCH_XML = `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <Url type="application/atom+xml;profile=opds-catalog" template="/opds/search?q={searchTerms}"/>
</OpenSearchDescription>`;

const SAMPLE_OPDS_2_JSON = JSON.stringify({
  metadata: { title: 'OPDS 2 Feed' },
  links: [{ rel: 'next', href: '/v2?page=2' }],
  navigation: [{ title: 'Fiction', href: '/v2/fiction' }],
  publications: [
    {
      metadata: { title: 'Moby-Dick', author: { name: 'Herman Melville' } },
      images: [{ href: '/img/moby.jpg' }],
      links: [
        {
          rel: 'http://opds-spec.org/acquisition',
          type: 'application/epub+zip',
          href: '/dl/moby.epub',
        },
      ],
    },
  ],
});

describe('Self-written OPDS Client & Parser', () => {
  it('parses OPDS 1.2 Atom XML navigation, books, covers, and acquisitions', () => {
    const feed = parseOpdsFeed(SAMPLE_OPDS_1_XML, 'application/atom+xml', 'https://lib.example/opds');

    expect(feed.title).toBe('Тестовый OPDS каталог');
    expect(feed.nextUrl).toBe('https://lib.example/opds?page=2');
    expect(feed.openSearchDescUrl).toBe('https://lib.example/opds/search.xml');
    expect(feed.entries).toHaveLength(2);

    const folder = feed.entries[0];
    expect(folder.navigationHref).toBe('https://lib.example/opds/classic');
    expect(folder.acquisitions).toHaveLength(0);

    const book = feed.entries[1];
    expect(book.title).toBe('Сибирская тетрадь');
    expect(book.authors).toEqual(['Ф. М. Достоевский']);
    expect(book.summary).toBe('Записная книжка писателя.');
    expect(book.thumbnailUrl).toBe('https://lib.example/covers/1.jpg');
    expect(book.acquisitions.map((a) => [a.formatLabel, a.supported])).toEqual([
      ['EPUB', true],
      ['FB2.ZIP', true],
      ['PDF', false],
    ]);
  });

  it('parses OpenSearch description XML and applies search queries', () => {
    const template = parseOpenSearchTemplate(
      SAMPLE_OPENSEARCH_XML,
      'https://lib.example/opds/search.xml',
    );
    expect(template).toBe('https://lib.example/opds/search?q={searchTerms}');
    expect(applySearchTemplate(template!, 'Достоевский')).toBe(
      'https://lib.example/opds/search?q=%D0%94%D0%BE%D1%81%D1%82%D0%BE%D0%B5%D0%B2%D1%81%D0%BA%D0%B8%D0%B9',
    );
  });

  it('parses OPDS 2.0 JSON feeds', () => {
    const feed = parseOpdsFeed(
      SAMPLE_OPDS_2_JSON,
      'application/opds+json',
      'https://lib.example/v2',
    );
    expect(feed.title).toBe('OPDS 2 Feed');
    expect(feed.nextUrl).toBe('https://lib.example/v2?page=2');
    expect(feed.entries).toHaveLength(2);
    expect(feed.entries[0].navigationHref).toBe('https://lib.example/v2/fiction');
    expect(feed.entries[1].title).toBe('Moby-Dick');
    expect(feed.entries[1].acquisitions[0].formatLabel).toBe('EPUB');
  });

  it('builds direct, proxied URLs and Basic Auth headers accurately', () => {
    expect(buildProxiedUrl('https://lib.example/opds')).toBe('https://lib.example/opds');
    expect(
      buildProxiedUrl('https://lib.example/opds?a=1', 'https://proxy.dev/?url={url}'),
    ).toBe('https://proxy.dev/?url=https%3A%2F%2Flib.example%2Fopds%3Fa%3D1');
    expect(buildProxiedUrl('https://lib.example/opds', 'https://proxy.dev/get?u=')).toBe(
      'https://proxy.dev/get?u=https%3A%2F%2Flib.example%2Fopds',
    );
    expect(buildBasicAuthHeader('user', 'pass')).toBe('Basic dXNlcjpwYXNz');
  });
});
