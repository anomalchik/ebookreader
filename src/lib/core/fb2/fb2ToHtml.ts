import { escapeHtml } from '../book/sanitizer';
import type { Fb2BinaryLoader } from './binaryLoader';

export interface Fb2RenderContext {
  binaries: Fb2BinaryLoader;
  noteIds: Set<string>;
  anchorToChapter: Map<string, number>;
}

export function getFb2Href(el: Element): string | null {
  for (const attr of Array.from(el.attributes)) {
    if (attr.localName === 'href' || attr.name === 'l:href' || attr.name === 'xlink:href') {
      return attr.value.trim() || null;
    }
  }
  return null;
}

function renderAttrId(el: Element): string {
  const id = el.getAttribute('id');
  return id ? ` id="${escapeHtml(id)}"` : '';
}

function renderTitleText(el: Element): string {
  return Array.from(el.childNodes)
    .map((child) => {
      if (child.nodeType === 3) return escapeHtml(child.textContent ?? '');
      if (child.nodeType === 1) {
        const tag = (child as Element).localName.toLowerCase();
        if (tag === 'p') return renderInlineChildren(child as Element, null);
        if (tag === 'empty-line') return '<br />';
        return renderInlineChildren(child as Element, null);
      }
      return '';
    })
    .filter(Boolean)
    .join('<br />');
}

function renderInlineChildren(el: Element, ctx: Fb2RenderContext | null): string {
  return Array.from(el.childNodes)
    .map((node) => renderNode(node, ctx, true, 2))
    .join('');
}

function renderChildren(el: Element, ctx: Fb2RenderContext | null, depth: number): string {
  return Array.from(el.childNodes)
    .map((node) => renderNode(node, ctx, false, depth))
    .join('');
}

export function renderFb2Element(
  el: Element,
  ctx: Fb2RenderContext,
  headingDepth = 2,
): string {
  return renderNode(el, ctx, false, headingDepth);
}

function renderNode(
  node: ChildNode,
  ctx: Fb2RenderContext | null,
  inline: boolean,
  depth: number,
): string {
  if (node.nodeType === 3 /* TEXT_NODE */) {
    return escapeHtml(node.textContent ?? '');
  }

  if (node.nodeType !== 1 /* ELEMENT_NODE */) {
    return '';
  }

  const el = node as Element;
  const tag = el.localName.toLowerCase();
  const idAttr = renderAttrId(el);

  switch (tag) {
    case 'section': {
      const nextDepth = Math.min(depth + 1, 6);
      return `<section${idAttr} class="fb2-section">${renderChildren(el, ctx, nextDepth)}</section>`;
    }

    case 'title': {
      const level = Math.min(Math.max(depth, 2), 6);
      const inner = ctx
        ? Array.from(el.childNodes)
            .map((child) => {
              if (child.nodeType === 1 && (child as Element).localName.toLowerCase() === 'p') {
                return renderInlineChildren(child as Element, ctx);
              }
              if (
                child.nodeType === 1 &&
                (child as Element).localName.toLowerCase() === 'empty-line'
              ) {
                return '<br />';
              }
              return renderNode(child, ctx, true, depth);
            })
            .filter((part) => part.trim().length > 0)
            .join('<br />')
        : renderTitleText(el);
      return `<h${level}${idAttr} class="fb2-title">${inner}</h${level}>`;
    }

    case 'subtitle':
      return `<h4${idAttr} class="fb2-subtitle">${renderInlineChildren(el, ctx)}</h4>`;

    case 'p':
      return `<p${idAttr}>${renderInlineChildren(el, ctx)}</p>`;

    case 'empty-line':
      return '<div class="fb2-empty-line" aria-hidden="true"></div>';

    case 'epigraph':
      return `<blockquote${idAttr} class="fb2-epigraph">${renderChildren(el, ctx, depth)}</blockquote>`;

    case 'cite':
      return `<blockquote${idAttr} class="fb2-cite">${renderChildren(el, ctx, depth)}</blockquote>`;

    case 'text-author':
      return `<p${idAttr} class="fb2-text-author">${renderInlineChildren(el, ctx)}</p>`;

    case 'poem':
      return `<div${idAttr} class="fb2-poem">${renderChildren(el, ctx, depth)}</div>`;

    case 'stanza':
      return `<div${idAttr} class="fb2-stanza">${renderChildren(el, ctx, depth)}</div>`;

    case 'v':
      return `<p${idAttr} class="fb2-verse">${renderInlineChildren(el, ctx)}</p>`;

    case 'date':
      return `<p${idAttr} class="fb2-date">${renderInlineChildren(el, ctx)}</p>`;

    case 'emphasis':
      return `<em>${renderInlineChildren(el, ctx)}</em>`;

    case 'strong':
      return `<strong>${renderInlineChildren(el, ctx)}</strong>`;

    case 'strikethrough':
      return `<del>${renderInlineChildren(el, ctx)}</del>`;

    case 'sup':
      return `<sup>${renderInlineChildren(el, ctx)}</sup>`;

    case 'sub':
      return `<sub>${renderInlineChildren(el, ctx)}</sub>`;

    case 'code':
      return `<code>${renderInlineChildren(el, ctx)}</code>`;

    case 'style':
      return `<span>${renderInlineChildren(el, ctx)}</span>`;

    case 'a': {
      const href = getFb2Href(el) ?? '';
      const inner = renderInlineChildren(el, ctx);
      const isNoteType = (el.getAttribute('type') ?? '').toLowerCase() === 'note';

      if (href.startsWith('#')) {
        const targetId = href.slice(1);
        const isNote = isNoteType || (ctx?.noteIds.has(targetId) ?? false);
        const targetChapter = ctx?.anchorToChapter.get(targetId);
        const chapterAttr =
          targetChapter !== undefined ? ` data-internal-chapter="${targetChapter}"` : '';

        if (isNote) {
          return `<a href="#${escapeHtml(targetId)}" class="reader-note-ref" data-note-id="${escapeHtml(targetId)}" data-internal-anchor="${escapeHtml(targetId)}"${chapterAttr}>${inner}</a>`;
        }

        return `<a href="#${escapeHtml(targetId)}" class="reader-internal-link" data-internal-anchor="${escapeHtml(targetId)}"${chapterAttr}>${inner}</a>`;
      }

      if (/^https?:\/\//i.test(href)) {
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
      }

      return `<span>${inner}</span>`;
    }

    case 'image': {
      const href = getFb2Href(el);
      const alt = escapeHtml(el.getAttribute('alt') ?? el.getAttribute('title') ?? '');
      const title = el.getAttribute('title');
      if (!href || !ctx) return '';
      const blobUrl = ctx.binaries.getBlobUrl(href);
      if (!blobUrl) return '';

      if (inline) {
        return `<img src="${escapeHtml(blobUrl)}" alt="${alt}" class="fb2-inline-image" />`;
      }

      const caption = title ? `<figcaption>${escapeHtml(title)}</figcaption>` : '';
      return `<figure${idAttr} class="fb2-image"><img src="${escapeHtml(blobUrl)}" alt="${alt}" />${caption}</figure>`;
    }

    case 'table':
      return `<table${idAttr} class="fb2-table">${renderChildren(el, ctx, depth)}</table>`;

    case 'tr':
      return `<tr>${renderChildren(el, ctx, depth)}</tr>`;

    case 'th': {
      const colspan = el.getAttribute('colspan');
      const rowspan = el.getAttribute('rowspan');
      const attrs = `${colspan ? ` colspan="${escapeHtml(colspan)}"` : ''}${rowspan ? ` rowspan="${escapeHtml(rowspan)}"` : ''}`;
      return `<th${attrs}>${renderInlineChildren(el, ctx)}</th>`;
    }

    case 'td': {
      const colspan = el.getAttribute('colspan');
      const rowspan = el.getAttribute('rowspan');
      const attrs = `${colspan ? ` colspan="${escapeHtml(colspan)}"` : ''}${rowspan ? ` rowspan="${escapeHtml(rowspan)}"` : ''}`;
      return `<td${attrs}>${renderInlineChildren(el, ctx)}</td>`;
    }

    default:
      return inline ? renderInlineChildren(el, ctx) : renderChildren(el, ctx, depth);
  }
}
