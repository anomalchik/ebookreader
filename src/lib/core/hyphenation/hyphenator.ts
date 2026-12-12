import { getEnBreakPoints } from './hyphenEn';
import { getRuBreakPoints } from './hyphenRu';

export const SOFT_HYPHEN = '\u00AD';

const CYRILLIC_WORD_RE = /^[А-Яа-яЁё]+$/;
const LATIN_WORD_RE = /^[A-Za-z]+$/;
const TOKEN_RE = /[А-Яа-яЁё]+|[A-Za-z]+/g;
const SKIP_TAGS = new Set(['CODE', 'PRE', 'KBD', 'SAMP', 'SCRIPT', 'STYLE']);

function isAllUpperCase(word: string): boolean {
  return word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase();
}

export function hyphenateWord(word: string): string {
  if (word.length < 5 || isAllUpperCase(word)) {
    return word;
  }

  let breaks: number[] = [];
  if (CYRILLIC_WORD_RE.test(word)) {
    breaks = getRuBreakPoints(word);
  } else if (LATIN_WORD_RE.test(word)) {
    breaks = getEnBreakPoints(word);
  } else {
    return word;
  }

  if (breaks.length === 0) return word;

  let result = '';
  let last = 0;
  for (const pos of breaks) {
    result += word.slice(last, pos) + SOFT_HYPHEN;
    last = pos;
  }
  result += word.slice(last);
  return result;
}

export function hyphenateText(text: string): string {
  if (!text || text.length < 5) return text;
  // Skip URLs and email-like strings
  if (/https?:\/\/|www\./i.test(text)) {
    return text
      .split(/(\s+)/)
      .map((part) => (/https?:\/\/|www\.|@/i.test(part) ? part : part.replace(TOKEN_RE, hyphenateWord)))
      .join('');
  }
  return text.replace(TOKEN_RE, hyphenateWord);
}

export function hyphenateHtml(html: string): string {
  if (!html) return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html');

  const walk = (node: Node) => {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const value = node.nodeValue;
      if (value && value.trim().length >= 5) {
        node.nodeValue = hyphenateText(value);
      }
      return;
    }

    if (node.nodeType === 1 /* ELEMENT_NODE */) {
      const el = node as Element;
      if (SKIP_TAGS.has(el.tagName)) return;
      for (const child of Array.from(el.childNodes)) {
        walk(child);
      }
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
