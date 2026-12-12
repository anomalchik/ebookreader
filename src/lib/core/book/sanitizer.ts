const FORBIDDEN_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'meta',
  'base',
  'link',
  'noscript',
  'template',
  'audio',
  'video',
  'source',
  'canvas',
  'math',
]);

const ALLOWED_TAGS = new Set([
  'a',
  'abbr',
  'article',
  'aside',
  'b',
  'bdi',
  'bdo',
  'blockquote',
  'br',
  'caption',
  'cite',
  'code',
  'col',
  'colgroup',
  'dd',
  'del',
  'dfn',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'i',
  'image',
  'img',
  'ins',
  'kbd',
  'li',
  'main',
  'mark',
  'nav',
  'ol',
  'p',
  'pre',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'section',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'svg',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'time',
  'tr',
  'u',
  'ul',
  'var',
  'wbr',
]);

const ALLOWED_ATTRS = new Set([
  'id',
  'class',
  'title',
  'lang',
  'dir',
  'href',
  'src',
  'alt',
  'width',
  'height',
  'colspan',
  'rowspan',
  'target',
  'rel',
  'aria-hidden',
  'aria-label',
  'role',
  'viewbox',
  'preserveaspectratio',
  'xlink:href',
]);

const BLOCK_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'li',
  'pre',
  'figure',
  'table',
  'hr',
]);

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeUrl(url: string, allowDataImage: boolean): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  if (trimmed.startsWith('blob:')) return true;

  // Strip control chars / whitespace before scheme check
  const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    return true;
  }
  if (normalized.startsWith('mailto:')) {
    return true;
  }
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,/i.test(normalized)) {
    return true;
  }
  // Relative links without scheme
  if (!/^[a-z][a-z0-9+.-]*:/i.test(normalized)) {
    return true;
  }
  return false;
}

function sanitizeNodeTree(root: Element): void {
  const children = Array.from(root.childNodes);

  for (const node of children) {
    if (node.nodeType === 8 /* COMMENT_NODE */) {
      node.parentNode?.removeChild(node);
      continue;
    }

    if (node.nodeType !== 1 /* ELEMENT_NODE */) {
      continue;
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (FORBIDDEN_TAGS.has(tag)) {
      el.parentNode?.removeChild(el);
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      // Unwrap unknown tags but keep their text/safe children
      sanitizeNodeTree(el);
      const parent = el.parentNode;
      if (parent) {
        while (el.firstChild) {
          parent.insertBefore(el.firstChild, el);
        }
        parent.removeChild(el);
      }
      continue;
    }

    // Filter attributes
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }

      const isDataAttr = name.startsWith('data-');
      if (!isDataAttr && !ALLOWED_ATTRS.has(name)) {
        el.removeAttribute(attr.name);
        continue;
      }

      if (name === 'href' || name === 'xlink:href') {
        if (!isSafeUrl(attr.value, false)) {
          el.removeAttribute(attr.name);
        }
      } else if (name === 'src') {
        if (!isSafeUrl(attr.value, true)) {
          el.removeAttribute(attr.name);
        }
      }
    }

    // Ensure external links open safely
    if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (/^https?:\/\//i.test(href.trim())) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }

    sanitizeNodeTree(el);
  }
}

export function sanitizeHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html');
  sanitizeNodeTree(doc.body);
  return doc.body.innerHTML;
}

export function sanitizeCss(css: string, scopeSelector = '.reader-content'): string {
  if (!css.trim()) return '';

  // Remove comments and dangerous directives
  let cleaned = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@import[\s\S]*?;/gi, '')
    .replace(/@charset[\s\S]*?;/gi, '')
    .replace(/@font-face\s*\{[\s\S]*?\}/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*['"]?\s*(?:javascript:|vbscript:|https?:)[^)]*\)/gi, 'none');

  // Remove theme-breaking global properties inside rules (keep italic, bold, alignment, margins, borders)
  const blockedProps = new Set([
    'color',
    'background',
    'background-color',
    'background-image',
    'font-family',
    'font-size',
    'line-height',
    'position',
    'z-index',
    'overflow',
    'overflow-x',
    'overflow-y',
    'width',
    'height',
    'min-height',
    'max-height',
  ]);

  const rules: string[] = [];
  const ruleRegex = /([^{}@]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;

  while ((match = ruleRegex.exec(cleaned)) !== null) {
    const rawSelectors = match[1].trim();
    const rawBody = match[2].trim();
    if (!rawSelectors || !rawBody) continue;

    const safeDeclarations = rawBody
      .split(';')
      .map((d) => d.trim())
      .filter((decl) => {
        const colonIdx = decl.indexOf(':');
        if (colonIdx === -1) return false;
        const prop = decl.slice(0, colonIdx).trim().toLowerCase();
        return prop.length > 0 && !blockedProps.has(prop);
      });

    if (safeDeclarations.length === 0) continue;

    const scopedSelectors = rawSelectors
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const replaced = s.replace(/^(html|body)\b/i, scopeSelector);
        return replaced.startsWith(scopeSelector) ? replaced : `${scopeSelector} ${replaced}`;
      });

    if (scopedSelectors.length > 0) {
      rules.push(`${scopedSelectors.join(', ')} { ${safeDeclarations.join('; ')}; }`);
    }
  }

  return rules.join('\n');
}

export interface IndexedChapterHtml {
  html: string;
  blockCount: number;
  textLength: number;
}

export function sanitizeAndIndexChapterHtml(html: string): IndexedChapterHtml {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html');
  sanitizeNodeTree(doc.body);

  let blockIndex = 0;

  const markBlocks = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      const tag = child.tagName.toLowerCase();
      if (BLOCK_TAGS.has(tag)) {
        child.setAttribute('data-block-index', String(blockIndex++));
      } else {
        // Recurse into wrappers like section/div/article
        markBlocks(child);
      }
    }
  };

  markBlocks(doc.body);

  // If chapter has no standard block tags (e.g. raw text in divs), mark top-level children
  if (blockIndex === 0) {
    for (const child of Array.from(doc.body.children)) {
      child.setAttribute('data-block-index', String(blockIndex++));
    }
  }

  const textLength = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim().length;

  return {
    html: doc.body.innerHTML,
    blockCount: blockIndex,
    textLength,
  };
}
