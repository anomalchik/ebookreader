import type { TocItem } from '../book/types';
import { resolveRelativePath, splitHref } from './pathUtils';

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  return Array.from(parent.children).filter(
    (child) => child.localName.toLowerCase() === localName.toLowerCase(),
  );
}

function getAllByLocalName(root: Document | Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(root.getElementsByTagName('*')).filter(
    (el) => el.localName.toLowerCase() === target,
  );
}

function lookupChapterIndex(
  resolvedPath: string,
  spineIndexByPath: Map<string, number>,
): number {
  const exact = spineIndexByPath.get(resolvedPath);
  if (exact !== undefined) return exact;
  const lower = spineIndexByPath.get(resolvedPath.toLowerCase());
  if (lower !== undefined) return lower;
  return 0;
}

export function parseEpub3Nav(
  xhtml: string,
  navPath: string,
  spineIndexByPath: Map<string, number>,
): TocItem[] {
  const parser = new DOMParser();
  let doc = parser.parseFromString(xhtml, 'application/xhtml+xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    doc = parser.parseFromString(xhtml, 'text/html');
  }

  const navElements = getAllByLocalName(doc, 'nav');
  let tocNav = navElements.find((nav) => {
    for (const attr of Array.from(nav.attributes)) {
      if (
        (attr.localName === 'type' || attr.name === 'epub:type' || attr.name === 'role') &&
        /\btoc\b|doc-toc/i.test(attr.value)
      ) {
        return true;
      }
    }
    return false;
  });

  if (!tocNav) {
    tocNav = navElements.find((nav) => getDirectChildrenByLocalName(nav, 'ol').length > 0);
  }
  if (!tocNav) return [];

  const rootList = getDirectChildrenByLocalName(tocNav, 'ol')[0];
  if (!rootList) return [];

  let counter = 0;

  const parseList = (ol: Element): TocItem[] => {
    const items: TocItem[] = [];
    for (const li of getDirectChildrenByLocalName(ol, 'li')) {
      const link = getDirectChildrenByLocalName(li, 'a')[0];
      const span = getDirectChildrenByLocalName(li, 'span')[0];
      const labelEl = link ?? span;
      const title = (labelEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const nestedOl = getDirectChildrenByLocalName(li, 'ol')[0];
      const children = nestedOl ? parseList(nestedOl) : [];

      let chapterIndex = children[0]?.chapterIndex ?? 0;
      let anchor: string | undefined;

      const rawHref = link?.getAttribute('href');
      if (rawHref) {
        const { path, fragment } = splitHref(rawHref);
        const resolved = path ? resolveRelativePath(navPath, path) : navPath;
        chapterIndex = lookupChapterIndex(resolved, spineIndexByPath);
        anchor = fragment;
      }

      if (title || children.length > 0) {
        items.push({
          id: `toc-${counter++}`,
          title: title || `Раздел ${counter}`,
          chapterIndex,
          anchor,
          children,
        });
      }
    }
    return items;
  };

  return parseList(rootList);
}

export function parseEpub2Ncx(
  ncxXml: string,
  ncxPath: string,
  spineIndexByPath: Map<string, number>,
): TocItem[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(ncxXml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return [];
  }

  const navMap = getAllByLocalName(doc, 'navMap')[0];
  if (!navMap) return [];

  let counter = 0;

  const parseNavPoints = (parent: Element): TocItem[] => {
    const items: TocItem[] = [];
    for (const np of getDirectChildrenByLocalName(parent, 'navPoint')) {
      const navLabel = getDirectChildrenByLocalName(np, 'navLabel')[0];
      const textEl = navLabel ? getDirectChildrenByLocalName(navLabel, 'text')[0] : undefined;
      const contentEl = getDirectChildrenByLocalName(np, 'content')[0];

      const title = (textEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const src = contentEl?.getAttribute('src') ?? '';
      const children = parseNavPoints(np);

      let chapterIndex = children[0]?.chapterIndex ?? 0;
      let anchor: string | undefined;

      if (src) {
        const { path, fragment } = splitHref(src);
        const resolved = path ? resolveRelativePath(ncxPath, path) : ncxPath;
        chapterIndex = lookupChapterIndex(resolved, spineIndexByPath);
        anchor = fragment;
      }

      if (title || children.length > 0) {
        items.push({
          id: np.getAttribute('id') || `ncx-${counter++}`,
          title: title || `Раздел ${counter}`,
          chapterIndex,
          anchor,
          children,
        });
      }
    }
    return items;
  };

  return parseNavPoints(navMap);
}
