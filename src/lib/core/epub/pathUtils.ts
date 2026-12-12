export function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function normalizePosixPath(rawPath: string): string {
  const replaced = rawPath.replace(/\\/g, '/');
  const parts = replaced.split('/');
  const resolved: string[] = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length > 0) resolved.pop();
    } else {
      resolved.push(part);
    }
  }

  return resolved.join('/');
}

export function splitHref(href: string): { path: string; fragment?: string } {
  const trimmed = href.trim();
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx === -1) {
    return { path: safeDecodeUri(trimmed) };
  }
  const path = safeDecodeUri(trimmed.slice(0, hashIdx));
  const fragment = safeDecodeUri(trimmed.slice(hashIdx + 1));
  return {
    path,
    fragment: fragment || undefined,
  };
}

export function resolveRelativePath(baseFilePath: string, relativeHref: string): string {
  const cleanRel = safeDecodeUri(relativeHref.trim());
  if (!cleanRel) return normalizePosixPath(baseFilePath);
  if (cleanRel.startsWith('/')) {
    return normalizePosixPath(cleanRel);
  }

  const normBase = normalizePosixPath(baseFilePath);
  const lastSlash = normBase.lastIndexOf('/');
  const baseDir = lastSlash === -1 ? '' : normBase.slice(0, lastSlash + 1);
  return normalizePosixPath(baseDir + cleanRel);
}

export function guessMimeType(path: string): string {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'css':
      return 'text/css';
    case 'xhtml':
    case 'html':
    case 'htm':
      return 'application/xhtml+xml';
    default:
      return 'application/octet-stream';
  }
}
