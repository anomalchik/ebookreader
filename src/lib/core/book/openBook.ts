import { ZipReader } from '../zip/zipReader';
import { BookParseError, type BookFormat, type ParsedBook } from './types';

function deriveTitleFromFileName(fileName?: string): string {
  if (!fileName) return 'Без названия';
  return (
    fileName
      .replace(/\.(fb2\.zip|fb2\.epub|epub|fb2|zip)$/i, '')
      .replace(/[_]+/g, ' ')
      .trim() || 'Без названия'
  );
}

export function detectBookFormat(
  buffer: ArrayBuffer | Uint8Array,
  fileName?: string,
): BookFormat | null {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  if (ZipReader.isZip(bytes)) {
    try {
      const zip = ZipReader.fromBuffer(bytes);
      if (zip.has('META-INF/container.xml') || zip.has('mimetype')) {
        return 'epub';
      }
      const hasFb2 = zip
        .listEntries()
        .some((entry) => !entry.isDirectory && entry.name.toLowerCase().endsWith('.fb2'));
      if (hasFb2) {
        return 'fb2';
      }
    } catch {
      // Fall through to filename check or error
    }
  }

  const headLen = Math.min(bytes.byteLength, 1024);
  let head = '';
  for (let i = 0; i < headLen; i++) {
    head += String.fromCharCode(bytes[i]);
  }
  if (/<\s*FictionBook\b/i.test(head)) {
    return 'fb2';
  }

  const lower = (fileName ?? '').toLowerCase();
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.fb2') || lower.endsWith('.fb2.zip')) return 'fb2';

  return null;
}

export async function openBookFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName?: string,
): Promise<ParsedBook> {
  const format = detectBookFormat(buffer, fileName);
  const fallbackTitle = deriveTitleFromFileName(fileName);

  if (format === 'epub') {
    const { parseEpub } = await import('../epub/epubParser');
    return parseEpub(buffer, fallbackTitle);
  }

  if (format === 'fb2') {
    const { parseFb2 } = await import('../fb2/fb2Parser');
    return parseFb2(buffer, fallbackTitle);
  }

  throw new BookParseError(
    'UNSUPPORTED_FORMAT',
    'Неподдерживаемый формат файла. Поддерживаются EPUB, FB2 и FB2.ZIP',
  );
}
