import { computeBookId } from '../book/hash';
import { sanitizeAndIndexChapterHtml } from '../book/sanitizer';
import {
  BookParseError,
  type AnchorTarget,
  type BookMetadata,
  type ChapterContent,
  type ChapterRef,
  type ParsedBook,
  type TocItem,
} from '../book/types';
import { ZipReader } from '../zip/zipReader';
import { Fb2BinaryLoader } from './binaryLoader';
import { decodeFb2Xml } from './encoding';
import { getFb2Href, renderFb2Element, type Fb2RenderContext } from './fb2ToHtml';

interface ChapterSource {
  id: string;
  title: string;
  elements: Element[];
  charLength: number;
}

function getDirectChildren(parent: Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(parent.children).filter((el) => el.localName.toLowerCase() === target);
}

function getFirstDirectChild(parent: Element, localName: string): Element | undefined {
  return getDirectChildren(parent, localName)[0];
}

function getDirectText(parent: Element | undefined, localName: string): string | undefined {
  if (!parent) return undefined;
  const child = getFirstDirectChild(parent, localName);
  const text = child?.textContent?.replace(/\s+/g, ' ').trim();
  return text || undefined;
}

function extractTitleFromSection(section: Element): string | undefined {
  const titleEl = getFirstDirectChild(section, 'title');
  if (!titleEl) return undefined;
  const paragraphs = getDirectChildren(titleEl, 'p')
    .map((p) => (p.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (paragraphs.length > 0) return paragraphs.join(' — ');
  const fallback = (titleEl.textContent ?? '').replace(/\s+/g, ' ').trim();
  return fallback || undefined;
}

function formatAuthor(authorEl: Element): string | null {
  const first = getDirectText(authorEl, 'first-name');
  const middle = getDirectText(authorEl, 'middle-name');
  const last = getDirectText(authorEl, 'last-name');
  const parts = [first, middle, last].filter(Boolean);
  if (parts.length > 0) return parts.join(' ');
  return getDirectText(authorEl, 'nickname') ?? null;
}

function parseFb2Document(xmlText: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length === 0) {
    return doc;
  }

  // Fallback: attempt mild cleanup of unescaped ampersands common in hand-edited FB2 files
  const fixedXml = xmlText.replace(
    /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g,
    '&amp;',
  );
  const retryDoc = parser.parseFromString(fixedXml, 'application/xml');
  if (retryDoc.getElementsByTagName('parsererror').length === 0) {
    return retryDoc;
  }

  throw new BookParseError('INVALID_XML', 'Не удалось разобрать XML-структуру файла FB2');
}

export async function parseFb2(
  buffer: ArrayBuffer | Uint8Array,
  fallbackTitle = 'Без названия',
): Promise<ParsedBook> {
  const rawBytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let xmlBytes = rawBytes;

  // Transparently unpack .fb2.zip archives using our custom ZipReader
  if (ZipReader.isZip(rawBytes)) {
    let zip: ZipReader;
    try {
      zip = ZipReader.fromBuffer(rawBytes);
    } catch (err) {
      throw new BookParseError(
        'CORRUPTED_ARCHIVE',
        err instanceof Error ? err.message : 'Не удалось открыть ZIP-архив FB2',
      );
    }

    const fb2Entry = zip
      .listEntries()
      .find((entry) => !entry.isDirectory && entry.name.toLowerCase().endsWith('.fb2'));

    if (!fb2Entry) {
      throw new BookParseError('UNSUPPORTED_FORMAT', 'В ZIP-архиве не найден файл .fb2');
    }

    xmlBytes = await zip.readBytes(fb2Entry.name);
  }

  const xmlText = decodeFb2Xml(xmlBytes);
  const doc = parseFb2Document(xmlText);
  const root = doc.documentElement;

  if (!root || root.localName.toLowerCase() !== 'fictionbook') {
    throw new BookParseError('UNSUPPORTED_FORMAT', 'Файл не является корректным документом FB2');
  }

  // 1. Register all <binary> resources lazily
  const binaries = new Fb2BinaryLoader();
  for (const bin of getDirectChildren(root, 'binary')) {
    const id = bin.getAttribute('id') ?? '';
    const contentType = bin.getAttribute('content-type') ?? 'image/jpeg';
    const base64 = bin.textContent ?? '';
    if (id && base64.trim()) {
      binaries.add(id, contentType, base64);
    }
  }

  // 2. Parse <description> metadata
  const descEl = getFirstDirectChild(root, 'description');
  const titleInfo = descEl ? getFirstDirectChild(descEl, 'title-info') : undefined;
  const publishInfo = descEl ? getFirstDirectChild(descEl, 'publish-info') : undefined;
  const docInfo = descEl ? getFirstDirectChild(descEl, 'document-info') : undefined;

  const title = getDirectText(titleInfo, 'book-title') ?? fallbackTitle;
  const authors = titleInfo
    ? getDirectChildren(titleInfo, 'author')
        .map(formatAuthor)
        .filter((a): a is string => Boolean(a))
    : [];
  const language = getDirectText(titleInfo, 'lang');
  const annotationEl = titleInfo ? getFirstDirectChild(titleInfo, 'annotation') : undefined;
  const description = annotationEl
    ? (annotationEl.textContent ?? '').replace(/\s+/g, ' ').trim() || undefined
    : undefined;
  const publisher = getDirectText(publishInfo, 'publisher');
  const date = getDirectText(titleInfo, 'date') ?? getDirectText(publishInfo, 'year');
  const identifier = getDirectText(docInfo, 'id');

  const sequenceEl = titleInfo ? getFirstDirectChild(titleInfo, 'sequence') : undefined;
  const seriesName = sequenceEl?.getAttribute('name')?.trim();
  const seriesNumber = sequenceEl?.getAttribute('number')?.trim();
  const series = seriesName ? { name: seriesName, number: seriesNumber || undefined } : undefined;

  let coverBlob: Blob | undefined;
  let coverMimeType: string | undefined;
  const coverPage = titleInfo ? getFirstDirectChild(titleInfo, 'coverpage') : undefined;
  const coverImg = coverPage ? getFirstDirectChild(coverPage, 'image') : undefined;
  const coverRef = coverImg ? getFb2Href(coverImg) : null;
  if (coverRef) {
    const coverResult = binaries.getBlob(coverRef);
    if (coverResult) {
      coverBlob = coverResult.blob;
      coverMimeType = coverResult.contentType;
    }
  }

  const metadata: BookMetadata = {
    title,
    authors,
    language,
    description,
    publisher,
    date,
    identifier,
    series,
    coverBlob,
    coverMimeType,
  };

  // 3. Separate main <body> from notes/comments <body>
  const bodies = getDirectChildren(root, 'body');
  if (bodies.length === 0) {
    throw new BookParseError('EMPTY_BOOK', 'В файле FB2 отсутствует основной текст (<body>)');
  }

  const mainBodies: Element[] = [];
  const notesBodies: Element[] = [];

  for (const body of bodies) {
    const bodyName = (body.getAttribute('name') ?? '').toLowerCase();
    if (bodyName === 'notes' || bodyName === 'comments') {
      notesBodies.push(body);
    } else {
      mainBodies.push(body);
    }
  }

  if (mainBodies.length === 0) {
    mainBodies.push(bodies[0]);
  }

  // 4. Parse notes bodies into dictionary
  const noteIds = new Set<string>();
  const notes: Record<string, string> = {};
  const noteRenderCtx: Fb2RenderContext = {
    binaries,
    noteIds,
    anchorToChapter: new Map(),
  };

  for (const notesBody of notesBodies) {
    const noteSections = Array.from(notesBody.getElementsByTagName('*')).filter(
      (el) => el.localName.toLowerCase() === 'section' && el.hasAttribute('id'),
    );
    for (const sec of noteSections) {
      const noteId = sec.getAttribute('id')?.trim();
      if (!noteId) continue;
      noteIds.add(noteId);
    }
  }

  for (const notesBody of notesBodies) {
    const noteSections = Array.from(notesBody.getElementsByTagName('*')).filter(
      (el) => el.localName.toLowerCase() === 'section' && el.hasAttribute('id'),
    );
    for (const sec of noteSections) {
      const noteId = sec.getAttribute('id')?.trim();
      if (!noteId) continue;
      const rawHtml = renderFb2Element(sec, noteRenderCtx, 4);
      notes[noteId] = sanitizeAndIndexChapterHtml(rawHtml).html;
    }
  }

  // 5. Split main bodies into logical chapters
  const chapterSources: ChapterSource[] = [];

  for (const body of mainBodies) {
    const directChildren = Array.from(body.children);
    const preamble: Element[] = [];
    const sections: Element[] = [];

    for (const child of directChildren) {
      if (child.localName.toLowerCase() === 'section') {
        sections.push(child);
      } else if (sections.length === 0) {
        preamble.push(child);
      } else {
        sections.push(child);
      }
    }

    if (sections.length === 0) {
      if (preamble.length > 0) {
        const textLen = preamble.reduce(
          (acc, el) => acc + (el.textContent ?? '').replace(/\s+/g, ' ').trim().length,
          0,
        );
        chapterSources.push({
          id: `fb2-ch-${chapterSources.length}`,
          title: metadata.title,
          elements: preamble,
          charLength: Math.max(1, textLen),
        });
      }
      continue;
    }

    sections.forEach((sec, idx) => {
      const elements = idx === 0 && preamble.length > 0 ? [...preamble, sec] : [sec];
      const secTitle =
        extractTitleFromSection(sec) ??
        (idx === 0 && chapterSources.length === 0 ? metadata.title : `Глава ${chapterSources.length + 1}`);
      const textLen = elements.reduce(
        (acc, el) => acc + (el.textContent ?? '').replace(/\s+/g, ' ').trim().length,
        0,
      );
      chapterSources.push({
        id: sec.getAttribute('id') || `fb2-ch-${chapterSources.length}`,
        title: secTitle,
        elements,
        charLength: Math.max(1, textLen),
      });
    });
  }

  if (chapterSources.length === 0) {
    throw new BookParseError('EMPTY_BOOK', 'В файле FB2 не найдено глав для чтения');
  }

  // 6. Build TOC tree & index all anchor IDs across chapters
  const anchorMap = new Map<string, AnchorTarget>();
  const anchorToChapter = new Map<string, number>();
  let tocCounter = 0;

  function buildNestedToc(section: Element, chapterIndex: number): TocItem[] {
    const nested: TocItem[] = [];
    for (const childSec of getDirectChildren(section, 'section')) {
      const childTitle = extractTitleFromSection(childSec);
      if (childTitle) {
        let secId = childSec.getAttribute('id');
        if (!secId) {
          secId = `fb2-sub-${chapterIndex}-${tocCounter}`;
          childSec.setAttribute('id', secId);
        }
        anchorMap.set(secId, { chapterIndex, anchor: secId });
        anchorToChapter.set(secId, chapterIndex);

        nested.push({
          id: `toc-${tocCounter++}`,
          title: childTitle,
          chapterIndex,
          anchor: secId,
          children: buildNestedToc(childSec, chapterIndex),
        });
      } else {
        nested.push(...buildNestedToc(childSec, chapterIndex));
      }
    }
    return nested;
  }

  const toc: TocItem[] = [];
  const chapters: ChapterRef[] = [];

  chapterSources.forEach((src, chapterIndex) => {
    chapters.push({
      index: chapterIndex,
      id: src.id,
      title: src.title,
      href: `#${src.id}`,
      charLength: src.charLength,
    });

    // Index all existing id attributes inside chapter elements
    for (const el of src.elements) {
      const ownId = el.getAttribute('id');
      if (ownId) {
        anchorMap.set(ownId, { chapterIndex, anchor: ownId });
        anchorToChapter.set(ownId, chapterIndex);
      }
      for (const descendant of Array.from(el.getElementsByTagName('*'))) {
        const descId = descendant.getAttribute('id');
        if (descId) {
          anchorMap.set(descId, { chapterIndex, anchor: descId });
          anchorToChapter.set(descId, chapterIndex);
        }
      }
    }

    const mainSection = src.elements.find((el) => el.localName.toLowerCase() === 'section');
    const children = mainSection ? buildNestedToc(mainSection, chapterIndex) : [];

    toc.push({
      id: `toc-${tocCounter++}`,
      title: src.title,
      chapterIndex,
      children,
    });
  });

  // 7. Lazy chapter rendering with cache
  const chapterCache = new Map<number, ChapterContent>();
  const renderCtx: Fb2RenderContext = {
    binaries,
    noteIds,
    anchorToChapter,
  };

  async function loadChapter(index: number): Promise<ChapterContent> {
    if (index < 0 || index >= chapterSources.length) {
      throw new RangeError(`Индекс главы вне диапазона: ${index}`);
    }

    const cached = chapterCache.get(index);
    if (cached) return cached;

    const src = chapterSources[index];
    const rawHtml = src.elements.map((el) => renderFb2Element(el, renderCtx, 2)).join('\n');
    const indexed = sanitizeAndIndexChapterHtml(rawHtml);

    const content: ChapterContent = {
      index,
      id: src.id,
      title: src.title,
      html: indexed.html,
      styles: [],
      blockCount: indexed.blockCount,
      textLength: indexed.textLength,
    };

    chapterCache.set(index, content);
    return content;
  }

  function resolveAnchor(anchorId: string): AnchorTarget | null {
    const clean = anchorId.replace(/^#/, '');
    return anchorMap.get(clean) ?? null;
  }

  function dispose(): void {
    binaries.dispose();
    chapterCache.clear();
  }

  const id = await computeBookId(buffer);

  return {
    id,
    format: 'fb2',
    metadata,
    toc,
    chapters,
    notes,
    loadChapter,
    resolveAnchor,
    dispose,
  };
}
