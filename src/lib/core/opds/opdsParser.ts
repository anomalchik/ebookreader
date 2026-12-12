import { OpdsError, type OpdsAcquisitionLink, type OpdsEntry, type OpdsFeed } from './types';

function resolveUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href.trim(), baseUrl).toString();
  } catch {
    return href.trim();
  }
}

function getDirectChildren(parent: Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(parent.children).filter((el) => el.localName.toLowerCase() === target);
}

function getFirstDirectChild(parent: Element, localName: string): Element | undefined {
  return getDirectChildren(parent, localName)[0];
}

function stripHtmlTags(raw: string): string {
  if (!raw.includes('<')) return raw.replace(/\s+/g, ' ').trim();
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${raw}</body>`, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function classifyFormat(
  mimeType: string,
  href: string,
): { formatLabel: string; supported: boolean } {
  const mime = mimeType.toLowerCase();
  const lowerHref = href.toLowerCase();

  if (mime.includes('epub') || lowerHref.endsWith('.epub')) {
    return { formatLabel: 'EPUB', supported: true };
  }
  if (
    mime.includes('fb2+zip') ||
    mime.includes('fictionbook+zip') ||
    lowerHref.endsWith('.fb2.zip')
  ) {
    return { formatLabel: 'FB2.ZIP', supported: true };
  }
  if (
    mime.includes('fb2') ||
    mime.includes('fictionbook') ||
    lowerHref.endsWith('.fb2')
  ) {
    return { formatLabel: 'FB2', supported: true };
  }
  if (mime === 'application/pdf' || lowerHref.endsWith('.pdf')) {
    return { formatLabel: 'PDF', supported: false };
  }
  if (mime.includes('mobipocket') || lowerHref.endsWith('.mobi')) {
    return { formatLabel: 'MOBI', supported: false };
  }

  return { formatLabel: mime.split('/').pop()?.toUpperCase() || 'FILE', supported: false };
}

export function parseOpenSearchTemplate(xml: string, baseUrl: string): string | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return null;

  const urlNodes = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName.toLowerCase() === 'url',
  );

  // Prefer Atom/OPDS response type
  const preferred =
    urlNodes.find((u) => (u.getAttribute('type') ?? '').toLowerCase().includes('atom+xml')) ??
    urlNodes.find((u) => u.hasAttribute('template'));

  const template = preferred?.getAttribute('template')?.trim();
  if (!template) return null;
  return resolveUrl(template, baseUrl);
}

function parseOpds1Xml(xml: string, baseUrl: string): OpdsFeed {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new OpdsError('PARSE_ERROR', 'Ошибка разбора XML-ленты OPDS');
  }

  const feedEl = doc.documentElement;
  if (!feedEl || feedEl.localName.toLowerCase() !== 'feed') {
    throw new OpdsError('PARSE_ERROR', 'Ответ сервера не является корректной OPDS Atom-лентой');
  }

  const title = (getFirstDirectChild(feedEl, 'title')?.textContent ?? '').trim() || 'OPDS';
  const subtitle =
    (getFirstDirectChild(feedEl, 'subtitle')?.textContent ?? '').trim() || undefined;

  let nextUrl: string | undefined;
  let prevUrl: string | undefined;
  let searchTemplate: string | undefined;
  let openSearchDescUrl: string | undefined;

  for (const link of getDirectChildren(feedEl, 'link')) {
    const rel = (link.getAttribute('rel') ?? '').toLowerCase();
    const type = (link.getAttribute('type') ?? '').toLowerCase();
    const href = link.getAttribute('href')?.trim();
    if (!href) continue;

    if (rel === 'next') {
      nextUrl = resolveUrl(href, baseUrl);
    } else if (rel === 'previous' || rel === 'prev') {
      prevUrl = resolveUrl(href, baseUrl);
    } else if (rel === 'search') {
      if (type.includes('opensearchdescription')) {
        openSearchDescUrl = resolveUrl(href, baseUrl);
      } else if (href.includes('{searchTerms}') || type.includes('atom+xml')) {
        searchTemplate = resolveUrl(href, baseUrl);
      }
    }
  }

  const entries: OpdsEntry[] = [];

  for (const entryEl of getDirectChildren(feedEl, 'entry')) {
    const id =
      (getFirstDirectChild(entryEl, 'id')?.textContent ?? '').trim() ||
      `entry-${entries.length}`;
    const entryTitle =
      (getFirstDirectChild(entryEl, 'title')?.textContent ?? '').replace(/\s+/g, ' ').trim() ||
      'Без названия';

    const authors = getDirectChildren(entryEl, 'author')
      .map((a) => (getFirstDirectChild(a, 'name')?.textContent ?? '').trim())
      .filter(Boolean);

    const summaryRaw =
      getFirstDirectChild(entryEl, 'summary')?.textContent ??
      getFirstDirectChild(entryEl, 'content')?.textContent ??
      '';
    const summary = summaryRaw ? stripHtmlTags(summaryRaw) : undefined;
    const updated = (getFirstDirectChild(entryEl, 'updated')?.textContent ?? '').trim() || undefined;

    let thumbnailUrl: string | undefined;
    let coverUrl: string | undefined;
    let navigationHref: string | undefined;
    const acquisitions: OpdsAcquisitionLink[] = [];

    for (const link of getDirectChildren(entryEl, 'link')) {
      const rel = (link.getAttribute('rel') ?? '').toLowerCase();
      const type = (link.getAttribute('type') ?? '').toLowerCase();
      const rawHref = link.getAttribute('href')?.trim();
      if (!rawHref) continue;

      const resolved = resolveUrl(rawHref, baseUrl);

      if (
        rel === 'http://opds-spec.org/image/thumbnail' ||
        rel === 'x-stanza-cover-image-thumbnail'
      ) {
        thumbnailUrl = resolved;
        continue;
      }

      if (rel === 'http://opds-spec.org/image' || rel === 'x-stanza-cover-image') {
        coverUrl = resolved;
        continue;
      }

      if (rel.startsWith('http://opds-spec.org/acquisition')) {
        const { formatLabel, supported } = classifyFormat(type, resolved);
        acquisitions.push({
          href: resolved,
          mimeType: type || 'application/octet-stream',
          formatLabel,
          supported,
          title: link.getAttribute('title')?.trim() || undefined,
        });
        continue;
      }

      if (
        !navigationHref &&
        (rel === 'subsection' ||
          rel === 'alternate' ||
          rel === '' ||
          rel.startsWith('http://opds-spec.org/sort')) &&
        (type.includes('application/atom+xml') || type.includes('opds-catalog'))
      ) {
        navigationHref = resolved;
      }
    }

    // Sort supported acquisitions first (EPUB, FB2, FB2.ZIP)
    acquisitions.sort((a, b) => Number(b.supported) - Number(a.supported));

    entries.push({
      id,
      title: entryTitle,
      authors,
      summary,
      thumbnailUrl: thumbnailUrl ?? coverUrl,
      coverUrl: coverUrl ?? thumbnailUrl,
      navigationHref: acquisitions.length === 0 ? navigationHref : navigationHref,
      acquisitions,
      updated,
    });
  }

  return {
    title,
    subtitle,
    url: baseUrl,
    entries,
    nextUrl,
    prevUrl,
    searchTemplate,
    openSearchDescUrl,
  };
}

interface Opds2Link {
  href?: string;
  rel?: string | string[];
  type?: string;
  title?: string;
  templated?: boolean;
}

interface Opds2Author {
  name?: string;
}

interface Opds2Publication {
  metadata?: {
    identifier?: string;
    title?: string;
    author?: string | Opds2Author | Array<string | Opds2Author>;
    description?: string;
    modified?: string;
  };
  links?: Opds2Link[];
  images?: Opds2Link[];
}

interface Opds2FeedJson {
  metadata?: { title?: string; subtitle?: string };
  links?: Opds2Link[];
  navigation?: Opds2Link[];
  publications?: Opds2Publication[];
}

function hasRel(link: Opds2Link, target: string): boolean {
  if (!link.rel) return false;
  const rels = Array.isArray(link.rel) ? link.rel : [link.rel];
  return rels.some((r) => r.toLowerCase() === target || r.toLowerCase().startsWith(target));
}

function extractOpds2Authors(
  author: string | Opds2Author | Array<string | Opds2Author> | undefined,
): string[] {
  if (!author) return [];
  const list = Array.isArray(author) ? author : [author];
  return list
    .map((item) => (typeof item === 'string' ? item : item?.name ?? ''))
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseOpds2Json(rawJson: string, baseUrl: string): OpdsFeed {
  let data: Opds2FeedJson;
  try {
    data = JSON.parse(rawJson) as Opds2FeedJson;
  } catch {
    throw new OpdsError('PARSE_ERROR', 'Ошибка разбора JSON-ленты OPDS 2.0');
  }

  const title = data.metadata?.title?.trim() || 'OPDS';
  const subtitle = data.metadata?.subtitle?.trim() || undefined;
  let nextUrl: string | undefined;
  let prevUrl: string | undefined;
  let searchTemplate: string | undefined;

  for (const link of data.links ?? []) {
    if (!link.href) continue;
    const resolved = resolveUrl(link.href, baseUrl);
    if (hasRel(link, 'next')) nextUrl = resolved;
    else if (hasRel(link, 'previous') || hasRel(link, 'prev')) prevUrl = resolved;
    else if (hasRel(link, 'search')) searchTemplate = resolved;
  }

  const entries: OpdsEntry[] = [];

  for (const nav of data.navigation ?? []) {
    if (!nav.href) continue;
    entries.push({
      id: `nav-${entries.length}`,
      title: nav.title?.trim() || nav.href,
      authors: [],
      navigationHref: resolveUrl(nav.href, baseUrl),
      acquisitions: [],
    });
  }

  for (const pub of data.publications ?? []) {
    const meta = pub.metadata ?? {};
    const acquisitions: OpdsAcquisitionLink[] = [];
    for (const link of pub.links ?? []) {
      if (!link.href) continue;
      if (hasRel(link, 'http://opds-spec.org/acquisition')) {
        const resolved = resolveUrl(link.href, baseUrl);
        const mime = link.type ?? 'application/octet-stream';
        const { formatLabel, supported } = classifyFormat(mime, resolved);
        acquisitions.push({
          href: resolved,
          mimeType: mime,
          formatLabel,
          supported,
          title: link.title,
        });
      }
    }
    const imgHref = pub.images?.[0]?.href;
    entries.push({
      id: meta.identifier || `pub-${entries.length}`,
      title: meta.title?.trim() || 'Без названия',
      authors: extractOpds2Authors(meta.author),
      summary: meta.description ? stripHtmlTags(meta.description) : undefined,
      thumbnailUrl: imgHref ? resolveUrl(imgHref, baseUrl) : undefined,
      coverUrl: imgHref ? resolveUrl(imgHref, baseUrl) : undefined,
      acquisitions: acquisitions.sort((a, b) => Number(b.supported) - Number(a.supported)),
      updated: meta.modified,
    });
  }

  return {
    title,
    subtitle,
    url: baseUrl,
    entries,
    nextUrl,
    prevUrl,
    searchTemplate,
  };
}

export function parseOpdsFeed(body: string, contentType: string, baseUrl: string): OpdsFeed {
  const trimmed = body.trimStart();
  if (contentType.toLowerCase().includes('json') || trimmed.startsWith('{')) {
    return parseOpds2Json(body, baseUrl);
  }
  return parseOpds1Xml(body, baseUrl);
}
