import { computeBookId } from '../book/hash';
import { sanitizeAndIndexChapterHtml, sanitizeCss } from '../book/sanitizer';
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
import {
  guessMimeType,
  normalizePosixPath,
  resolveRelativePath,
  splitHref,
} from './pathUtils';
import { parseEpub2Ncx, parseEpub3Nav } from './tocParser';

interface ManifestItem {
  id: string;
  href: string;
  resolvedPath: string;
  mediaType: string;
  properties: string[];
}

const FONT_OBFUSCATION_ALGORITHMS = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#rc',
]);

function getAllByLocalName(root: Document | Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(root.getElementsByTagName('*')).filter(
    (el) => el.localName.toLowerCase() === target,
  );
}

function getFirstText(root: Document | Element, localName: string): string | undefined {
  const el = getAllByLocalName(root, localName)[0];
  const text = el?.textContent?.replace(/\s+/g, ' ').trim();
  return text || undefined;
}

function parseXmlDocument(xml: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new BookParseError('INVALID_XML', 'Ошибка разбора XML структуры EPUB');
  }
  return doc;
}

function parseXhtmlDocument(raw: string): Document {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(raw, 'application/xhtml+xml');
  if (xmlDoc.getElementsByTagName('parsererror').length === 0 && xmlDoc.body) {
    return xmlDoc;
  }
  return parser.parseFromString(raw, 'text/html');
}

function extractPlainTextLength(html: string): number {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.length;
}

function extractIdsFromHtml(html: string): string[] {
  const ids: string[] = [];
  const regex = /\bid\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    if (match[1]) ids.push(match[1]);
  }
  return ids;
}

function findTitleInToc(toc: TocItem[], chapterIndex: number): string | undefined {
  for (const item of toc) {
    if (item.chapterIndex === chapterIndex && !item.anchor) {
      return item.title;
    }
    const nested = findTitleInToc(item.children, chapterIndex);
    if (nested) return nested;
  }
  for (const item of toc) {
    if (item.chapterIndex === chapterIndex) return item.title;
  }
  return undefined;
}

async function checkForDrm(zip: ZipReader): Promise<void> {
  if (!zip.has('META-INF/encryption.xml')) return;

  try {
    const xml = await zip.readText('META-INF/encryption.xml');
    const doc = parseXmlDocument(xml);
    const encryptedItems = getAllByLocalName(doc, 'EncryptedData');
    for (const item of encryptedItems) {
      const method = getAllByLocalName(item, 'EncryptionMethod')[0];
      const algorithm = (method?.getAttribute('Algorithm') ?? '').toLowerCase();
      if (!FONT_OBFUSCATION_ALGORITHMS.has(algorithm)) {
        throw new BookParseError(
          'DRM_PROTECTED',
          'Книга защищена DRM-шифрованием и не может быть открыта',
        );
      }
    }
  } catch (err) {
    if (err instanceof BookParseError) throw err;
  }
}

export async function parseEpub(
  buffer: ArrayBuffer | Uint8Array,
  fallbackTitle = 'Без названия',
): Promise<ParsedBook> {
  let zip: ZipReader;
  try {
    zip = ZipReader.fromBuffer(buffer);
  } catch (err) {
    throw new BookParseError(
      'CORRUPTED_ARCHIVE',
      err instanceof Error ? err.message : 'Не удалось открыть EPUB-архив',
    );
  }

  await checkForDrm(zip);

  if (!zip.has('META-INF/container.xml')) {
    throw new BookParseError('INVALID_XML', 'В EPUB отсутствует META-INF/container.xml');
  }

  const containerXml = await zip.readText('META-INF/container.xml');
  const containerDoc = parseXmlDocument(containerXml);
  const rootfile = getAllByLocalName(containerDoc, 'rootfile')[0];
  const opfPath = normalizePosixPath(rootfile?.getAttribute('full-path') ?? '');

  if (!opfPath || !zip.has(opfPath)) {
    throw new BookParseError('INVALID_XML', 'Не найден OPF-файл описания книги');
  }

  const opfXml = await zip.readText(opfPath);
  const opfDoc = parseXmlDocument(opfXml);

  // 1. Parse Manifest
  const manifestById = new Map<string, ManifestItem>();
  const manifestByPath = new Map<string, ManifestItem>();
  for (const el of getAllByLocalName(opfDoc, 'item')) {
    const id = el.getAttribute('id') ?? '';
    const href = el.getAttribute('href') ?? '';
    const mediaType = el.getAttribute('media-type') ?? guessMimeType(href);
    const properties = (el.getAttribute('properties') ?? '')
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!id || !href) continue;
    const resolvedPath = resolveRelativePath(opfPath, href);
    const item: ManifestItem = { id, href, resolvedPath, mediaType, properties };
    manifestById.set(id, item);
    manifestByPath.set(resolvedPath, item);
    manifestByPath.set(resolvedPath.toLowerCase(), item);
  }

  // 2. Parse Metadata
  const metadataEl = getAllByLocalName(opfDoc, 'metadata')[0] ?? opfDoc;
  const title = getFirstText(metadataEl, 'title') ?? fallbackTitle;
  const authors = getAllByLocalName(metadataEl, 'creator')
    .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const language = getFirstText(metadataEl, 'language');
  const description = getFirstText(metadataEl, 'description');
  const publisher = getFirstText(metadataEl, 'publisher');
  const date = getFirstText(metadataEl, 'date');
  const identifier = getFirstText(metadataEl, 'identifier');

  // 3. Cover Image Extraction
  let coverItem: ManifestItem | undefined = Array.from(manifestById.values()).find((item) =>
    item.properties.includes('cover-image'),
  );

  if (!coverItem) {
    const coverMeta = getAllByLocalName(metadataEl, 'meta').find(
      (m) => (m.getAttribute('name') ?? '').toLowerCase() === 'cover',
    );
    const coverId = coverMeta?.getAttribute('content');
    if (coverId) {
      coverItem = manifestById.get(coverId);
    }
  }

  if (!coverItem) {
    coverItem = Array.from(manifestById.values()).find(
      (item) =>
        item.mediaType.startsWith('image/') &&
        (item.id.toLowerCase().includes('cover') ||
          item.resolvedPath.toLowerCase().includes('cover')),
    );
  }

  let coverBlob: Blob | undefined;
  let coverMimeType: string | undefined;
  if (coverItem && zip.has(coverItem.resolvedPath)) {
    try {
      const coverBytes = await zip.readBytes(coverItem.resolvedPath);
      const safeBytes = new Uint8Array(coverBytes.byteLength);
      safeBytes.set(coverBytes);
      coverMimeType = coverItem.mediaType || guessMimeType(coverItem.resolvedPath);
      coverBlob = new Blob([safeBytes], { type: coverMimeType });
    } catch {
      // Ignore unreadable cover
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
    coverBlob,
    coverMimeType,
  };

  // 4. Parse Spine
  const spineEl = getAllByLocalName(opfDoc, 'spine')[0];
  if (!spineEl) {
    throw new BookParseError('EMPTY_BOOK', 'В EPUB отсутствует раздел spine');
  }

  const spineItems: ManifestItem[] = [];
  const spineIndexByPath = new Map<string, number>();

  for (const itemref of getAllByLocalName(spineEl, 'itemref')) {
    const idref = itemref.getAttribute('idref');
    if (!idref) continue;
    const item = manifestById.get(idref);
    if (!item || !zip.has(item.resolvedPath)) continue;

    const idx = spineItems.length;
    spineItems.push(item);
    spineIndexByPath.set(item.resolvedPath, idx);
    spineIndexByPath.set(item.resolvedPath.toLowerCase(), idx);
  }

  if (spineItems.length === 0) {
    throw new BookParseError('EMPTY_BOOK', 'В EPUB не найдено ни одной главы для чтения');
  }

  // 5. Parse Table of Contents (EPUB 3 nav -> EPUB 2 ncx)
  let toc: TocItem[] = [];
  const navItem = Array.from(manifestById.values()).find((item) =>
    item.properties.includes('nav'),
  );
  if (navItem && zip.has(navItem.resolvedPath)) {
    try {
      const navXhtml = await zip.readText(navItem.resolvedPath);
      toc = parseEpub3Nav(navXhtml, navItem.resolvedPath, spineIndexByPath);
    } catch {
      toc = [];
    }
  }

  if (toc.length === 0) {
    const ncxId = spineEl.getAttribute('toc');
    const ncxItem =
      (ncxId ? manifestById.get(ncxId) : undefined) ??
      Array.from(manifestById.values()).find(
        (item) =>
          item.mediaType === 'application/x-dtbncx+xml' ||
          item.resolvedPath.toLowerCase().endsWith('.ncx'),
      );

    if (ncxItem && zip.has(ncxItem.resolvedPath)) {
      try {
        const ncxXml = await zip.readText(ncxItem.resolvedPath);
        toc = parseEpub2Ncx(ncxXml, ncxItem.resolvedPath, spineIndexByPath);
      } catch {
        toc = [];
      }
    }
  }

  // 6. Lightweight index of chapter lengths & anchor map
  const chapters: ChapterRef[] = [];
  const anchorMap = new Map<string, AnchorTarget>();
  const notes: Record<string, string> = {};

  for (let i = 0; i < spineItems.length; i++) {
    const item = spineItems[i];
    const rawHtml = await zip.readText(item.resolvedPath);
    const charLength = Math.max(1, extractPlainTextLength(rawHtml));
    const chapterTitle = findTitleInToc(toc, i) ?? `Глава ${i + 1}`;

    chapters.push({
      index: i,
      id: item.id,
      title: chapterTitle,
      href: item.resolvedPath,
      charLength,
    });

    for (const id of extractIdsFromHtml(rawHtml)) {
      if (!anchorMap.has(id)) {
        anchorMap.set(id, { chapterIndex: i, anchor: id });
      }
      anchorMap.set(`${item.resolvedPath}#${id}`, { chapterIndex: i, anchor: id });
    }
  }

  // Fallback TOC if book had neither nav nor ncx
  if (toc.length === 0) {
    toc = chapters.map((ch) => ({
      id: `ch-${ch.index}`,
      title: ch.title,
      chapterIndex: ch.index,
      children: [],
    }));
  }

  // 7. Resource Blob URL Manager & Lazy Chapter Loader
  const blobUrlCache = new Map<string, string>();
  const chapterCache = new Map<number, ChapterContent>();
  const cssCache = new Map<string, string>();

  async function getResourceBlobUrl(resolvedPath: string): Promise<string | null> {
    const existing = blobUrlCache.get(resolvedPath);
    if (existing) return existing;
    if (!zip.has(resolvedPath)) return null;

    const bytes = await zip.readBytes(resolvedPath);
    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);
    const manifestItem =
      manifestByPath.get(resolvedPath) ?? manifestByPath.get(resolvedPath.toLowerCase());
    const mimeType = manifestItem?.mediaType || guessMimeType(resolvedPath);
    const blob = new Blob([safeBytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    blobUrlCache.set(resolvedPath, url);
    return url;
  }

  async function getScopedCss(resolvedPath: string): Promise<string> {
    const cached = cssCache.get(resolvedPath);
    if (cached !== undefined) return cached;
    if (!zip.has(resolvedPath)) return '';
    const rawCss = await zip.readText(resolvedPath);
    const scoped = sanitizeCss(rawCss, '.reader-content');
    cssCache.set(resolvedPath, scoped);
    return scoped;
  }

  async function loadChapter(index: number): Promise<ChapterContent> {
    if (index < 0 || index >= chapters.length) {
      throw new RangeError(`Индекс главы вне диапазона: ${index}`);
    }

    const cached = chapterCache.get(index);
    if (cached) return cached;

    const chapterRef = chapters[index];
    const rawXhtml = await zip.readText(chapterRef.href);
    const doc = parseXhtmlDocument(rawXhtml);

    // Collect stylesheets linked or embedded in this chapter
    const styles: string[] = [];
    for (const link of Array.from(doc.querySelectorAll('link[rel~="stylesheet"]'))) {
      const href = link.getAttribute('href');
      if (!href) continue;
      const cssPath = resolveRelativePath(chapterRef.href, href);
      const scoped = await getScopedCss(cssPath);
      if (scoped) styles.push(scoped);
    }
    for (const styleEl of Array.from(doc.querySelectorAll('style'))) {
      const scoped = sanitizeCss(styleEl.textContent ?? '', '.reader-content');
      if (scoped) styles.push(scoped);
    }

    const body = doc.body ?? doc.documentElement;

    // Resolve images (<img src> and <svg><image href/xlink:href>)
    for (const img of Array.from(body.querySelectorAll('img'))) {
      const src = img.getAttribute('src');
      if (!src || /^(https?:|data:|blob:)/i.test(src.trim())) continue;
      const imgPath = resolveRelativePath(chapterRef.href, src);
      const blobUrl = await getResourceBlobUrl(imgPath);
      if (blobUrl) {
        img.setAttribute('src', blobUrl);
      }
    }

    for (const svgImg of getAllByLocalName(body, 'image')) {
      const href =
        svgImg.getAttribute('xlink:href') ??
        svgImg.getAttribute('href') ??
        svgImg.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      if (!href || /^(https?:|data:|blob:)/i.test(href.trim())) continue;
      const imgPath = resolveRelativePath(chapterRef.href, href);
      const blobUrl = await getResourceBlobUrl(imgPath);
      if (blobUrl) {
        // Replace single-image SVG wrappers with clean <img> for reliable pagination
        const parentSvg = svgImg.closest('svg');
        if (parentSvg && parentSvg.querySelectorAll('path,rect,circle,polygon,text').length === 0) {
          const replacement = doc.createElement('img');
          replacement.setAttribute('src', blobUrl);
          replacement.setAttribute('alt', svgImg.getAttribute('alt') ?? '');
          parentSvg.replaceWith(replacement);
        } else {
          svgImg.setAttribute('href', blobUrl);
          svgImg.setAttribute('xlink:href', blobUrl);
        }
      }
    }

    // Rewrite internal links & detect footnotes
    for (const link of Array.from(body.querySelectorAll('a[href]'))) {
      const rawHref = (link.getAttribute('href') ?? '').trim();
      if (!rawHref || /^(https?:|mailto:)/i.test(rawHref)) continue;

      const { path, fragment } = splitHref(rawHref);
      const targetPath = path ? resolveRelativePath(chapterRef.href, path) : chapterRef.href;
      const targetChapterIdx =
        spineIndexByPath.get(targetPath) ?? spineIndexByPath.get(targetPath.toLowerCase());

      if (targetChapterIdx !== undefined) {
        link.setAttribute('data-internal-chapter', String(targetChapterIdx));
        if (fragment) {
          link.setAttribute('data-internal-anchor', fragment);
        }

        const epubType =
          link.getAttribute('epub:type') ?? link.getAttribute('role') ?? '';
        const isNoteref = /noteref|doc-noteref/i.test(epubType);
        if (isNoteref && fragment) {
          link.setAttribute('data-note-id', `${targetPath}#${fragment}`);
          link.classList.add('reader-note-ref');
        } else {
          link.classList.add('reader-internal-link');
        }
      }
    }

    // Collect EPUB 3 footnotes defined in this chapter into notes dictionary
    for (const aside of Array.from(body.querySelectorAll('[id]'))) {
      const epubType = aside.getAttribute('epub:type') ?? aside.getAttribute('role') ?? '';
      if (/footnote|endnote|rearnote|doc-footnote|doc-endnote/i.test(epubType)) {
        const noteId = aside.getAttribute('id');
        if (noteId) {
          const indexedNote = sanitizeAndIndexChapterHtml(aside.innerHTML);
          notes[`${chapterRef.href}#${noteId}`] = indexedNote.html;
          if (!notes[noteId]) {
            notes[noteId] = indexedNote.html;
          }
        }
      }
    }

    const indexed = sanitizeAndIndexChapterHtml(body.innerHTML);
    const content: ChapterContent = {
      index,
      id: chapterRef.id,
      title: chapterRef.title,
      html: indexed.html,
      styles,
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
    for (const url of blobUrlCache.values()) {
      URL.revokeObjectURL(url);
    }
    blobUrlCache.clear();
    chapterCache.clear();
    cssCache.clear();
  }

  const id = await computeBookId(buffer);

  return {
    id,
    format: 'epub',
    metadata,
    toc,
    chapters,
    notes,
    loadChapter,
    resolveAnchor,
    dispose,
  };
}
