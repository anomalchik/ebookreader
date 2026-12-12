import { parseOpdsFeed, parseOpenSearchTemplate } from './opdsParser';
import {
  OpdsError,
  type OpdsDownloadResult,
  type OpdsFeed,
  type OpdsRequestOptions,
} from './types';

export function buildProxiedUrl(targetUrl: string, corsProxyUrl?: string): string {
  const proxy = corsProxyUrl?.trim();
  if (!proxy) return targetUrl;

  if (proxy.includes('{url}')) {
    return proxy.replace('{url}', encodeURIComponent(targetUrl));
  }

  return `${proxy}${encodeURIComponent(targetUrl)}`;
}

export function buildBasicAuthHeader(username: string, password: string): string {
  const raw = `${username}:${password}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(binary)}`;
}

export function applySearchTemplate(template: string, query: string): string {
  const encoded = encodeURIComponent(query.trim());
  if (/\{searchTerms\??\}/i.test(template)) {
    return template.replace(/\{searchTerms\??\}/gi, encoded).replace(/\{[^}]+\?\}/g, '');
  }
  const sep = template.includes('?') ? '&' : '?';
  return `${template}${sep}q=${encoded}`;
}

function buildHeaders(options?: OpdsRequestOptions): HeadersInit {
  const headers: Record<string, string> = {};
  if (options?.authHeader) {
    headers['Authorization'] = options.authHeader;
  }
  return headers;
}

async function performFetch(url: string, options?: OpdsRequestOptions): Promise<Response> {
  const finalUrl = buildProxiedUrl(url, options?.corsProxyUrl);
  let response: Response;
  try {
    response = await fetch(finalUrl, {
      method: 'GET',
      headers: buildHeaders(options),
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new OpdsError(
      'CORS_OR_NETWORK',
      err instanceof Error ? err.message : 'Сетевая ошибка или блокировка CORS',
    );
  }

  if (!response.ok) {
    throw new OpdsError(
      'HTTP_ERROR',
      `Сервер вернул ошибку HTTP ${response.status}`,
      response.status,
    );
  }

  return response;
}

export async function fetchOpdsFeed(
  url: string,
  options?: OpdsRequestOptions,
): Promise<OpdsFeed> {
  const response = await performFetch(url, options);
  const contentType = response.headers.get('content-type') ?? '';
  const body = await response.text();
  const feed = parseOpdsFeed(body, contentType, url);

  // Resolve OpenSearch descriptor XML if present and no direct template was given
  if (!feed.searchTemplate && feed.openSearchDescUrl) {
    try {
      const searchRes = await performFetch(feed.openSearchDescUrl, options);
      const searchXml = await searchRes.text();
      const template = parseOpenSearchTemplate(searchXml, feed.openSearchDescUrl);
      if (template) {
        feed.searchTemplate = template;
      }
    } catch {
      // Non-fatal: catalog still works without search
    }
  }

  return feed;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').trim();
}

function extensionForMime(mimeType: string, href: string): string {
  const mime = mimeType.toLowerCase();
  const lower = href.toLowerCase();
  if (mime.includes('epub') || lower.endsWith('.epub')) return '.epub';
  if (mime.includes('fb2+zip') || lower.endsWith('.fb2.zip')) return '.fb2.zip';
  if (mime.includes('fb2') || mime.includes('fictionbook') || lower.endsWith('.fb2')) return '.fb2';
  return '';
}

function extractFileNameFromResponse(
  response: Response,
  href: string,
  fallbackTitle: string,
  mimeType: string,
): string {
  const disposition = response.headers.get('content-disposition');
  if (disposition) {
    const utf8Match = disposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
    if (utf8Match?.[1]) {
      try {
        return sanitizeFileName(decodeURIComponent(utf8Match[1]));
      } catch {
        // Ignore malformed percent-encoding
      }
    }
    const plainMatch = disposition.match(/filename\s*=\s*["']?([^"';\r\n]+)["']?/i);
    if (plainMatch?.[1]) {
      return sanitizeFileName(plainMatch[1]);
    }
  }

  const ext = extensionForMime(mimeType, href);
  const cleanTitle = sanitizeFileName(fallbackTitle || 'book');
  if (ext && !cleanTitle.toLowerCase().endsWith(ext)) {
    return `${cleanTitle}${ext}`;
  }

  try {
    const pathname = new URL(href).pathname;
    const segment = pathname.split('/').filter(Boolean).pop();
    if (segment && /\.(epub|fb2|zip)$/i.test(segment)) {
      return sanitizeFileName(decodeURIComponent(segment));
    }
  } catch {
    // Ignore URL errors
  }

  return cleanTitle || `book${ext || '.epub'}`;
}

export async function downloadOpdsBook(
  href: string,
  fallbackTitle: string,
  expectedMimeType: string,
  options?: OpdsRequestOptions,
  onProgress?: (loaded: number, total?: number) => void,
): Promise<OpdsDownloadResult> {
  const response = await performFetch(href, options);
  const mimeType = response.headers.get('content-type') || expectedMimeType || 'application/octet-stream';
  const fileName = extractFileNameFromResponse(response, href, fallbackTitle, mimeType);
  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : undefined;

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded, Number.isFinite(totalBytes) ? totalBytes : undefined);
      }
    }

    const bytes = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { bytes, fileName, mimeType };
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  onProgress?.(bytes.byteLength, bytes.byteLength);
  return { bytes, fileName, mimeType };
}

export function triggerBrowserDownload(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
