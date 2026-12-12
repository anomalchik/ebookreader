function detectBomEncoding(bytes: Uint8Array): string | null {
  if (bytes.byteLength >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return 'utf-8';
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return 'utf-16le';
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return 'utf-16be';
  }
  return null;
}

function normalizeEncodingName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'cp1251' || lower === 'win-1251' || lower === 'win1251') {
    return 'windows-1251';
  }
  if (lower === 'utf8') return 'utf-8';
  if (lower === 'koi8r') return 'koi8-r';
  return lower;
}

export function detectXmlEncoding(bytes: Uint8Array): string {
  const bom = detectBomEncoding(bytes);
  if (bom) return bom;

  // Read ASCII header (first 512 bytes) to extract <?xml ... encoding="..."?>
  const headLen = Math.min(bytes.byteLength, 512);
  let header = '';
  for (let i = 0; i < headLen; i++) {
    header += String.fromCharCode(bytes[i]);
  }

  const match = header.match(/<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i);
  if (match && match[1]) {
    return normalizeEncodingName(match[1]);
  }

  return 'utf-8';
}

export function decodeFb2Xml(bytes: Uint8Array): string {
  const encoding = detectXmlEncoding(bytes);
  let text: string;

  try {
    text = new TextDecoder(encoding).decode(bytes);
  } catch {
    // Fallback to UTF-8 if encoding label is exotic/unsupported
    text = new TextDecoder('utf-8').decode(bytes);
  }

  // Strip BOM and illegal XML 1.0 control characters that break DOMParser
  return text
    .replace(/^\uFEFF/, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}
